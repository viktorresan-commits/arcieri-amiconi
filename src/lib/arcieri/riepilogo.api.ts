/**
 * Il mio mese: i numeri di un mese di tiro, pronti per un'immagine da condividere.
 * Frecce, allenamenti, media, miglior volée, la rosata e il posto nella compagnia.
 */
import { createServerFn } from "@tanstack/react-start";
import type { Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { asNum, db, ensureMember } from "./access";
import { companyPeers, myMembership } from "./compagnie.api";
import { faceById } from "./scoring";
import { garaLoads } from "./gara-volume";
import { romeDayKey, romeMidnightUtc } from "./time";
import { weekStreak } from "./week-streak";
import { avgRise, busiestMonth, recapYearFor } from "./year-recap";

const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

/** frecce tirate da ciascuno nel periodo: per ogni allenamento le segnate o, se di più, le dichiarate */
async function volumeByUser(sql: Sql, start: string, end: string) {
  return sql<{ user_id: string; n: number }>`
    select user_id, sum(n)::int as n from (
      select s.user_id, greatest(count(sh.id), coalesce(s.arrows_declared, 0)) as n
      from sessions s left join shots sh on sh.session_id = s.id
      where s.started_at >= ${start} and s.started_at < ${end}
      group by s.id
    ) t group by user_id`;
}

function mean(xs: number[]) {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

type ShotRow = { session_id: number; started_at: unknown; face: string; block_index: number; end_index: number; score: number; is_x: boolean; miss: boolean; nx: number | null; ny: number | null };

function tenthsOf(s: ShotRow) {
  const max = faceById(s.face).max || 10;
  return s.miss ? 0 : ((s.is_x ? max : asNum(s.score)) / max) * 10;
}

/** larghezza del gruppo dalle frecce con la posizione segnata */
function spreadOf(rows: ShotRow[]) {
  const placed = rows.filter((s) => s.nx != null && s.ny != null && !s.miss);
  if (placed.length < 6) return null;
  const cx = mean(placed.map((s) => asNum(s.nx)));
  const cy = mean(placed.map((s) => asNum(s.ny)));
  return Math.sqrt(mean(placed.map((s) => (asNum(s.nx) - cx) ** 2 + (asNum(s.ny) - cy) ** 2)));
}

export const monthSummary = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = String((input as { month?: unknown })?.month ?? "");
    const now = new Date();
    const fallback = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    return { month: /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) ? raw : fallback };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const me = await ensureMember(sql, context.userId);
    const [y, m] = data.month.split("-").map(Number);
    const start = new Date(Date.UTC(y, m - 1, 1)).toISOString();
    const end = new Date(Date.UTC(y, m, 1)).toISOString();
    const prevStart = new Date(Date.UTC(y, m - 2, 1)).toISOString();

    const rows = await sql<ShotRow>`
      select sh.session_id, s.started_at, s.face, sh.block_index, sh.end_index, sh.score, sh.is_x, sh.miss, sh.nx, sh.ny
      from shots sh join sessions s on s.id = sh.session_id
      where s.user_id = ${context.userId} and s.started_at >= ${prevStart} and s.started_at < ${end}
      order by s.started_at desc, sh.id desc`;
    const inMonth = rows.filter((r) => new Date(String(r.started_at instanceof Date ? r.started_at.toISOString() : r.started_at)) >= new Date(start));
    const before = rows.filter((r) => !inMonth.includes(r));

    const sessions = new Set(inMonth.map((r) => r.session_id));
    const days = new Set(inMonth.map((r) => (r.started_at instanceof Date ? r.started_at.toISOString() : String(r.started_at)).slice(0, 10)));
    // frecce dichiarate senza bersaglio: contano come tirate (e come uscita), mai nella media
    const declaredRows = await sql<{ id: number; started_at: unknown; extra: number }>`
      select s.id, s.started_at, greatest(s.arrows_declared - count(sh.id), 0)::int as extra
      from sessions s left join shots sh on sh.session_id = s.id
      where s.user_id = ${context.userId} and s.started_at >= ${start} and s.started_at < ${end} and s.arrows_declared is not null
      group by s.id`;
    let declaredExtra = 0;
    for (const r of declaredRows) {
      declaredExtra += asNum(r.extra);
      sessions.add(r.id);
      days.add((r.started_at instanceof Date ? r.started_at.toISOString() : String(r.started_at)).slice(0, 10));
    }
    const avg = inMonth.length ? mean(inMonth.map(tenthsOf)) : null;
    const avgPrev = before.length ? mean(before.map(tenthsOf)) : null;

    // miglior volée: la somma più alta di una volée, con il massimo possibile per quel bersaglio
    const ends = new Map<string, { points: number; max: number; n: number }>();
    for (const r of inMonth) {
      const key = `${r.session_id}-${r.block_index}-${r.end_index}`;
      const face = faceById(r.face).max || 10;
      const e = ends.get(key) ?? { points: 0, max: 0, n: 0 };
      e.points += r.miss ? 0 : r.is_x ? face : asNum(r.score);
      e.max += face;
      e.n += 1;
      ends.set(key, e);
    }
    const best = [...ends.values()].filter((e) => e.n >= 3).sort((a, b) => b.points / b.max - a.points / a.max || b.points - a.points)[0] ?? null;

    const spread = spreadOf(inMonth);
    const spreadPrev = spreadOf(before);
    const spreadChange = spread != null && spreadPrev != null && spreadPrev > 0 ? Math.round(((spreadPrev - spread) / spreadPrev) * 100) : null;

    // posto nella compagnia per frecce tirate nel mese
    const peers = await companyPeers(sql, context.userId);
    peers.add(context.userId);
    const counts = await volumeByUser(sql, start, end).then((r) => r.filter((x) => peers.has(x.user_id) && asNum(x.n) > 0));
    counts.sort((a, b) => asNum(b.n) - asNum(a.n));
    const pos = counts.findIndex((c) => c.user_id === context.userId);

    const mine = await myMembership(sql, context.userId);
    const company = await sql<{ name: string }>`select name from companies where id = ${mine.companyId} limit 1`;
    const dots = inMonth
      .filter((r) => r.nx != null && r.ny != null && !r.miss)
      .slice(0, 90)
      .map((r) => ({ x: Math.round(asNum(r.nx) * 1000) / 1000, y: Math.round(asNum(r.ny) * 1000) / 1000 }));

    return {
      month: data.month,
      label: `${MONTHS[m - 1]} ${y}`,
      monthName: MONTHS[m - 1],
      name: [me.given_name, me.family_name].filter(Boolean).join(" ") || me.nickname || "Arciere",
      company: company[0]?.name ?? "",
      sessions: sessions.size,
      days: days.size,
      arrows: inMonth.length + declaredExtra,
      avg,
      avgDelta: avg != null && avgPrev != null ? avg - avgPrev : null,
      best: best ? { points: best.points, max: best.max } : null,
      spreadChange,
      rank: pos >= 0 ? { pos: pos + 1, of: counts.length } : null,
      dots,
    };
  });

type YearSessionRow = { id: number; started_at: unknown; face: string; arrows_declared: number | null; n: number; pts: number; xs: number; xscore: number };
type YearEndRow = { face: string; n: number; pts: number; xs: number; xscore: number };

/** punti di un gruppo di frecce con la X che vale il massimo del bersaglio (come nel mese) */
function effPoints(r: { face: string; pts: number; xs: number; xscore: number }) {
  const max = faceById(r.face).max || 10;
  return { points: asNum(r.pts) - asNum(r.xscore) + asNum(r.xs) * max, max };
}

/**
 * Il mio anno: frecce (allenamenti e gare), allenamenti, gare con il posto migliore, media e quanto è salita,
 * miglior volée, mese con più frecce, premi vinti, serie di settimane più lunga e posto nella compagnia.
 */
export const yearSummary = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const now = new Date();
    const raw = Number((input as { year?: unknown })?.year);
    return { year: Number.isInteger(raw) && raw >= 2019 && raw <= now.getFullYear() ? raw : recapYearFor(now) };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const me = await ensureMember(sql, context.userId);
    const y = data.year;
    const start = romeMidnightUtc(y, 1, 1).toISOString();
    const end = romeMidnightUtc(y + 1, 1, 1).toISOString();
    const todayKey = romeDayKey(new Date().toISOString());
    const lastKey = `${y}-12-31` < todayKey ? `${y}-12-31` : todayKey;

    const sessions = await sql<YearSessionRow>`
      select s.id, s.started_at, s.face, s.arrows_declared, count(sh.id)::int as n,
        coalesce(sum(case when sh.miss then 0 else sh.score end), 0)::int as pts,
        coalesce(sum(case when sh.is_x and not sh.miss then 1 else 0 end), 0)::int as xs,
        coalesce(sum(case when sh.is_x and not sh.miss then sh.score else 0 end), 0)::int as xscore
      from sessions s left join shots sh on sh.session_id = s.id
      where s.user_id = ${context.userId} and s.started_at >= ${start} and s.started_at < ${end}
      group by s.id
      having count(sh.id) > 0 or s.arrows_declared is not null`;
    const isoOf = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v));
    const months = new Map<string, { arrows: number; tenths: number }>();
    const arrowsByMonth: Record<string, number> = {};
    const days = new Set<string>();
    // trainArrows/trainTenths: solo frecce segnate (per la media); trainVolume: anche le dichiarate
    let trainArrows = 0;
    let trainTenths = 0;
    let trainVolume = 0;
    let trainSessions = 0;
    for (const r of sessions) {
      const n = asNum(r.n);
      const volume = Math.max(n, asNum(r.arrows_declared));
      if (volume <= 0) continue;
      const day = romeDayKey(isoOf(r.started_at));
      const key = day.slice(0, 7);
      days.add(day);
      trainVolume += volume;
      trainSessions += 1;
      arrowsByMonth[key] = (arrowsByMonth[key] ?? 0) + volume;
      if (n <= 0) continue;
      const { points, max } = effPoints(r);
      const tenths = (points / max) * 10;
      trainArrows += n;
      trainTenths += tenths;
      const m = months.get(key) ?? { arrows: 0, tenths: 0 };
      m.arrows += n;
      m.tenths += tenths;
      months.set(key, m);
    }

    // miglior volée dell'anno: la somma più alta rispetto al massimo possibile, con almeno 3 frecce
    const ends = await sql<YearEndRow>`
      select s.face, count(sh.id)::int as n,
        coalesce(sum(case when sh.miss then 0 else sh.score end), 0)::int as pts,
        coalesce(sum(case when sh.is_x and not sh.miss then 1 else 0 end), 0)::int as xs,
        coalesce(sum(case when sh.is_x and not sh.miss then sh.score else 0 end), 0)::int as xscore
      from sessions s join shots sh on sh.session_id = s.id
      where s.user_id = ${context.userId} and s.started_at >= ${start} and s.started_at < ${end}
      group by s.id, s.face, sh.block_index, sh.end_index
      having count(sh.id) >= 3`;
    const best =
      ends
        .map((e) => {
          const { points, max } = effPoints(e);
          return { points, max: max * asNum(e.n) };
        })
        .sort((a, b) => b.points / b.max - a.points / a.max || b.points - a.points)[0] ?? null;

    // gare dell'anno: app, classifiche del portale e archivio FITAST
    const loads = ((await garaLoads(sql, context.userId).catch(() => null))?.get(context.userId) ?? []).filter((l) => l.day >= `${y}-01-01` && l.day <= lastKey);
    let garaArrows = 0;
    let bestGara: { rank: number; name: string } | null = null;
    for (const l of loads) {
      garaArrows += l.arrows;
      days.add(l.day);
      const key = l.day.slice(0, 7);
      arrowsByMonth[key] = (arrowsByMonth[key] ?? 0) + l.arrows;
      if (l.rank != null && (!bestGara || l.rank < bestGara.rank)) bestGara = { rank: l.rank, name: l.name };
    }

    const prizes = await sql<{ n: number }>`
      select count(*)::int as n from user_achievements
      where user_id = ${context.userId} and unlocked_at >= ${start} and unlocked_at < ${end}`;

    // posto nella compagnia per frecce tirate in allenamento nell'anno
    const peers = await companyPeers(sql, context.userId);
    peers.add(context.userId);
    const counts = await volumeByUser(sql, start, end).then((r) => r.filter((x) => peers.has(x.user_id) && asNum(x.n) > 0));
    counts.sort((a, b) => asNum(b.n) - asNum(a.n));
    const pos = counts.findIndex((c) => c.user_id === context.userId);

    const mine = await myMembership(sql, context.userId);
    const company = await sql<{ name: string }>`select name from companies where id = ${mine.companyId} limit 1`;
    const dotRows = await sql<{ nx: number; ny: number }>`
      select sh.nx, sh.ny from shots sh join sessions s on s.id = sh.session_id
      where s.user_id = ${context.userId} and s.started_at >= ${start} and s.started_at < ${end}
        and sh.nx is not null and sh.ny is not null and not sh.miss
      order by s.started_at desc, sh.id desc limit 120`;
    const busiest = busiestMonth(arrowsByMonth);

    return {
      year: y,
      name: [me.given_name, me.family_name].filter(Boolean).join(" ") || me.nickname || "Arciere",
      company: company[0]?.name ?? "",
      arrows: trainVolume + garaArrows,
      sessions: trainSessions,
      days: days.size,
      gare: { count: loads.length, bestRank: bestGara?.rank ?? null, bestName: bestGara?.name ?? "" },
      avg: trainArrows ? trainTenths / trainArrows : null,
      rise: avgRise([...months.entries()].map(([month, m]) => ({ month, ...m }))),
      best,
      busiest: busiest ? MONTHS[Number(busiest.slice(5, 7)) - 1] : null,
      prizes: asNum(prizes[0]?.n),
      longestWeeks: weekStreak(days, lastKey).best,
      rank: pos >= 0 ? { pos: pos + 1, of: counts.length } : null,
      dots: dotRows.map((r) => ({ x: Math.round(asNum(r.nx) * 1000) / 1000, y: Math.round(asNum(r.ny) * 1000) / 1000 })),
    };
  });
