/**
 * La classifica generale del campionato FITAST vista da chi la apre: dove sono lui e gli arcieri della sua
 * compagnia (in ogni categoria in cui compaiono), con quale nome il portale scrive la sua compagnia, e gli
 * stemmi delle compagnie dell'app. Le righe della classifica arrivano da fitastStandings.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { Sql } from "@/lib/db";
import { asNum, clip, db, ensureMember, type MemberRow } from "./access";
import { myMembership } from "./compagnie.api";
import { cleanCompanyNames } from "./fitast-league";
import { matchPerson, oursInGara, peopleOf, resultOf, type GaraTable, type Person, type Who } from "./fitast-ours";
import { withRealCrest } from "./stemmi-veri";

export type GeneralEntry = { category: string; place: number | null; size: number; score: number | null; camp: number | null };
export type GeneralOur = {
  userId: string;
  me: boolean;
  /** il nome come lo scrive il portale */
  name: string;
  team: string;
  /** la categoria più precisa in cui compare, con posto e punti */
  category: string;
  place: number | null;
  size: number;
  camp: number | null;
  /** tutte le classifiche (categoria intera e per tipologia) in cui compare */
  entries: GeneralEntry[];
};

/** i profili dell'app come li cerca il portale, e chi è nella compagnia di userId */
async function whoAndMates(sql: Sql, userId: string, myCo: number) {
  const members = await sql<MemberRow & { fitast_name?: string; fitast_team?: string }>`select * from members where user_id is not null`;
  const homes = await sql<{ user_id: string; company_id: number; name: string; fitast_name: string | null }>`
    select cm.user_id, cm.company_id, c.name, c.fitast_name from company_members cm join companies c on c.id = cm.company_id`.catch(() => []);
  const homeOf = new Map(homes.map((h) => [h.user_id, h.fitast_name || h.name]));
  const mates = new Set(homes.filter((h) => asNum(h.company_id) === myCo).map((h) => h.user_id));
  mates.add(userId);
  const who: Who[] = members.map((m) => ({
    userId: m.user_id ?? "",
    fitastName: String(m.fitast_name ?? ""),
    fitastTeam: String(m.fitast_team ?? ""),
    fullName: [m.given_name, m.family_name].filter(Boolean).join(" "),
    givenName: m.given_name ?? "",
    nickname: m.nickname ?? "",
    team: homeOf.get(m.user_id ?? "") ?? "",
  }));
  return { who, mates };
}

/** la compagnia come la scrive il portale: quella scritta accanto ai nostri arcieri, la più frequente */
function writtenTeam(rows: { team: string }[]) {
  const count = new Map<string, number>();
  for (const o of rows) if (o.team) count.set(o.team, (count.get(o.team) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

export const fitastGeneralOurs = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await db();
    await ensureMember(sql, context.userId);
    const companyRows = await sql<{ id: number; name: string; logo_url: string | null; fitast_name: string | null; color: string }>`
      select id, name, logo_url, fitast_name, color from companies order by id`;
    const companies = companyRows.map((r) => {
      const clean = cleanCompanyNames(r.name, r.fitast_name);
      return { id: asNum(r.id), name: clean.name, fitastName: clean.fitastName, logoUrl: withRealCrest(r.logo_url, r.fitast_name, r.name), color: r.color };
    });
    // la stessa stagione della classifica mostrata (fitastStandings)
    const latest = await sql<{ season: string }>`select season from fitast_standings order by updated_at desc limit 1`.catch(() => []);
    const season = latest[0]?.season ?? "";
    const myCo = (await myMembership(sql, context.userId)).companyId;
    const mine = companies.find((c) => c.id === myCo);
    const teams = [mine?.fitastName, mine?.name].filter((x): x is string => Boolean(x && x.trim()));
    if (!season) return { season, ours: [] as GeneralOur[], teams, companies };

    const tables = await sql<GaraTable>`
      select gara_id, gara_title, held_on::text as held_on, season, category, rows from fitast_standings
      where kind = 'generale-arcieri' and season = ${season}`.catch(() => [] as GaraTable[]);
    const { who, mates } = await whoAndMates(sql, context.userId, myCo);
    // ogni persona del portale va a un solo profilo (prima a chi ha collegato il nome), come nelle gare
    const all = peopleOf(tables);
    const taken = new Set<Person>();
    const ours: GeneralOur[] = [];
    for (const w of [...who].sort((a, b) => Number(Boolean(b.fitastName)) - Number(Boolean(a.fitastName)))) {
      const m = matchPerson(all.filter((p) => !taken.has(p)), w);
      if (!m) continue;
      taken.add(m.p);
      if (!mates.has(w.userId)) continue;
      const r = resultOf(m.p, m.linked);
      ours.push({ userId: w.userId, me: w.userId === context.userId, name: r.name, team: r.team, category: r.category, place: r.place, size: r.size, camp: r.camp ?? r.score, entries: m.p.entries });
    }
    const written = writtenTeam(ours);
    return { season, ours, teams: written ? [written, ...teams] : teams, companies };
  });

/** in una gara del campionato: io e gli arcieri della mia compagnia (posto e categoria), e la compagnia scritta dal portale */
export const fitastGaraOurs = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ garaId: clip((input as { garaId?: unknown } | null)?.garaId, 10).replace(/\D/g, "") }))
  .handler(async ({ context, data }) => {
    const sql = await db();
    await ensureMember(sql, context.userId);
    const none = { me: context.userId, ours: [] as { userId: string; name: string; team: string; category: string; place: number | null }[], myTeam: "" };
    if (!data.garaId) return none;
    const tables = await sql<GaraTable>`
      select gara_id, gara_title, held_on::text as held_on, season, category, rows from fitast_standings
      where kind = 'gara-arcieri' and gara_id = ${data.garaId}`.catch(() => [] as GaraTable[]);
    if (!tables.length) return none;
    const myCo = (await myMembership(sql, context.userId)).companyId;
    const { who, mates } = await whoAndMates(sql, context.userId, myCo);
    const ours = [...oursInGara(tables, who)]
      .filter(([id]) => mates.has(id))
      .map(([userId, r]) => ({ userId, name: r.name, team: r.team, category: r.category, place: r.place }));
    return { me: context.userId, ours, myTeam: writtenTeam(ours) };
  });
