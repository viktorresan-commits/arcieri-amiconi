import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Glyph } from "@/components/icons";
import { Card, ErrorNote, Loading, Segmented, Select, cx } from "@/components/kit";
import { Medal } from "@/components/palmares";
import { CrestPodium } from "@/components/podium";
import { Insignia } from "@/components/insignia";
import { HPages } from "@/components/hpages";
import { useLoad } from "@/lib/arcieri/use-load";
import { fitastGaraBoard, fitastStandingRows, fitastStandings, fitastTeamArchers, fitastTeamStats, type Standing, type StandingRow, type TeamArcher, type TeamStat } from "@/lib/arcieri/fitast-league.api";
import { categoryGroup, cleanCategory, crestOf as drawCrest, personName, teamKey, titleName } from "@/lib/arcieri/fitast-league";
import { realCrest, withRealCrest } from "@/lib/arcieri/stemmi-veri";
import { syncStandings, type SyncProgress } from "@/lib/arcieri/fitast-sync";
import { nameKey } from "@/lib/arcieri/fitast-rank";
import { setFitastLink } from "@/lib/arcieri/fitast-link.api";
import { fitastGaraOurs, fitastGeneralOurs } from "@/lib/arcieri/fitast-general.api";
import { stepsOf } from "@/lib/arcieri/fitast-ours";
import { askAgain, leagueStale } from "@/lib/arcieri/fitast-fresh";
import { savedBefore, WHOLE_SINCE } from "@/lib/arcieri/fitast-whole";

export type Crest = { name: string; logoUrl: string | null; color: string; fitastName?: string };

const GROUPS = ["Messeri", "Madonne", "Juniores", "Juvenis", "Pueri", "Tutti"];
const STALE_MS = 12 * 3_600_000;
/** l'aggiornamento automatico si riprova al più ogni tre ore (prima: una volta sola per apertura dell'app) */
const RETRY_MS = 3 * 3_600_000;
let lastAutoSync = 0;
const fmtDay = (d: string) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");
const pts = (r: StandingRow) => r.camp ?? r.score;
const num = (n: number | null) => (n == null ? "—" : n.toLocaleString("it-IT"));

/** stemma della compagnia scritta nella classifica, se è nell'app */
export function useCrests(companies: Crest[]) {
  return useMemo(() => {
    const map = new Map<string, Crest>();
    for (const c of companies) {
      for (const k of [teamKey(c.fitastName ?? ""), teamKey(c.name)]) if (k && !map.has(k)) map.set(k, c);
    }
    return (team: string): Crest | null => {
      const c = map.get(teamKey(team));
      if (c) {
        const logo = withRealCrest(c.logoUrl, team, c.fitastName, c.name);
        return logo === c.logoUrl ? c : { ...c, logoUrl: logo };
      }
      // compagnia del portale che non è (ancora) nell'app: il suo logo vero, se lo abbiamo
      const real = team ? realCrest(team) : null;
      return real ? { name: titleName(team), logoUrl: real, color: drawCrest(team).color, fitastName: team } : null;
    };
  }, [companies]);
}

const drawn = new Map<string, string>();
/** stemma della compagnia; se non è nell'app, quello disegnato dal suo nome (sempre lo stesso) */
export function CrestMark({ crest, team, size = 30 }: { crest: Crest | null; team: string; size?: number }) {
  let src = withRealCrest(crest?.logoUrl, team, crest?.fitastName, crest?.name) ?? "";
  if (!src && team) {
    src = drawn.get(team) ?? drawCrest(team).logo;
    drawn.set(team, src);
  }
  if (src) return <img src={src} alt="" className="shrink-0 object-contain" style={{ width: size * 0.86, height: size }} />;
  return <span className="grid shrink-0 place-items-center rounded-full bg-white/[0.07]" style={{ width: size, height: size }} aria-hidden />;
}

function Place({ place, size = 30 }: { place: number | null; size?: number }) {
  if (place && place <= 3) return <Medal place={place} size={size} />;
  return <span className="grid shrink-0 place-items-center rounded-full bg-white/[0.07] text-xs font-semibold tabular-nums" style={{ width: size, height: size }}>{place ?? "—"}</span>;
}

/** scelta a pastiglie (categorie, tipologie) */
export function Chips({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) {
  if (options.length < 2) return null;
  return (
    <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]">
      {options.map((o) => (
        <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(o)} className={cx("aa-chip shrink-0", value === o && "border-[#e0b15a]/60 bg-[#e0b15a]/15 text-[#f1cf8a]")}>
          {o}
        </button>
      ))}
    </div>
  );
}

/** le categorie di un gruppo di classifiche, divise in gruppo (Messeri…) e tipologia d'arco */
export function useSplit(items: Standing[]) {
  return useMemo(() => {
    const groups = new Map<string, Map<string, Standing>>();
    for (const it of items) {
      const { group, tipologia } = categoryGroup(it.category);
      const g = group || "Tutti";
      const tip = tipologia || "Tutte";
      if (!groups.has(g)) groups.set(g, new Map());
      // la stessa categoria letta due volte (filtri in ordine diverso): resta quella più completa
      const prev = groups.get(g)!.get(tip);
      if (!prev || (it.total ?? it.rows.length) > (prev.total ?? prev.rows.length)) groups.get(g)!.set(tip, it);
    }
    const order = [...groups.keys()].sort((a, b) => (GROUPS.indexOf(a) + 1 || 99) - (GROUPS.indexOf(b) + 1 || 99) || a.localeCompare(b, "it"));
    return { groups, order };
  }, [items]);
}

export function RankList({ rows, crestOf, team, limit, onTeam, mark, per }: { rows: StandingRow[]; crestOf: (t: string) => Crest | null; team?: boolean; limit: number; /** tocca una compagnia: i suoi arcieri */ onTeam?: (name: string) => void; /** i nostri arcieri (o la nostra compagnia), evidenziati */ mark?: (r: StandingRow) => "tu" | "nostro" | null; /** righe per pagina: oltre, l'elenco si divide in pagine che scorrono di lato */ per?: number }) {
  const list = rows.slice(0, limit);
  const row = (r: StandingRow, i: number) => {
    const m = mark?.(r) ?? null;
    return (
      <li
        className={cx("flex items-center gap-2.5 rounded-xl px-2.5 py-2", m ? "border border-[#e0b15a]/45 bg-[#e0b15a]/[0.08]" : "bg-white/[0.035]", onTeam && "aa-press cursor-pointer active:bg-white/[0.07]")}
        {...(onTeam ? { role: "button", tabIndex: 0, onClick: () => onTeam(team ? r.name : r.team), onKeyDown: (e: { key: string }) => { if (e.key === "Enter") onTeam(team ? r.name : r.team); } } : {})}
        data-i={i}
      >
        <Place place={r.place} />
        <CrestMark crest={crestOf(team ? r.name : r.team)} team={team ? r.name : r.team} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{team ? titleName(r.name) : personName(r.name)}{m ? <span className="ml-1.5 text-[0.68rem] font-semibold text-[#f1cf8a]">{m}</span> : null}</span>
          {!team && r.team ? <span className="block truncate text-xs text-muted">{titleName(r.team)}</span> : null}
        </span>
        <span className="shrink-0 text-right">
          <b className="block font-display text-lg leading-none tabular-nums">{num(pts(r))}</b>
          <span className="text-[0.58rem] uppercase tracking-wider text-muted">{r.camp != null ? "pt camp." : "punti"}</span>
        </span>
      </li>
    );
  };
  if (per && list.length > per) {
    const focus = mark ? list.findIndex((r) => mark(r)) : -1;
    const fl = focus >= 0 ? (mark?.(list[focus]) === "tu" ? "Tu" : "Noi") : "Noi";
    return <HPages items={list} per={per} render={row} keyOf={(r, i) => `${r.name}-${i}`} labelOf={(a, b, p) => (a.place != null && b.place != null ? `${a.place}–${b.place}` : `${p * per + 1}–${p * per + per}`)} focus={focus} focusLabel={fl} />;
  }
  return <ol className="grid gap-1.5">{list.map((r, i) => <Fragment key={`${r.name}-${i}`}>{row(r, i)}</Fragment>)}</ol>;
}

/** i primi della classifica e, a richiesta, tutti gli altri arcieri (letti dal server solo quando servono) */
function FullRanking({ it, crestOf, limit, onTeam, mark, far = [] }: { it: Standing; crestOf: (t: string) => Crest | null; limit: number; onTeam?: (name: string) => void; mark?: (r: StandingRow) => "tu" | "nostro" | null; /** i nostri oltre i primi: sotto, dopo i puntini */ far?: StandingRow[] }) {
  const [all, setAll] = useState<StandingRow[] | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const total = Math.max(it.total ?? 0, it.rows.length);
  const more = total - Math.min(limit, it.rows.length);
  const expand = async () => {
    if (all) return setOpen(true);
    setBusy(true);
    setErr("");
    try {
      const r = await fitastStandingRows({ data: { kind: it.kind, season: it.season, garaId: it.garaId, category: it.category } });
      setAll(r.rows.length ? r.rows : it.rows);
      setOpen(true);
    } catch {
      setErr("Non riesco a caricare il resto della classifica. Riprova tra poco.");
    } finally {
      setBusy(false);
    }
  };
  const rows = open && all ? all : it.rows;
  const shown = open && all ? rows.length : limit;
  const after = open && all ? [] : far.filter((r) => (r.place ?? 0) > Math.min(limit, it.rows.length));
  return (
    <div className="grid gap-2">
      <RankList rows={rows} crestOf={crestOf} limit={shown} onTeam={onTeam} per={10} mark={mark} />
      {after.length ? (
        <>
          <p className="text-center text-xs leading-none text-muted" aria-hidden>· · ·</p>
          <RankList rows={after} crestOf={crestOf} limit={after.length} onTeam={onTeam} mark={mark} />
        </>
      ) : null}
      {more > 0 ? (
        <button type="button" onClick={open ? () => setOpen(false) : expand} disabled={busy} className="aa-chip justify-self-center px-4 py-2 text-sm">
          {busy ? "Carico la classifica…" : open ? `Solo i primi ${limit}` : `Mostra tutti gli arcieri (${total})`}
        </button>
      ) : null}
      {err ? <p className="text-center text-xs text-[#f0a08a]">{err}</p> : null}
    </div>
  );
}

/** una classifica divisa per categoria (e tipologia): pastiglie e la lista */
/** i primi tre della classifica sul podio, con gli stemmi delle compagnie */
function TeamPodium({ rows, crestOf, onTeam }: { rows: StandingRow[]; crestOf: (t: string) => Crest | null; onTeam?: (name: string) => void }) {
  const top = rows.slice(0, 3).map((r) => {
    const c = crestOf(r.name);
    const drawnCrest = c?.logoUrl ? null : drawCrest(r.name);
    return { key: r.name, name: titleName(r.name), mark: `${num(pts(r))} ${r.camp != null ? "pt camp." : "punti"}`, logo: c?.logoUrl ?? drawnCrest?.logo ?? null, color: c?.color ?? drawnCrest?.color ?? "#1f7a46" };
  });
  return <CrestPodium rows={top} onPick={onTeam ? (key) => onTeam(key) : undefined} />;
}

function SplitBoard({ items, crestOf, team, limit, empty, start, mark, far }: {
  items: Standing[];
  crestOf: (t: string) => Crest | null;
  team?: boolean;
  limit: number;
  empty: string;
  /** la categoria su cui aprire (quella di chi guarda) */
  start?: { group: string; tipologia: string } | null;
  /** i nostri (o la nostra compagnia), evidenziati */
  mark?: (r: StandingRow) => "tu" | "nostro" | null;
  /** le righe dei nostri in quella classifica, anche oltre i primi */
  far?: (it: Standing) => StandingRow[];
}) {
  const [shown, setShown] = useState<string | null>(null);
  const { groups, order } = useSplit(items);
  const [g, setG] = useState("");
  const g0 = start?.group || "Tutti";
  const group = order.includes(g) ? g : order.includes(g0) ? g0 : order[0] ?? "";
  const tips = [...(groups.get(group)?.keys() ?? [])];
  const [t, setT] = useState("");
  const t0 = start?.tipologia || "Tutte";
  const tip = tips.includes(t) ? t : group === g0 && tips.includes(t0) ? t0 : tips[0] ?? "";
  const it = groups.get(group)?.get(tip);
  if (!items.length) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <div className="grid gap-2">
      <Chips value={group} options={order} onChange={setG} />
      <Chips value={tip} options={tips} onChange={setT} />
      {it && team && it.rows.length >= 3 ? (
        <>
          <TeamPodium rows={it.rows} crestOf={crestOf} onTeam={setShown} />
          <RankList rows={it.rows.slice(3)} crestOf={crestOf} team={team} limit={limit - 3} onTeam={setShown} per={6} mark={mark} />
        </>
      ) : it && !team ? <FullRanking key={`${it.kind}|${it.garaId}|${it.season}|${it.category}`} it={it} crestOf={crestOf} limit={limit} onTeam={setShown} mark={mark} far={far?.(it) ?? []} /> : it ? <RankList rows={it.rows} crestOf={crestOf} team={team} limit={limit} onTeam={setShown} mark={mark} /> : null}
      {team ? <p className="px-1 text-[0.7rem] text-muted">Tocca una compagnia per vedere tutti i suoi arcieri.</p> : null}
      {shown ? <TeamArchersSheet team={shown} crest={crestOf(shown)} onClose={() => setShown(null)} /> : null}
    </div>
  );
}

/** Tutti gli arcieri di una compagnia nel campionato (classifica generale arcieri), dal migliore. */
export function TeamArchersSheet({ team, crest, onClose }: { team: string; crest: Crest | null; onClose: () => void }) {
  const { data, error, loading } = useLoad(`fitast-team-${team}`, () => fitastTeamArchers({ data: { team } }));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  if (typeof document === "undefined") return null;
  const list: TeamArcher[] = data?.archers ?? [];
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/65 md:items-center md:bg-black/55 md:backdrop-blur-[3px]" onClick={onClose} role="dialog" aria-modal="true" aria-label={`Arcieri di ${titleName(team)}`}>
      <div className="aa-sheet grid max-h-[88dvh] w-full max-w-lg grid-rows-[auto_minmax(0,1fr)] gap-3 overflow-hidden rounded-t-3xl border-t border-hair bg-elev p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] md:rounded-3xl md:border" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center gap-3">
          <CrestMark crest={crest} team={team} size={46} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-display text-2xl leading-tight">{crest?.name ?? titleName(team)}</h2>
            <p className="text-xs text-muted">{loading ? "Leggo la classifica…" : `${list.length} ${list.length === 1 ? "arciere" : "arcieri"} nel campionato${data?.season ? ` · ${data.season}` : ""}`}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Chiudi" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/[0.06]">
            <Glyph name="close" size={18} />
          </button>
        </header>
        <div className="-mx-1 overflow-y-auto px-1">
          {error ? <ErrorNote text={error} /> : loading ? <Loading /> : !list.length ? (
            <p className="py-6 text-center text-sm text-muted">Nessun arciere di questa compagnia nella classifica generale. Tocca «Aggiorna» per leggerla intera.</p>
          ) : (
            <ol className="grid gap-1.5">
              {list.map((a, i) => (
                <li key={`${a.name}-${i}`} className="flex items-center gap-2.5 rounded-xl bg-white/[0.035] px-2.5 py-2">
                  <span className="w-6 shrink-0 text-center font-display text-base tabular-nums text-muted">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{titleName(a.name)}</span>
                    <span className="block truncate text-xs text-muted">{[titleName(cleanCategory(a.category)), a.place ? `${a.place}° in categoria` : ""].filter(Boolean).join(" · ")}</span>
                  </span>
                  {a.place && a.place <= 3 ? <Medal place={a.place} size={26} /> : null}
                  <span className="shrink-0 text-right">
                    <b className="block font-display text-lg leading-none tabular-nums">{num(a.points)}</b>
                    <span className="text-[0.58rem] uppercase tracking-wider text-muted">pt camp.</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** classifiche FITAST salvate e il loro aggiornamento dal portale (uno per scheda) */
export function useFitastLeague(companies: Crest[]) {
  const [nonce, setNonce] = useState(0);
  const { data, error, loading } = useLoad(`fitast-standings-${nonce}`, () => fitastStandings());
  const crestOf = useCrests(companies);
  const [sync, setSync] = useState<SyncProgress | null>(null);
  const stop = useRef(false);
  const running = Boolean(sync && !sync.done);

  /** `full`: rilegge tutto da capo; altrimenti solo le novità (gare nuove, risultati non ancora definitivi, prossime piazzole) */
  async function refresh(full = false) {
    stop.current = false;
    setSync({ step: full ? "Rileggo tutto" : "Cerco le novità", pages: 0, saved: 0 });
    try {
      await syncStandings({
        onProgress: (p) => setSync({ ...p }),
        stop: () => stop.current,
        full,
      });
    } catch (e) {
      setSync((s) => ({ ...(s ?? { step: "", pages: 0, saved: 0 }), done: true, error: e instanceof Error ? e.message : "Aggiornamento non riuscito." }));
    }
    setNonce((n) => n + 1);
  }
  // si aggiorna da solo quando le classifiche salvate sono vecchie. Contano le classifiche, non le piazzole delle
  // prossime gare (rilette più spesso: facevano sembrare tutto aggiornato e i risultati dell'ultima gara non
  // arrivavano); e si riprova ogni tre ore, non una volta sola finché l'app resta aperta
  useEffect(() => {
    if (!data) return;
    const now = Date.now();
    let old = leagueStale(data.items, now, STALE_MS);
    let may = askAgain(lastAutoSync, now, RETRY_MS);
    try {
      may = may && askAgain(sessionStorage.getItem("aa-fitast-league"), now, RETRY_MS);
      // classifiche di gara salvate quando una lettura a metà passava per buona: una volta si rileggono subito,
      // per intero, senza aspettare che invecchino
      if (!old && may && savedBefore(data.items, WHOLE_SINCE) && !localStorage.getItem("aa-fitast-intere")) {
        localStorage.setItem("aa-fitast-intere", "1");
        old = true;
      }
      if (old && may) sessionStorage.setItem("aa-fitast-league", String(now));
    } catch {
      /* senza memoria del browser vale quella di questa pagina */
    }
    if (old && may) {
      lastAutoSync = now;
      void refresh();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );

  const items = useMemo(() => data?.items ?? [], [data]);
  const genSq = useMemo(() => items.filter((x) => x.kind === "generale-squadre"), [items]);
  const genAr = useMemo(() => items.filter((x) => x.kind === "generale-arcieri"), [items]);
  const gare = useMemo(() => {
    const byId = new Map<string, { id: string; title: string; day: string; arcieri: Standing[]; squadre: Standing[] }>();
    for (const x of items) {
      if (x.kind !== "gara-arcieri" && x.kind !== "gara-squadre") continue;
      const g = byId.get(x.garaId) ?? { id: x.garaId, title: x.garaTitle, day: x.day, arcieri: [], squadre: [] };
      (x.kind === "gara-arcieri" ? g.arcieri : g.squadre).push(x);
      g.title ||= x.garaTitle;
      g.day ||= x.day;
      byId.set(x.garaId, g);
    }
    return [...byId.values()].sort((a, b) => b.day.localeCompare(a.day));
  }, [items]);
  return { data, error, loading, crestOf, sync, running, refresh, stop: () => { stop.current = true; }, genSq, genAr, gare };
}
export type FitastLeagueState = ReturnType<typeof useFitastLeague>;

/** in cima: il campionato, quando è stato letto e il pulsante per rileggerlo dal portale */
export function FitastHeader({ league }: { league: FitastLeagueState }) {
  const { data, sync, running, error } = league;
  return (
    <Card className="grid gap-3 overflow-hidden">
      <div className="flex items-start gap-3">
        <FitastLogo size={82} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-2xl leading-tight">Campionato FITAST</h2>
          <p className="text-sm text-muted">{data?.seasonName || "Campionato in corso"}</p>
          {data?.updatedAt ? <p className="mt-0.5 text-xs text-muted">Aggiornate il {new Date(data.updatedAt).toLocaleString("it-IT", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</p> : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {running ? (
          <button type="button" className="aa-chip" onClick={league.stop}>Ferma</button>
        ) : (
          <>
            <button type="button" className="aa-chip border-[#e0b15a]/50 text-[#f1cf8a]" onClick={() => void league.refresh()}>Aggiorna</button>
          </>
        )}
        {sync ? <span className="text-xs text-muted">{running ? `${sync.step} · ${sync.pages} pagine lette` : sync.error ? sync.error : sync.saved ? `Aggiornate ${sync.saved} classifiche in ${sync.pages} pagine.` : `Nessuna novità (${sync.pages} pagine controllate).`}</span> : null}
      </div>
      {sync?.done && sync.note ? <p className="break-words text-xs text-muted">{sync.note}</p> : null}
      {sync?.done && sync.diag?.length && !sync.saved ? (
        <details className="rounded-2xl bg-white/[0.03] p-3 text-xs text-muted">
          <summary className="cursor-pointer">Dettagli tecnici (classifiche senza righe)</summary>
          <p className="mt-1 break-all font-mono text-[0.62rem] leading-snug">{sync.diag.join(" | ")}</p>
        </details>
      ) : null}
      {error ? <ErrorNote text={error} /> : null}
    </Card>
  );
}

/** classifica generale compagnie del campionato (punti per tipologia, con stemmi e medaglie) */
export function FitastCompanyBoard({ league }: { league: FitastLeagueState }) {
  return <SplitBoard items={league.genSq} crestOf={league.crestOf} team limit={40} empty={league.running ? "In lettura…" : "Ancora non letta: tocca Aggiorna."} />;
}

export type TeamMetric = "avg" | "members" | "gare";

/**
 * Classifica delle compagnie con i numeri veri del campionato FITAST (non quelli dell'app): media dei punti
 * per arciere, arcieri in gara, gare disputate. Podio con gli stemmi; tocca una compagnia per i suoi arcieri.
 */
export function FitastTeamsBoard({ league, metric }: { league: FitastLeagueState; metric: TeamMetric }) {
  const { data, error, loading } = useLoad(`fitast-teams-${league.data?.updatedAt ?? ""}`, () => fitastTeamStats());
  const [shown, setShown] = useState<string | null>(null);
  if (error) return <ErrorNote text={error} />;
  if (loading && !data) return <Loading />;
  const value = (t: TeamStat) => (metric === "avg" ? t.avg ?? 0 : metric === "members" ? t.archers : t.gare);
  const teams = (data?.teams ?? []).filter((t) => (metric === "avg" ? t.avg != null : value(t) > 0)).sort((a, b) => value(b) - value(a) || a.team.localeCompare(b.team, "it"));
  if (!teams.length) return <p className="text-sm text-muted">{league.running ? "In lettura…" : "Ancora nessun dato: tocca «Aggiorna»."}</p>;
  const fmt = (t: TeamStat) => (metric === "avg" ? (t.avg ?? 0).toFixed(1).replace(".", ",") : String(value(t)));
  const unit = metric === "avg" ? "pt per arciere" : metric === "members" ? "arcieri" : "gare";
  const max = Math.max(...teams.map(value), 1);
  const top = teams.slice(0, 3).map((t) => {
    const c = league.crestOf(t.team);
    const d = c?.logoUrl ? null : drawCrest(t.team);
    return { key: t.team, name: c?.name ?? titleName(t.team), mark: `${fmt(t)} ${unit}`, logo: c?.logoUrl ?? d?.logo ?? null, color: c?.color ?? d?.color ?? "#1f7a46" };
  });
  return (
    <div className="grid gap-2">
      {teams.length >= 2 ? <CrestPodium rows={top} onPick={setShown} /> : null}
      <HPages
        items={teams.slice(teams.length >= 2 ? 3 : 0, 40)}
        per={6}
        keyOf={(t) => t.team}
        labelOf={(_a, _b, p) => { const f = (teams.length >= 2 ? 4 : 1) + p * 6; return `${f}–${f + 5}`; }}
        render={(t, i) => {
          const c = league.crestOf(t.team);
          return (
            <li>
              <button type="button" onClick={() => setShown(t.team)} className="aa-press flex w-full items-center gap-2.5 rounded-xl bg-white/[0.035] px-2.5 py-2 text-left active:bg-white/[0.07]">
                <Place place={(teams.length >= 2 ? 4 : 1) + i} />
                <CrestMark crest={c} team={t.team} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{c?.name ?? titleName(t.team)}</span>
                  <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-white/[0.06]"><span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(4, (value(t) / max) * 100)}%` }} /></span>
                  <span className="mt-0.5 block truncate text-[0.68rem] text-muted">{[`${t.archers} arcieri`, `${t.gare} ${t.gare === 1 ? "gara" : "gare"}`, t.avg != null ? `media ${t.avg.toFixed(1).replace(".", ",")}` : ""].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="shrink-0 text-right">
                  <b className="block font-display text-lg leading-none tabular-nums">{fmt(t)}</b>
                  <span className="text-[0.58rem] uppercase tracking-wider text-muted">{metric === "avg" ? "media" : unit}</span>
                </span>
              </button>
            </li>
          );
        }}
      />
      <p className="px-1 text-[0.7rem] text-muted">Dati del campionato FITAST{data?.season ? ` (${data.season})` : ""}. Tocca una compagnia per vedere tutti i suoi arcieri.</p>
      {shown ? <TeamArchersSheet team={shown} crest={league.crestOf(shown)} onClose={() => setShown(null)} /> : null}
    </div>
  );
}

/** arcieri del campionato per categoria: i primi dieci e, a richiesta, tutti */
export function FitastArchersCard({ league }: { league: FitastLeagueState }) {
  return (
    <Card className="grid gap-3">
      <div>
        <h3 className="font-display text-xl">Classifica generale arcieri</h3>
        <p className="text-xs text-muted">I primi dieci di ogni categoria del campionato (Messeri, Madonne, Juniores, Juvenis, Pueri); sotto la lista puoi aprire tutti gli altri.</p>
      </div>
      <SplitBoard items={league.genAr} crestOf={league.crestOf} limit={10} empty={league.running ? "In lettura…" : "Ancora non letta: tocca Aggiorna."} />
    </Card>
  );
}

/** ogni gara del campionato: primi tre arcieri per categoria e squadre */
export type OurArcher = { userId: string; name: string; team: string; category: string; place: number | null };

/**
 * Tutta la classifica di una gara del campionato, dentro la scheda della gara: si apre sulla categoria
 * dell'arciere, i primi tre, poi i nostri (anche se lontani dal podio), e a richiesta tutti.
 */
export function GaraBoard({ garaId, ours, me, crestOf, myTeam }: { garaId: string; ours: OurArcher[]; me: string; crestOf: (t: string) => Crest | null; myTeam: string }) {
  const { data, error, loading } = useLoad(`fitast-gara-${garaId}`, () => fitastGaraBoard({ data: { garaId } }));
  const arcieri = useMemo(() => data?.arcieri ?? [], [data]);
  const { groups, order } = useSplit(arcieri);
  const mine = ours.find((o) => o.userId === me) ?? ours[0] ?? null;
  const start = mine ? categoryGroup(mine.category) : { group: "", tipologia: "" };
  const [g, setG] = useState("");
  const group = order.includes(g) ? g : order.includes(start.group || "Tutti") ? start.group || "Tutti" : order[0] ?? "";
  const tips = [...(groups.get(group)?.keys() ?? [])];
  const [t, setT] = useState("");
  const tip = tips.includes(t) ? t : tips.includes(start.tipologia || "Tutte") ? start.tipologia || "Tutte" : tips[0] ?? "";
  const it = groups.get(group)?.get(tip);
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const ourKeys = useMemo(() => new Map(ours.map((o) => [`${nameKey(o.name)}|${teamKey(o.team)}`, o.userId])), [ours]);
  const mark = (r: StandingRow) => {
    const id = ourKeys.get(`${nameKey(r.name)}|${teamKey(r.team ?? "")}`);
    return id == null ? null : id === me ? "tu" : "nostro";
  };
  const myTeamK = teamKey(myTeam);
  const markTeam = (r: StandingRow) => (myTeamK && teamKey(r.name) === myTeamK ? ("nostro" as const) : null);
  if (loading) return <Loading />;
  if (error) return <ErrorNote text={error} />;
  if (!arcieri.length) return <p className="text-sm text-muted">Classifica arcieri non ancora letta.</p>;
  const rows = it?.rows ?? [];
  const far = rows.slice(3).filter((r) => mark(r));
  return (
    <div className="grid gap-2">
      <Chips value={group} options={order} onChange={(v) => { setG(v); setOpen(false); }} />
      <Chips value={tip} options={tips} onChange={(v) => { setT(v); setOpen(false); }} />
      {open ? (
        <RankList rows={rows} crestOf={crestOf} limit={rows.length} onTeam={setShown} mark={mark} per={8} />
      ) : (
        <>
          <RankList rows={rows} crestOf={crestOf} limit={3} onTeam={setShown} mark={mark} />
          {far.length ? (
            <>
              <p className="text-center text-xs leading-none text-muted" aria-hidden>· · ·</p>
              <RankList rows={far} crestOf={crestOf} limit={far.length} onTeam={setShown} mark={mark} />
            </>
          ) : null}
        </>
      )}
      {rows.length > 3 ? (
        <button type="button" onClick={() => setOpen((v) => !v)} className="aa-chip justify-self-center px-4 py-2 text-sm">
          {open ? "Solo i primi e i nostri" : `Mostra tutti i ${rows.length} arcieri`}
        </button>
      ) : null}
      {data?.squadre.length ? (
        <div className="mt-1 grid gap-1.5">
          <p className="text-sm font-semibold">Squadre</p>
          <TeamsOfGara items={data.squadre} crestOf={crestOf} mark={markTeam} onTeam={setShown} />
        </div>
      ) : null}
      <p className="px-1 text-[0.7rem] text-muted">Tocca una riga per vedere tutti gli arcieri di quella compagnia nel campionato.</p>
      {shown ? <TeamArchersSheet team={shown} crest={crestOf(shown)} onClose={() => setShown(null)} /> : null}
    </div>
  );
}

/** la classifica squadre di una gara: le sue categorie e la nostra compagnia evidenziata */
function TeamsOfGara({ items, crestOf, mark, onTeam }: { items: Standing[]; crestOf: (t: string) => Crest | null; mark: (r: StandingRow) => "tu" | "nostro" | null; onTeam: (name: string) => void }) {
  const opts = items.map((x) => cleanCategory(x.category) || "Tutte");
  const [c, setC] = useState("");
  const i = Math.max(0, opts.indexOf(c));
  const it = items[i];
  const rows = it?.rows ?? [];
  const ourAt = rows.findIndex((r) => mark(r));
  return (
    <div className="grid gap-1.5">
      <Chips value={opts[i] ?? ""} options={opts} onChange={setC} />
      <RankList rows={rows} crestOf={crestOf} team limit={Math.max(3, Math.min(5, rows.length))} onTeam={onTeam} mark={mark} />
      {ourAt >= 5 ? <RankList rows={[rows[ourAt]]} crestOf={crestOf} team limit={1} onTeam={onTeam} mark={mark} /> : null}
    </div>
  );
}

export function FitastGare({ league }: { league: FitastLeagueState }) {
  const { gare, crestOf, running } = league;
  return (
    <div className="grid gap-2">
      <h3 className="px-1 font-display text-xl">Gare del campionato</h3>
      {!gare.length ? (
        <Card>
          <p className="text-sm text-muted">{running ? "In lettura…" : "Nessuna gara ancora letta: tocca Aggiorna. Le gare si riconoscono dal calendario dell'app, o dopo una ricerca del proprio nome in Gare."}</p>
        </Card>
      ) : null}
      {gare.map((g) => (
        <Card key={g.id} className="grid gap-3">
          <div className="flex items-start gap-3">
            <Insignia symbol="target" metal="gold" enamel="ruby" shape="shield" size={44} />
            <div className="min-w-0 flex-1">
              <p className="font-display text-lg leading-tight">{titleName(g.title) || `Gara ${g.id}`}</p>
              <p className="text-xs text-muted">{[fmtDay(g.day), `gara ${g.id}`].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
          <div className="grid gap-1.5">
            <p className="text-sm font-semibold">Primi tre arcieri</p>
            <SplitBoard items={g.arcieri} crestOf={crestOf} limit={3} empty="Classifica arcieri non ancora letta." />
          </div>
          <div className="grid gap-1.5">
            <p className="text-sm font-semibold">Squadre</p>
            <SplitBoard items={g.squadre} crestOf={crestOf} team limit={3} empty="Classifica squadre non ancora letta." />
          </div>
        </Card>
      ))}
    </div>
  );
}

/** tutta la parte FITAST insieme (campionato, compagnie, arcieri, gare) */
export function FitastLeague({ companies }: { companies: Crest[] }) {
  const league = useFitastLeague(companies);
  if (league.loading && !league.data) return <Loading />;
  return (
    <div className="grid gap-4">
      <FitastHeader league={league} />
      <Card className="grid gap-3">
        <div>
          <h3 className="font-display text-xl">Classifica generale compagnie</h3>
          <p className="text-xs text-muted">I punti del campionato di ogni compagnia.</p>
        </div>
        <FitastCompanyBoard league={league} />
      </Card>
      <FitastArchersCard league={league} />
      <FitastGare league={league} />
    </div>
  );
}

const NO_CRESTS: Crest[] = [];

/**
 * Le gare del campionato una alla volta: si sceglie la gara (o si scorre con le frecce, dalla più recente) e
 * se ne vedono tutte le classifiche, arcieri per categoria e tipo d'arco e squadre, aperte sulla propria.
 */
function ChampGare({ league, fallbackTeam }: { league: FitastLeagueState; fallbackTeam: string }) {
  const { gare, crestOf, running } = league;
  const [id, setId] = useState("");
  const steps = useMemo(() => stepsOf(gare.map((g) => ({ gara_id: g.id, gara_title: g.title, held_on: g.day || null, season: league.data?.season ?? "", category: "", rows: [] }))), [gare, league.data?.season]);
  const i = Math.max(0, gare.findIndex((g) => g.id === id));
  const g = gare[i];
  const { data: ours } = useLoad(`fitast-gara-ours-${g?.id ?? ""}`, () => (g ? fitastGaraOurs({ data: { garaId: g.id } }) : Promise.resolve(null)));
  if (!g) return <Card><p className="text-sm text-muted">{running ? "In lettura…" : "Nessuna gara del campionato ancora letta: tocca Aggiorna."}</p></Card>;
  const label = (x: (typeof gare)[number]) => {
    const st = steps.get(x.id);
    return [fmtDay(x.day), st?.n ? `${st.n}ª tappa` : "", st?.champ || titleName(x.title) || `Gara ${x.id}`].filter(Boolean).join(" · ");
  };
  const step = steps.get(g.id);
  const arrow = "grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/[0.06] disabled:opacity-30";
  return (
    <Card className="grid gap-3">
      <div className="flex items-center gap-2">
        <button type="button" className={arrow} aria-label="Gara precedente" disabled={i >= gare.length - 1} onClick={() => setId(gare[i + 1].id)}>
          <Glyph name="chevron" size={18} className="rotate-180" />
        </button>
        <Select value={g.id} onChange={(e) => setId(e.target.value)} aria-label="Gara del campionato" className="min-w-0 flex-1">
          {gare.map((x) => <option key={x.id} value={x.id}>{label(x)}</option>)}
        </Select>
        <button type="button" className={arrow} aria-label="Gara successiva" disabled={i <= 0} onClick={() => setId(gare[i - 1].id)}>
          <Glyph name="chevron" size={18} />
        </button>
      </div>
      <div className="flex items-start gap-3">
        <Insignia symbol="target" metal="gold" enamel="ruby" shape="shield" size={44} />
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg leading-tight">{titleName(g.title) || `Gara ${g.id}`}</p>
          <p className="text-xs text-muted">{[fmtDay(g.day), step?.n ? `${step.n}ª tappa${step.champ ? ` del ${step.champ}` : ""}` : `gara ${gare.length - i} di ${gare.length}`].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      <GaraBoard key={g.id} garaId={g.id} ours={ours?.ours ?? []} me={ours?.me ?? ""} crestOf={crestOf} myTeam={ours?.myTeam || fallbackTeam} />
    </Card>
  );
}
/** gruppo e tipologia di una categoria, per riconoscere la stessa classifica scritta in due modi */
const catKey = (c: string) => {
  const x = categoryGroup(c);
  return `${x.group || "Tutti"}|${x.tipologia || "Tutte"}`;
};

/**
 * La classifica generale del campionato, per la pagina Classifiche: dove sei tu (posto, categoria, punti),
 * poi gli arcieri per categoria o le compagnie. Si apre sulla tua categoria, con te e la tua compagnia
 * evidenziati anche quando siete lontani dai primi.
 */
export function FitastGeneral() {
  const { data: who } = useLoad("fitast-general-ours", () => fitastGeneralOurs());
  const league = useFitastLeague(who?.companies ?? NO_CRESTS);
  const [view, setView] = useState<"arcieri" | "compagnie" | "gare">("arcieri");
  const [team, setTeam] = useState<string | null>(null);
  const ours = useMemo(() => who?.ours ?? [], [who]);
  const me = ours.find((o) => o.me) ?? null;
  const myTeam = who?.teams?.[0] ?? "";
  const keys = useMemo(() => new Map(ours.map((o) => [`${nameKey(o.name)}|${teamKey(o.team)}`, o.me ? ("tu" as const) : ("nostro" as const)])), [ours]);
  const mark = useCallback((r: StandingRow) => keys.get(`${nameKey(r.name)}|${teamKey(r.team ?? "")}`) ?? null, [keys]);
  const teamKeys = useMemo(() => new Set((who?.teams ?? []).map((t) => teamKey(t)).filter((k) => k.length >= 3)), [who]);
  const markTeam = useCallback((r: StandingRow) => (teamKeys.has(teamKey(r.name)) ? ("nostro" as const) : null), [teamKeys]);
  // i nostri in quella classifica, con il posto che hanno lì (non quello della categoria più precisa)
  const far = useCallback(
    (it: Standing) => {
      const k = catKey(it.category);
      return ours
        .flatMap((o) => {
          const e = o.entries.find((x) => x.category === it.category) ?? o.entries.find((x) => catKey(x.category) === k);
          return e ? [{ place: e.place, name: o.name, team: o.team, score: e.score, camp: e.camp }] : [];
        })
        .sort((a, b) => (a.place ?? 1e9) - (b.place ?? 1e9));
    },
    [ours],
  );
  const start = me ? categoryGroup(me.category) : null;
  if (league.loading && !league.data) return <Loading />;
  return (
    <div className="grid gap-3">
      <FitastHeader league={league} />
      {me ? (
        <Card className="flex items-center gap-3">
          <CrestMark crest={league.crestOf(me.team)} team={me.team} size={46} />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted">La tua posizione</p>
            <p className="font-display text-[1.7rem] leading-none tabular-nums">
              {me.place ? `${me.place}°` : "—"}
              {me.size ? <span className="ml-1.5 text-base text-muted">su {me.size}</span> : null}
            </p>
            <p className="mt-1 truncate text-xs text-muted">{[titleName(me.category), me.camp != null ? `${num(me.camp)} pt campionato` : ""].filter(Boolean).join(" · ")}</p>
            <p className="truncate text-xs text-muted">{titleName(me.team)}</p>
          </div>
        </Card>
      ) : null}
      <Segmented value={view} onChange={setView} options={[{ id: "arcieri", label: "Arcieri" }, { id: "compagnie", label: "Compagnie" }, { id: "gare", label: "Gara per gara" }]} />
      {view === "gare" ? (
        <ChampGare league={league} fallbackTeam={myTeam} />
      ) : view === "arcieri" ? (
        <Card className="grid gap-3">
          <div>
            <h3 className="font-display text-xl">Classifica generale arcieri</h3>
            <p className="text-xs text-muted">Punti del campionato per categoria e tipo d'arco.{ours.length ? " In evidenza tu e gli arcieri della tua compagnia." : ""}</p>
          </div>
          <SplitBoard items={league.genAr} crestOf={league.crestOf} limit={10} empty={league.running ? "In lettura…" : "Ancora non letta: tocca Aggiorna."} start={start} mark={mark} far={far} />
          {myTeam && league.genAr.length ? (
            <button type="button" onClick={() => setTeam(myTeam)} className="aa-chip justify-self-center px-4 py-2 text-sm">
              Tutti i nostri arcieri nel campionato
            </button>
          ) : null}
        </Card>
      ) : (
        <Card className="grid gap-3">
          <div>
            <h3 className="font-display text-xl">Classifica generale compagnie</h3>
            <p className="text-xs text-muted">I punti del campionato di ogni compagnia.</p>
          </div>
          <SplitBoard items={league.genSq} crestOf={league.crestOf} team limit={40} empty={league.running ? "In lettura…" : "Ancora non letta: tocca Aggiorna."} mark={markTeam} />
        </Card>
      )}
      {team ? <TeamArchersSheet team={team} crest={league.crestOf(team)} onClose={() => setTeam(null)} /> : null}
    </div>
  );
}

/** il logo vero della F.IT.A.ST. (Formazione Italiana Arcieri Storici), dal suo sito */
export function FitastLogo({ size = 40, className }: { size?: number; className?: string }) {
  return <img src="/fitast-logo.webp" alt="F.IT.A.ST." width={size} height={size} className={["shrink-0 object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.5)]", className].filter(Boolean).join(" ")} loading="lazy" decoding="async" />;
}

/**
 * Gli arcieri di una compagnia nel campionato FITAST, dentro la scheda della compagnia: li vede chiunque.
 * Chi è già nell'app ha il suo avatar; chi è nella compagnia e non si è ancora collegato tocca «Sono io».
 */
export function TeamArchersInline({ team, canClaim = false, first = 8, onClaimed }: { team: string; canClaim?: boolean; first?: number; onClaimed?: () => void }) {
  const [nonce, setNonce] = useState(0);
  const { data, error, loading } = useLoad(`fitast-team-inline-${team}-${nonce}`, () => fitastTeamArchers({ data: { team } }));
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const list: TeamArcher[] = data?.archers ?? [];
  const linkedMe = Boolean(data?.myLink);
  async function claim(a: TeamArcher) {
    setBusy(a.name);
    setErr("");
    try {
      await setFitastLink({ data: { name: a.name, team } });
      setNonce((n) => n + 1);
      onClaimed?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Non riuscito");
    } finally {
      setBusy("");
    }
  }
  if (loading) return <p className="text-xs text-muted">Leggo gli arcieri del campionato…</p>;
  if (error) return <ErrorNote text={error} />;
  if (!list.length) return <p className="text-xs text-muted">Nessun arciere di questa compagnia nelle classifiche del campionato salvate. Si riempie con «Aggiorna».</p>;
  const shown = all ? list : list.slice(0, first);
  const inApp = list.filter((a) => a.member && "memberId" in a.member).length;
  return (
    <div className="grid gap-1.5">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted">
        Arcieri nel campionato · {list.length}{inApp ? ` · ${inApp} nell'app` : ""}{data?.season ? ` · ${data.season}` : ""}
      </p>
      <ol className="grid gap-1">
        {shown.map((a, i) => {
          const m = a.member;
          const face = m && "memberId" in m ? m : null;
          return (
            <li key={`${a.name}-${i}`} className="flex items-center gap-2.5 rounded-xl bg-black/15 px-2.5 py-1.5">
              {face ? (
                face.photoUrl ? <img src={face.photoUrl} alt="" loading="lazy" decoding="async" className="h-8 w-8 shrink-0 rounded-full object-cover" /> : <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold text-white" style={{ background: face.color }}>{face.label.slice(0, 1).toUpperCase()}</span>
              ) : (
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/[0.06] text-xs font-semibold tabular-nums text-muted">{i + 1}</span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{titleName(a.name)}</span>
                <span className="block truncate text-[0.7rem] text-muted">{[titleName(cleanCategory(a.category)), a.place ? `${a.place}° in categoria` : "", face ? (face.me ? "sei tu" : `nell'app: ${face.label}`) : m ? "già collegato" : ""].filter(Boolean).join(" · ")}</span>
              </span>
              {a.points != null ? <b className="shrink-0 font-display text-base tabular-nums">{num(a.points)}</b> : null}
              {canClaim && !linkedMe && !m ? (
                <button type="button" disabled={Boolean(busy)} onClick={() => void claim(a)} className="aa-press min-h-8 shrink-0 rounded-full bg-accent px-2.5 text-[0.7rem] font-semibold text-accent-fg disabled:opacity-50">
                  {busy === a.name ? "Collego…" : "Sono io"}
                </button>
              ) : null}
            </li>
          );
        })}
      </ol>
      {list.length > first ? (
        <button type="button" onClick={() => setAll((v) => !v)} className="aa-chip justify-self-start">{all ? "Mostra meno" : `Vedi tutti i ${list.length}`}</button>
      ) : null}
      {err ? <ErrorNote text={err} /> : null}
    </div>
  );
}

/**
 * Appena entrato in una compagnia: «Sei uno di loro?». Toccando il proprio nome il profilo (e l'avatar)
 * si collega al nome FITAST: le gare del campionato si riempiono da sole.
 */
export function JoinLinkSheet({ team, companyName, onClose }: { team: string; companyName: string; onClose: () => void }) {
  const [done, setDone] = useState(false);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/70 md:items-center md:bg-black/60 md:backdrop-blur-[3px]" role="dialog" aria-modal="true" aria-label="Collega il tuo nome FITAST">
      <div className="aa-sheet grid max-h-[88dvh] w-full max-w-lg grid-rows-[auto_minmax(0,1fr)_auto] gap-3 overflow-hidden rounded-t-3xl border-t border-hair bg-elev p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] md:rounded-3xl md:border">
        <header className="flex items-center gap-3">
          <FitastLogo size={52} />
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-2xl leading-tight">{done ? "Collegato" : "Sei uno di loro?"}</h2>
            <p className="text-xs text-muted">{done ? "Profilo e avatar sono uniti al tuo nome FITAST: posti, punti e gare arrivano da soli." : `Gli arcieri di ${companyName} nel campionato FITAST. Tocca «Sono io» sul tuo nome.`}</p>
          </div>
        </header>
        <div className="-mx-1 overflow-y-auto px-1">
          <TeamArchersInline team={team} canClaim first={60} onClaimed={() => setDone(true)} />
        </div>
        <button type="button" onClick={onClose} className="aa-press min-h-11 rounded-2xl border border-line text-sm font-semibold">{done ? "Fatto" : "Non sono in elenco · più tardi"}</button>
      </div>
    </div>,
    document.body,
  );
}
