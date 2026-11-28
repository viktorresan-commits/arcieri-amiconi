/**
 * Albo d'oro dal 2019: le stagioni passate del campionato FITAST salvate dalla scansione dello storico.
 * Per ogni stagione il podio delle compagnie, i podi degli arcieri per categoria e quelli di ogni gara.
 * Lo staff avvia la scansione da qui: va avanti anche cambiando pagina dell'app, tiene acceso lo schermo
 * e, se si ferma, riprende da dove era.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Glyph } from "@/components/icons";
import { Card, ErrorNote, Loading, cx } from "@/components/kit";
import { CrestPodium } from "@/components/podium";
import { useMemberMaybe } from "@/components/shell";
import { Chips, FitastLogo, RankList, useSplit, type Crest } from "@/components/fitast-league";
import { crestOf as drawCrest, titleName } from "@/lib/arcieri/fitast-league";
import { fitastArchive, fitastArchiveSeason, fitastArchiveTrend, type ArchiveBoard, type ArchiveGara, type TrendSeason } from "@/lib/arcieri/fitast-history.api";
import { syncHistory, type HistoryProgress } from "@/lib/arcieri/fitast-history";
import type { Standing, StandingRow } from "@/lib/arcieri/fitast-league.api";
import { useLoad } from "@/lib/arcieri/use-load";

// ——— la scansione: una sola per volta, fuori dai componenti (resta viva cambiando pagina) ———

type WakeLock = { release: () => Promise<void> };
let scan: HistoryProgress | null = null;
let stopFlag = false;
let lock: WakeLock | null = null;
const subs = new Set<() => void>();
const emit = (p: HistoryProgress | null) => {
  scan = p;
  for (const f of subs) f();
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
const running = () => Boolean(scan && !scan.done);

/** lo schermo resta acceso finché la scansione va avanti (dove il telefono lo permette) */
async function keepAwake() {
  try {
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<WakeLock> } }).wakeLock;
    if (wl && !lock && document.visibilityState === "visible") lock = await wl.request("screen");
  } catch {
    lock = null;
  }
}
function letSleep() {
  void lock?.release().catch(() => undefined);
  lock = null;
}
if (typeof document !== "undefined") {
  // tornando nell'app il blocco dello schermo va richiesto di nuovo
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && running()) {
      lock = null;
      void keepAwake();
    }
  });
}

async function startScan() {
  if (running()) return;
  stopFlag = false;
  emit({ step: "Inizio", pages: 0, saved: 0, pct: 0, seasons: 0, seasonsDone: 0, gare: 0, startedAt: Date.now() });
  await keepAwake();
  try {
    await syncHistory({ onProgress: (p) => emit({ ...p }), stop: () => stopFlag });
  } catch (e) {
    emit({ ...(scan ?? { step: "", pages: 0, saved: 0, pct: 0, seasons: 0, seasonsDone: 0, gare: 0, startedAt: Date.now() }), done: true, error: e instanceof Error ? e.message : "Scansione non riuscita." });
  } finally {
    letSleep();
    if (scan && !scan.done) emit({ ...scan, done: true });
  }
}

function useScan() {
  return useSyncExternalStore(subscribe, () => scan, () => null);
}

// ——— l'albo ———

const fmtDay = (d: string) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");
const num = (n: number | null) => (n == null ? "—" : n.toLocaleString("it-IT"));
const toStanding = (b: ArchiveBoard, kind: Standing["kind"], g?: ArchiveGara): Standing => ({ kind, season: "", seasonName: "", garaId: g?.id ?? "", garaTitle: g?.title ?? "", day: g?.day ?? "", category: b.category, rows: b.rows, total: b.total, updatedAt: "" });
const onPodium = (r: StandingRow) => r.place != null && r.place >= 1 && r.place <= 3;

/** tempo che manca, dal ritmo tenuto finora */
function eta(p: HistoryProgress) {
  const spent = Date.now() - p.startedAt;
  if (p.pct < 0.02 || spent < 60_000) return "";
  const min = Math.round((spent * (1 - p.pct)) / p.pct / 60_000);
  return min <= 1 ? "manca circa un minuto" : min < 90 ? `mancano circa ${min} minuti` : `mancano circa ${Math.round(min / 60)} ore`;
}

export function FitastArchiveCard({ crestOf, isOurs, ourName, ourTeams = [] }: { crestOf: (t: string) => Crest | null; /** la nostra compagnia, nel nome del portale */ isOurs: (team: string) => boolean; ourName: string; /** i nomi della nostra compagnia (app e classifiche): per il grafico negli anni */ ourTeams?: string[] }) {
  const who = useMemberMaybe()?.me;
  const staff = Boolean(who && (who.canStaff || who.isSuper));
  const p = useScan();
  const busy = Boolean(p && !p.done);
  const [nonce, setNonce] = useState(0);
  // le stagioni nuove compaiono mentre la scansione va avanti
  const doneNow = p?.seasonsDone ?? 0;
  const finished = Boolean(p?.done);
  useEffect(() => {
    if (doneNow || finished) setNonce((n) => n + 1);
  }, [doneNow, finished]);
  const { data, error } = useLoad(`albo-${nonce}`, () => fitastArchive());
  const seasons = useMemo(() => data?.seasons ?? [], [data]);
  const [pick, setPick] = useState("");
  const season = seasons.find((s) => s.season === pick) ?? seasons[0];
  // cambiando stagione restano la scheda e la categoria scelte (si confrontano gli stessi arcieri anno per anno)
  const [view, setView] = useState<View>("compagnie");
  const [arSel, setArSel] = useState<Sel>({ g: "", t: "" });
  const [sqSel, setSqSel] = useState<Sel>({ g: "", t: "" });
  // tutto letto: lo dice l'ultima scansione di questa sessione o il segno salvato alla fine di una scansione intera
  const complete = p?.done ? p.pct >= 1 : Boolean(data?.complete);

  return (
    <Card className="relative grid scroll-mt-[calc(env(safe-area-inset-top)+8.5rem)] gap-3 overflow-hidden">
      <span id="albo" className="absolute -top-28" aria-hidden />
      <span aria-hidden className="pointer-events-none absolute -left-16 -top-24 h-56 w-56 rounded-full bg-[#e0b15a] opacity-[0.12] blur-3xl" />
      <div className="flex items-center gap-3">
        <FitastLogo size={64} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-2xl leading-tight">Albo d'oro dal 2019</h2>
          <p className="text-xs text-muted">
            {seasons.length
              ? `${seasons.length} ${seasons.length === 1 ? "stagione" : "stagioni"} · ${num(data?.gare ?? 0)} gare · ${num(data?.archers ?? 0)} piazzamenti di arcieri salvati`
              : "Le stagioni passate del campionato, con i podi di compagnie e arcieri."}
          </p>
        </div>
      </div>

      {/* la scansione dello storico non ha più un pulsante: se ne è partita una, se ne vede l'avanzamento */}
      {staff && busy ? <ScanPanel p={p} busy={busy} complete={complete} started={seasons.length > 0 || Boolean(p?.done)} /> : !seasons.length ? <p className="text-sm text-muted">Le stagioni passate non sono ancora state lette.</p> : null}

      {error ? <ErrorNote text={error} /> : null}
      {seasons.length && ourTeams.length ? <CompanyYears key={nonce} teams={ourTeams} name={ourName} /> : null}
      {seasons.length ? (
        <>
          <Chips value={season?.seasonName || season?.season || ""} options={seasons.map((s) => s.seasonName || s.season)} onChange={(v) => setPick(seasons.find((s) => (s.seasonName || s.season) === v)?.season ?? "")} />
          {season ? <SeasonView key={season.season} nonce={nonce} season={season.season} partial={!season.done} crestOf={crestOf} isOurs={isOurs} ourName={ourName} view={view} setView={setView} arSel={arSel} setArSel={setArSel} sqSel={sqSel} setSqSel={setSqSel} /> : null}
        </>
      ) : null}
    </Card>
  );
}

function ScanPanel({ p, busy, complete, started }: { p: HistoryProgress | null; busy: boolean; complete: boolean; started: boolean }) {
  if (busy && p) {
    const pct = Math.round(p.pct * 100);
    const left = eta(p);
    return (
      <div className="grid gap-2 rounded-2xl border border-[#e0b15a]/30 bg-[#e0b15a]/[0.06] p-3">
        <div className="flex items-baseline justify-between gap-2">
          <b className="text-sm">Scansione in corso</b>
          <span className="font-display text-xl tabular-nums text-[#f1cf8a]">{pct}%</span>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.08]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Avanzamento della scansione">
          <div className="h-full rounded-full bg-[linear-gradient(90deg,#b8891c,#f1cf8a)] transition-[width] duration-500" style={{ width: `${Math.max(2, pct)}%` }} />
        </div>
        <p className="truncate text-xs">{p.step}</p>
        <p className="text-xs text-muted">
          {p.seasons ? `Stagioni complete ${p.seasonsDone} su ${p.seasons}` : "Cerco le stagioni"} · {num(p.gare)} gare · {num(p.pages)} pagine lette · {num(p.saved)} classifiche salvate{left ? ` · ${left}` : ""}
        </p>
        <p className="text-[0.7rem] leading-snug text-muted">Lo schermo resta acceso. Puoi usare il resto dell'app: la scansione continua. Se chiudi l'app si ferma e la riprendi da qui, da dove era.</p>
        <button type="button" className="aa-chip justify-self-start" onClick={() => { stopFlag = true; }}>Ferma</button>
      </div>
    );
  }
  return (
    <div className="grid gap-2">
      {p?.done && (p.error || p.note) ? <p className={cx("text-xs", p.error ? "text-[#f0a08a]" : "text-muted")}>{p.error || p.note}</p> : null}
      {p?.done && p.diag?.length ? (
        <details className="rounded-2xl bg-white/[0.03] p-3 text-xs text-muted">
          <summary className="cursor-pointer">Dettagli tecnici della scansione</summary>
          <ul className="mt-1.5 grid gap-1 break-words text-[0.7rem] leading-snug">{p.diag.map((d, i) => <li key={i}>{d}</li>)}</ul>
        </details>
      ) : null}
      {complete ? (
        <button type="button" className="justify-self-start text-xs text-muted underline underline-offset-2" onClick={() => void startScan()}>Cerca stagioni nuove</button>
      ) : (
        <>
          <button type="button" className="aa-press flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[linear-gradient(180deg,#f1cf8a,#c99a35)] px-4 text-sm font-semibold text-[#2a1c05] shadow-[0_10px_24px_-12px_rgba(224,177,90,0.9)]" onClick={() => void startScan()}>
            <Glyph name="history" size={18} />
            {started ? "Riprendi la scansione" : "Scansiona tutto dal 2019"}
          </button>
          <p className="text-[0.7rem] leading-snug text-muted">
            Legge ogni stagione finita: classifiche generali di compagnie e arcieri e, per ogni gara, arcieri per categoria e compagnie. Ci vuole tempo (anche un'ora); poi i dati restano salvati per tutti.
          </p>
        </>
      )}
    </div>
  );
}

type View = "compagnie" | "arcieri" | "gare";

type Sel = { g: string; t: string };
function SeasonView({ season, nonce, partial, crestOf, isOurs, ourName, view, setView, arSel, setArSel, sqSel, setSqSel }: { season: string; nonce: number; partial: boolean; crestOf: (t: string) => Crest | null; isOurs: (team: string) => boolean; ourName: string; view: View; setView: (v: View) => void; arSel: Sel; setArSel: (s: Sel) => void; sqSel: Sel; setSqSel: (s: Sel) => void }) {
  const { data, error, loading } = useLoad(`albo-stagione-${season}-${nonce}`, () => fitastArchiveSeason({ data: { season } }));
  const genSq = useMemo(() => (data?.genSq ?? []).map((b) => toStanding(b, "generale-squadre")), [data]);
  const genAr = useMemo(() => (data?.genAr ?? []).map((b) => toStanding(b, "generale-arcieri")), [data]);
  const gare = data?.gare ?? [];
  // i nostri podi della stagione: generale arcieri, gare (arcieri e compagnie), generale compagnie
  const ours = useMemo(() => {
    if (!data) return 0;
    const ar = (bs: ArchiveBoard[]) => bs.reduce((t, b) => t + b.rows.filter((r) => onPodium(r) && isOurs(r.team)).length, 0);
    const sq = (bs: ArchiveBoard[]) => bs.reduce((t, b) => t + b.rows.filter((r) => onPodium(r) && isOurs(r.name)).length, 0);
    return ar(data.genAr) + sq(data.genSq) + data.gare.reduce((t, g) => t + ar(g.arcieri) + sq(g.squadre), 0);
  }, [data, isOurs]);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote text={error} />;
  if (!data) return null;
  const markTeam = (r: StandingRow) => (isOurs(r.name) ? ("nostro" as const) : null);
  const markArcher = (r: StandingRow) => (isOurs(r.team) ? ("nostro" as const) : null);
  const tabs: [View, string, number][] = [["compagnie", "Compagnie", genSq.length], ["arcieri", "Arcieri", genAr.length], ["gare", "Gare", gare.length]];
  return (
    <div className="grid gap-2.5">
      {partial ? <p className="text-[0.7rem] text-muted">Stagione non ancora letta per intero: la scansione la completa.</p> : null}
      {ours && ourName ? (
        <p className="flex items-center gap-2 rounded-xl border border-[#e0b15a]/35 bg-[#e0b15a]/[0.08] px-3 py-2 text-sm">
          <Glyph name="podium" size={18} />
          <span><b>{ours} {ours === 1 ? "podio" : "podi"}</b> di {ourName} in questa stagione</span>
        </p>
      ) : null}
      <div className="grid grid-cols-3 gap-1 rounded-2xl bg-white/[0.05] p-1">
        {tabs.map(([id, label, n]) => (
          <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={cx("min-h-10 rounded-xl text-[0.78rem] font-semibold", view === id ? "bg-primary text-primary-fg shadow" : "text-muted")}>
            {label} <span className="tabular-nums opacity-70">{n}</span>
          </button>
        ))}
      </div>
      {view === "compagnie" ? (
        genSq.length ? (
          <div className="grid gap-1.5">
            <TeamsBoard items={genSq} crestOf={crestOf} mark={markTeam} sel={sqSel} setSel={setSqSel} />
            {data.rebuiltSq ? (
              <p className="px-1 text-[0.7rem] text-muted">
                {data.rebuiltSq === "squadre"
                  ? "Classifica rifatta sommando i punti campionato delle compagnie nelle gare salvate di questa stagione (la generale del portale manca)."
                  : "Classifica rifatta sommando i punti campionato degli arcieri di ogni compagnia nelle gare salvate di questa stagione (la generale del portale manca)."}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-muted">{data.hidden?.sq ? "La classifica generale delle compagnie salvata per questa stagione era quella di un'altra stagione: resta nascosta finché la scansione non legge quella giusta." : "Classifica generale delle compagnie non ancora salvata."}</p>
        )
      ) : view === "arcieri" ? (
        genAr.length ? (
          <ArchersBoard
            items={genAr}
            crestOf={crestOf}
            mark={markArcher}
            sel={arSel}
            setSel={setArSel}
            note={data.rebuilt ? "Classifica rifatta sommando i punti campionato delle gare salvate di questa stagione: i primi tre di ogni categoria." : "Classifica generale della stagione: i primi tre di ogni categoria."}
          />
        ) : (
          <p className="text-sm text-muted">{data.hidden?.ar ? "La classifica generale degli arcieri salvata per questa stagione era quella di un'altra stagione: resta nascosta finché la scansione non legge quella giusta." : "Classifica generale degli arcieri non ancora salvata."}</p>
        )
      ) : gare.length ? (
        <GareStrip gare={gare} crestOf={crestOf} isOurs={isOurs} markTeam={markTeam} markArcher={markArcher} />
      ) : (
        <p className="text-sm text-muted">Nessuna gara salvata per questa stagione.</p>
      )}
    </div>
  );
}

/** la generale delle compagnie: categoria, podio con gli stemmi e il resto della classifica */
function TeamsBoard({ items, crestOf, mark, sel, setSel }: { items: Standing[]; crestOf: (t: string) => Crest | null; mark: (r: StandingRow) => "nostro" | null; sel: Sel; setSel: (s: Sel) => void }) {
  const { groups, order } = useSplit(items);
  const group = order.includes(sel.g) ? sel.g : order[0] ?? "";
  const tips = [...(groups.get(group)?.keys() ?? [])];
  const tip = tips.includes(sel.t) ? sel.t : tips[0] ?? "";
  const setG = (g: string) => setSel({ g, t: sel.t });
  const setT = (t: string) => setSel({ g: group, t });
  const it = groups.get(group)?.get(tip);
  const rows = it?.rows ?? [];
  const top = rows.slice(0, 3).map((r) => {
    const c = crestOf(r.name);
    const drawn = c?.logoUrl ? null : drawCrest(r.name);
    return { key: r.name, name: titleName(r.name), mark: `${num(r.camp ?? r.score)} ${r.camp != null ? "pt camp." : "punti"}`, logo: c?.logoUrl ?? drawn?.logo ?? null, color: c?.color ?? drawn?.color ?? "#1f7a46" };
  });
  const rest = rows.slice(3);
  return (
    <div className="grid gap-2">
      <Chips value={group} options={order} onChange={setG} />
      <Chips value={tip} options={tips} onChange={setT} />
      {top.length >= 2 ? <CrestPodium rows={top} /> : null}
      <RankList rows={top.length >= 2 ? rest : rows} crestOf={crestOf} team limit={rows.length} mark={mark} per={6} />
    </div>
  );
}

/** i podi degli arcieri di una classifica, categoria per categoria */
function ArchersBoard({ items, crestOf, mark, note, sel: shared, setSel: setShared }: { items: Standing[]; crestOf: (t: string) => Crest | null; mark: (r: StandingRow) => "nostro" | null; note?: string; sel?: Sel; setSel?: (s: Sel) => void }) {
  const { groups, order } = useSplit(items);
  const [own, setOwn] = useState<Sel>({ g: "", t: "" });
  const sel = shared ?? own;
  const setSel = setShared ?? setOwn;
  const group = order.includes(sel.g) ? sel.g : order[0] ?? "";
  const tips = [...(groups.get(group)?.keys() ?? [])];
  const tip = tips.includes(sel.t) ? sel.t : tips[0] ?? "";
  const setG = (g: string) => setSel({ g, t: sel.t });
  const setT = (t: string) => setSel({ g: group, t });
  const it = groups.get(group)?.get(tip);
  return (
    <div className="grid gap-2">
      <Chips value={group} options={order} onChange={setG} />
      <Chips value={tip} options={tips} onChange={setT} />
      {it ? <RankList rows={it.rows.slice(0, 3)} crestOf={crestOf} limit={3} mark={mark} /> : null}
      {note ? <p className="px-1 text-[0.7rem] text-muted">{note}{it && it.total > 3 ? ` In archivio tutti i ${it.total} arcieri di questa categoria.` : ""}</p> : null}
    </div>
  );
}

const oursIn = (g: ArchiveGara, isOurs: (team: string) => boolean) =>
  g.arcieri.reduce((t, b) => t + b.rows.filter((r) => onPodium(r) && isOurs(r.team)).length, 0) + g.squadre.reduce((t, b) => t + b.rows.filter((r) => onPodium(r) && isOurs(r.name)).length, 0);

/** le gare della stagione in una striscia che scorre di lato; sotto, i podi della gara scelta */
function GareStrip({ gare, crestOf, isOurs, markTeam, markArcher }: { gare: ArchiveGara[]; crestOf: (t: string) => Crest | null; isOurs: (team: string) => boolean; markTeam: (r: StandingRow) => "nostro" | null; markArcher: (r: StandingRow) => "nostro" | null }) {
  // dalla prima gara della stagione all'ultima
  const list = useMemo(() => [...gare].sort((a, b) => a.day.localeCompare(b.day)), [gare]);
  const [id, setId] = useState(list[list.length - 1]?.id ?? "");
  const g = list.find((x) => x.id === id) ?? list[list.length - 1];
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // si parte dalla gara più recente, in fondo a destra
    strip.current?.scrollTo({ left: strip.current.scrollWidth });
  }, [list]);
  return (
    <div className="grid gap-2.5">
      <div ref={strip} className="-mx-1 flex snap-x gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]" role="tablist" aria-label="Gare della stagione">
        {list.map((x, i) => {
          const n = oursIn(x, isOurs);
          const on = x.id === g?.id;
          return (
            <button key={x.id} type="button" role="tab" aria-selected={on} onClick={() => setId(x.id)} className={cx("relative grid w-[6.6rem] shrink-0 snap-start gap-0.5 rounded-2xl border px-2 py-2 text-left", on ? "border-[#e0b15a]/60 bg-[#e0b15a]/[0.12]" : "border-transparent bg-white/[0.04]")}>
              <span className="text-[0.6rem] uppercase tracking-wider text-muted">Gara {i + 1}</span>
              <b className="font-display text-base leading-none tabular-nums">{x.day ? `${x.day.slice(8, 10)} ${new Date(`${x.day}T12:00:00`).toLocaleDateString("it-IT", { month: "short" })}` : "—"}</b>
              <span className="line-clamp-2 text-[0.68rem] leading-tight">{titleName(x.title) || `Gara ${x.id}`}</span>
              {n ? <span className="absolute right-1.5 top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#e0b15a] px-1 text-[0.6rem] font-bold text-[#2a1c05]" aria-label={`${n} podi nostri`}>{n}</span> : null}
            </button>
          );
        })}
      </div>
      {g ? <GaraPodi key={g.id} g={g} crestOf={crestOf} isOurs={isOurs} markTeam={markTeam} markArcher={markArcher} /> : null}
    </div>
  );
}

/** i podi di una gara: arcieri per categoria e compagnie */
function GaraPodi({ g, crestOf, isOurs, markTeam, markArcher }: { g: ArchiveGara; crestOf: (t: string) => Crest | null; isOurs: (team: string) => boolean; markTeam: (r: StandingRow) => "nostro" | null; markArcher: (r: StandingRow) => "nostro" | null }) {
  const arcieri = useMemo(() => g.arcieri.map((b) => toStanding(b, "gara-arcieri", g)), [g]);
  const ours = oursIn(g, isOurs);
  const [c, setC] = useState("");
  const sqOpts = g.squadre.map((b) => titleName(b.category) || "Tutte");
  const sq = g.squadre[Math.max(0, sqOpts.indexOf(c))];
  return (
    <div className="grid gap-3 rounded-2xl bg-white/[0.035] p-3">
      <div className="flex items-baseline justify-between gap-2">
        <b className="min-w-0 truncate text-sm">{titleName(g.title) || `Gara ${g.id}`}</b>
        <span className="shrink-0 text-xs text-muted">{fmtDay(g.day)}</span>
      </div>
      {ours ? <p className="text-xs text-[#f1cf8a]">{ours} {ours === 1 ? "podio nostro" : "podi nostri"} in questa gara</p> : null}
      {arcieri.length ? <ArchersBoard items={arcieri} crestOf={crestOf} mark={markArcher} /> : <p className="text-sm text-muted">Classifica arcieri non salvata.</p>}
      {g.squadre.length ? (
        <div className="grid gap-1.5">
          <p className="text-sm font-semibold">Compagnie</p>
          <Chips value={sqOpts[Math.max(0, sqOpts.indexOf(c))] ?? ""} options={sqOpts} onChange={setC} />
          {sq ? <RankList rows={sq.rows.slice(0, 3)} crestOf={crestOf} team limit={3} mark={markTeam} /> : null}
        </div>
      ) : null}
    </div>
  );
}

// ——— la nostra compagnia negli anni ———

const tot = (s: TrendSeason) => s.podi + s.podiSquadra;

/** «Invernale» / «Estivo» dal nome della stagione, e l'anno (o i due anni) */
function seasonLabel(s: TrendSeason) {
  const n = (s.seasonName || "").toLowerCase();
  const kind = /invern/.test(n) ? "Invernale" : /estiv/.test(n) ? "Estivo" : /indoor/.test(n) ? "Indoor" : "";
  return { kind, year: s.year };
}

/** le stagioni della compagnia nel campionato FITAST (dalla più recente, le altre a richiesta) */
function useCompanySeasons(teams: string[]) {
  return useLoad(`albo-trend-${teams.join("|")}`, () => fitastArchiveTrend({ data: { teams } }));
}

/**
 * La compagnia stagione per stagione, in una tabella pulita: gare con i nostri, arcieri in gara, podi e
 * vittorie; il posto tra le compagnie dove la classifica generale c'è (le generali del portale delle stagioni
 * passate spesso sono copie di un altro anno e non contano). I podi per stagione in grafico sono in «Podi».
 */
function CompanyYears({ teams, name }: { teams: string[]; name: string }) {
  const { data, error, loading } = useCompanySeasons(teams);
  const [all, setAll] = useState(false);
  if (error) return null;
  if (loading && !data) return <div className="h-40 animate-pulse rounded-2xl bg-white/[0.04]" aria-label="Carico le stagioni" />;
  const seasons = [...(data?.seasons ?? [])].reverse();
  if (!seasons.length) return null;
  const shown = all ? seasons : seasons.slice(0, 6);
  return (
    <div className="grid gap-1.5 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
      <div className="flex items-baseline justify-between gap-2">
        <b className="text-sm">{name || "La compagnia"} negli anni</b>
        <span className="text-[0.68rem] text-muted">campionato FITAST</span>
      </div>
      <table className="w-full border-collapse text-left text-xs tabular-nums">
        <thead>
          <tr className="text-[0.62rem] text-muted">
            <th scope="col" className="py-1 pr-2 font-normal">Stagione</th>
            <th scope="col" className="px-1 py-1 text-right font-normal">Gare</th>
            <th scope="col" className="px-1 py-1 text-right font-normal">Arcieri</th>
            <th scope="col" className="px-1 py-1 text-right font-normal">Podi</th>
            <th scope="col" className="py-1 pl-1 text-right font-normal">Vinte</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((s) => {
            const l = seasonLabel(s);
            return (
              <tr key={s.season} className="border-t border-white/[0.07]">
                <td className="py-1.5 pr-2">
                  <span className="block leading-tight">
                    {l.kind ? `${l.kind} ` : ""}
                    <b className="font-semibold">{l.year}</b>
                    {s.current ? <span className="text-muted"> · in corso</span> : null}
                  </span>
                  {s.place ? <span className="block text-[0.62rem] leading-tight text-[#f1cf8a]">{s.place}ª compagnia{s.of ? ` su ${s.of}` : ""}{s.points != null ? ` · ${num(s.points)} pt` : ""}</span> : null}
                </td>
                <td className="px-1 py-1.5 text-right">{s.gare || "—"}</td>
                <td className="px-1 py-1.5 text-right">{s.arcieri || "—"}</td>
                <td className="px-1 py-1.5 text-right font-semibold">{tot(s) || "—"}</td>
                <td className="py-1.5 pl-1 text-right text-[#f1cf8a]">{s.vittorie || "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {seasons.length > 6 ? (
        <button type="button" className="justify-self-start text-xs text-muted underline underline-offset-2" onClick={() => setAll((v) => !v)}>
          {all ? "Solo le ultime stagioni" : `Tutte le ${seasons.length} stagioni`}
        </button>
      ) : null}
    </div>
  );
}

/**
 * I podi della compagnia nel campionato FITAST, stagione per stagione: barre sottili in ordine di tempo, in
 * oro le vittorie e sopra gli altri podi (arcieri e squadra). Si tocca una stagione per i suoi numeri.
 */
export function SeasonPodiCard({ teams, name }: { teams: string[]; name: string }) {
  const { data, error, loading } = useCompanySeasons(teams);
  const seasons = data?.seasons ?? [];
  const [pick, setPick] = useState<string | null>(null);
  if (error || (!loading && seasons.length < 2)) return null;
  if (loading && !data) return <div className="h-48 animate-pulse rounded-3xl bg-white/[0.04]" aria-label="Carico i podi per stagione" />;
  const sel = seasons.find((s) => s.season === pick) ?? seasons[seasons.length - 1];
  const W = 340;
  const H = 150;
  const pad = { l: 8, r: 8, t: 18, b: 30 };
  const step = (W - pad.l - pad.r) / seasons.length;
  const xAt = (i: number) => pad.l + step * (i + 0.5);
  const base = H - pad.b;
  const maxP = Math.max(1, ...seasons.map(tot));
  const hOf = (v: number) => (v / maxP) * (base - pad.t);
  const bw = Math.max(6, Math.min(14, step * 0.46));
  const total = seasons.reduce((t, s) => t + tot(s), 0);
  const wins = seasons.reduce((t, s) => t + s.vittorie, 0);
  const l = seasonLabel(sel);
  return (
    <Card className="grid gap-3">
      <div className="flex items-start gap-3">
        <FitastLogo size={52} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-2xl leading-tight">Podi nel campionato</h2>
          <p className="text-xs text-muted">{name || "La compagnia"}: {num(total)} podi in gara in {seasons.length} stagioni, {num(wins)} vinti.</p>
        </div>
      </div>
      <figure className="grid gap-1.5">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Podi in gara della compagnia, stagione per stagione">
          <line x1={pad.l} x2={W - pad.r} y1={base + 0.5} y2={base + 0.5} stroke="currentColor" strokeOpacity="0.18" strokeWidth="0.75" />
          {seasons.map((s, i) => {
            const v = tot(s);
            const h = hOf(v);
            const hw = hOf(s.vittorie);
            const on = s.season === sel.season;
            const x = xAt(i) - bw / 2;
            const sl = seasonLabel(s);
            return (
              <g key={s.season} opacity={on ? 1 : 0.78}>
                {v > 0 ? <rect x={x} y={base - h} width={bw} height={Math.max(0, h - hw)} rx="2" fill="#a99be0" fillOpacity={on ? 0.95 : 0.6} /> : null}
                {hw > 0 ? <rect x={x} y={base - hw} width={bw} height={hw} rx="2" fill="#e0b15a" /> : null}
                <text x={xAt(i)} y={base - h - 4} textAnchor="middle" fontSize="8.5" fontWeight={on ? 700 : 500} fill="currentColor" fillOpacity={v ? 0.95 : 0.4}>{v}</text>
                <text x={xAt(i)} y={base + 11} textAnchor="middle" fontSize="7.5" fill="currentColor" fillOpacity={on ? 1 : 0.6} fontWeight={on ? 700 : 400}>{sl.year}</text>
                <text x={xAt(i)} y={base + 20} textAnchor="middle" fontSize="6.5" fill="currentColor" fillOpacity={on ? 0.85 : 0.45}>{sl.kind ? sl.kind.slice(0, 3).toLowerCase() : ""}</text>
                {on ? <line x1={xAt(i) - bw / 2} x2={xAt(i) + bw / 2} y1={base + 24} y2={base + 24} stroke="#e0b15a" strokeWidth="1.2" strokeLinecap="round" /> : null}
                <rect x={xAt(i) - step / 2} y={0} width={step} height={H} fill="transparent" className="cursor-pointer" onClick={() => setPick(s.season)} role="button" aria-label={`Stagione ${sl.kind} ${sl.year}: ${v} podi`} />
              </g>
            );
          })}
        </svg>
        <figcaption className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.68rem] text-muted">
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px] bg-[#e0b15a]" />vittorie</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px] bg-[#a99be0]" />altri podi (arcieri e squadra)</span>
          <span>inv. = invernale · est. = estivo</span>
        </figcaption>
      </figure>
      <div className="grid gap-1.5 rounded-2xl bg-white/[0.04] p-3" aria-live="polite">
        <b className="text-sm">{l.kind ? `${l.kind} ` : ""}{l.year}{sel.current ? " · in corso" : ""}</b>
        <div className="grid grid-cols-4 gap-1 text-center">
          {[
            [tot(sel), "podi"],
            [sel.vittorie, "vinti"],
            [sel.podiSquadra, "di squadra"],
            [sel.gare, "gare"],
          ].map(([v, k]) => (
            <span key={k as string}>
              <b className="block font-display text-xl leading-none tabular-nums">{v || "—"}</b>
              <span className="block text-[0.62rem] text-muted">{k}</span>
            </span>
          ))}
        </div>
      </div>
    </Card>
  );
}
