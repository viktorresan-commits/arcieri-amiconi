/**
 * Legge dal portale FITAST le classifiche del campionato in corso e le salva per tutti:
 * generale compagnie (GENERALE SQUADRE) e generale arcieri per categoria, poi per ogni gara del
 * campionato i primi arcieri di ogni categoria e la classifica squadre. Gira nel browser di chi apre
 * la scheda Compagnie FITAST (le pagine passano dal server dell'app), un passo alla volta.
 */
import { pointsChanged } from "./points-refresh";
import { FITAST_HOME, fitastRead } from "./fitast.api";
import type { FitastPage } from "./fitast-parse";
import { classificaUrl, cleanTitle, titleScore, findGare, garaDateOf, garaIdOf, garaTitleOf, rowFields, seasonRange, seasonSelect, type Gara } from "./fitast-gare";
import { currentTexts, FILTER_BUTTON, filterCombos, pressReq, type Req } from "./fitast-nav";
import { namesOnly, piazzoleRows, pzName as cleanPz, smartPiazzoleRows, rankingRows, SQUADRE_PAGES, type RankRow } from "./fitast-league";
import { fitastStandings, saveFitastStandings, type StandingKind } from "./fitast-league.api";
import { listCompetitions } from "./club.api";
import { pzStop } from "./fitast-pz-stop";
import { idsByDay, sameGara } from "./fitast-scan-plan";
import { definitive, readWhole, WHOLE_SINCE } from "./fitast-whole";

export type SyncProgress = {
  step: string;
  pages: number;
  saved: number;
  diag?: string[];
  done?: boolean;
  error?: string;
  /** a fine giro: cosa si è letto delle piazzole */
  note?: string;
  /**
   * a fine giro, se era chiesta una sola gara (onlyGara): la sua classifica arcieri è stata salvata adesso per
   * intero ("saved"), c'era già ("had"), è stata letta solo in parte e non salvata ("partial"), o non si è letta ("")
   */
  gara?: "saved" | "had" | "partial" | "";
};
type Item = { kind: StandingKind; season: string; seasonName: string; garaId: string; garaTitle: string; day: string; category: string; rows: RankRow[] };

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const short = (t: string) => t.split(" - ").pop()?.trim() ?? t;
const MAX_PAGES = 360;
/** la pagina del portale con l'elenco delle piazzole di una gara (P1 = numero della gara) */
const PZ_PAGE = "pagView-Piazzole.awp";
/** pagine al massimo per le piazzole di una gara (una per piazzola, il portale ne mostra una alla volta) */
const PZ_MAX = 50;

/** il numero della gara di una pagina delle piazzole: dall'indirizzo (P1=…) o dal titolo («… 3D2472», «Gara_da_configurare2489») */
function pzGaraOf(p: FitastPage): string {
  const u = /[?&]P1=(\d{3,6})\b/i.exec(p.url)?.[1];
  if (u) return u;
  const id = garaIdOf(p);
  if (id) return id;
  for (const l of p.lines.slice(0, 14)) {
    const t = l.trim();
    if (!/gara/i.test(t) || /\d{1,2}\/\d{1,2}\/\d{2,4}/.test(t)) continue;
    const m = /(\d{3,6})\s*$/.exec(t);
    if (m && !(Number(m[1]) >= 1990 && Number(m[1]) <= 2100)) return m[1];
  }
  return "";
}

const isNum = (t: string) => /^\s*(?:piazzola|pz\.?|n\.?|nr\.?|turno)?\s*\d{1,3}\s*$/i.test(t);
const isAll = (t: string) => /^\s*$|^\s*[-–*]+\s*$|tutt|qualsias|^all$|seleziona|scegli/i.test(t);

function learnedIds(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem("aa-fitast-gare") ?? "{}") as unknown;
    return v && typeof v === "object" ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** tentativi andati a vuoto (piazzole o squadre che il portale non dà): per gara, quando; si riprova dopo qualche giorno */
function missLog(key: string) {
  let map: Record<string, string> = {};
  try {
    map = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, string>;
  } catch {
    map = {};
  }
  return {
    recent: (id: string, days: number) => Boolean(map[id]) && Date.now() - Date.parse(map[id]) < days * 86_400_000,
    mark: (id: string) => {
      map[id] = new Date().toISOString();
      try {
        localStorage.setItem(key, JSON.stringify(map));
      } catch {
        /* niente */
      }
    },
    clear: (id: string) => {
      delete map[id];
      try {
        localStorage.setItem(key, JSON.stringify(map));
      } catch {
        /* niente */
      }
    },
  };
}

/** una classifica di gara letta più di due giorni dopo la gara: i risultati sono quelli definitivi */
const settled = (at: string, day: string) => Boolean(at && day) && Date.parse(at) - Date.parse(day) > 2 * 86_400_000;
/** una sola gara chiesta da chi la sta guardando: la classifica appena letta non si rilegge per mezz'ora */
const JUST_READ_MS = 30 * 60_000;
/**
 * tutte le categorie di una classifica (Categoria × Tipologia): quante se ne leggono al massimo. Con la pagina
 * mostrata fanno al più 61 tabelle, sotto le 80 che il server accetta in un solo salvataggio.
 */
const ALL_COMBOS = 60;

/**
 * `full`: rilegge tutto da capo. Altrimenti si legge solo quello che manca o che può essere cambiato: le gare
 * nuove, quelle lette prima che i risultati fossero definitivi, le piazzole delle prossime gare (una volta al
 * giorno) e le generali solo se è arrivata una gara nuova.
 */
export async function syncStandings(opts: {
  onProgress: (p: SyncProgress) => void;
  stop: () => boolean;
  full?: boolean;
  /** solo le piazzole delle prossime gare, rilette adesso (per chi cerca il suo nome prima della gara) */
  nextOnly?: boolean;
  /**
   * solo la classifica di questa gara già fatta (numero FITAST), tutte le categorie e le squadre, salvata per
   * tutti: per chi apre la gara e cerca i risultati. Non dipende dall'elenco delle gare né dalla memoria del telefono.
   */
  onlyGara?: string;
}) {
  const only = opts.onlyGara && /^\d{3,6}$/.test(opts.onlyGara) ? opts.onlyGara : "";
  let cookie = "";
  let pages = 0;
  let saved = 0;
  let diag: string[] | undefined;
  let step = "Apro il portale";
  const report = (extra: Partial<SyncProgress> = {}) => {
    // dati nuovi dal portale: punti dell'avatar e livelli si ricalcolano
    if (extra.done && saved > 0) pointsChanged();
    opts.onProgress({ step, pages, saved, diag, ...extra });
  };
  const read = async (r: Req | null): Promise<FitastPage | null> => {
    if (!r || opts.stop() || pages >= MAX_PAGES) return null;
    pages++;
    report();
    try {
      const p = await fitastRead({ data: { url: r.url, post: r.post, referer: r.referer, cookie } });
      if (p.cookie) cookie = p.cookie;
      return p;
    } catch {
      return null;
    }
  };
  let pending: Item[] = [];
  let saveError = "";
  let overCap = 0;
  const flush = async () => {
    if (!pending.length) return;
    const batch = pending;
    pending = [];
    try {
      const r = await saveFitastStandings({ data: { items: batch } });
      saved += r.saved;
    } catch (e) {
      /* si riprova al prossimo aggiornamento */
      saveError = e instanceof Error ? e.message.slice(0, 80) : "errore";
    }
    report();
  };
  const today = isoDay(new Date());

  const home = await read({ url: FITAST_HOME });
  if (!home) {
    report({ done: true, error: "Portale FITAST non raggiungibile." });
    return;
  }
  // il campionato di oggi (es. 26_I · Camp. invernale 2026/2027)
  const ss = seasonSelect(home);
  const now = ss ? ss.options.map((o) => ({ o, range: seasonRange(o.text) ?? seasonRange(o.value) })).find((x) => x.range && x.range.from <= today && x.range.to >= today)?.o ?? ss.options.find((o) => o.selected) ?? ss.options[0] : null;
  const season = (now?.value || "corrente").replace(/[^\w-]/g, "").slice(0, 20) || "corrente";
  const seasonName = now ? short(now.text) : "Campionato in corso";
  const choose: Record<string, string> = ss && now ? { [ss.name]: now.value } : {};
  let base: FitastPage = home;
  if (ss && now && ss.press && (ss.options.find((o) => o.selected) ?? ss.options[0]).value !== now.value) base = (await read(pressReq(home, ss.press, choose, now.text))) ?? home;

  const collect = (p: FitastPage | null, kind: StandingKind, texts: string[], limit: number, gara: { id: string; title: string; day: string } = { id: "", title: "", day: "" }) => {
    if (!p) return 0;
    const rows = rankingRows(p, kind.endsWith("squadre") ? "squadre" : "arcieri", limit);
    if (!rows.length) {
      diag ??= p.diag;
      return 0;
    }
    pending.push({ kind, season, seasonName, garaId: gara.id, garaTitle: gara.title, day: gara.day, category: texts.join(" · "), rows });
    return rows.length;
  };
  /**
   * una classifica con i suoi filtri: la scelta mostrata e poi ogni combinazione (al massimo max). Gli arcieri di
   * una gara si salvano solo se il giro arriva in fondo (se no chi sta nelle categorie non lette sparisce dai
   * risultati, e la gara passerebbe per già letta): dice se è stata salvata.
   */
  const allCombos = async (p0: FitastPage | null, r0: Req | null, kind: StandingKind, limit: number, max: number, gara?: { id: string; title: string; day: string }): Promise<boolean> => {
    if (!p0 || !r0) return false;
    const from = pending.length;
    collect(p0, kind, currentTexts(p0), limit, gara);
    const every = filterCombos(p0, r0);
    // più categorie di quante se ne leggono: si dice a fine giro (quelle oltre il limite restano fuori)
    if (max === ALL_COMBOS && every.length > max) overCap = Math.max(overCap, every.length - max);
    const combos = every.slice(0, max);
    if (kind === "gara-arcieri") {
      const got = await readWhole(combos, (c) => read(c.req), () => opts.stop() || pages >= MAX_PAGES);
      if (!got.whole) {
        pending.length = from;
        return false;
      }
      for (const x of got.pages) collect(x.page, kind, x.combo.texts, limit, gara);
    } else {
      for (const c of combos) {
        if (opts.stop()) break;
        collect(await read(c.req), kind, c.texts, limit, gara);
      }
    }
    await flush();
    return true;
  };

  /**
   * l'elenco delle piazzole di una gara (con chi si tira): una riga per arciere, la piazzola nel posto.
   * Dalla pagina delle piazzole per numero, se il portale la nomina; altrimenti scegliendo la gara
   * nell'elenco e premendo PIAZZOLE, come si fa a mano.
   */
  const pzBtn = (base.form?.buttons ?? []).find((b) => /piazzol/i.test(b.label)) ?? null;
  let pzName = "";
  try {
    pzName = localStorage.getItem("aa-fitast-piazzole") ?? "";
  } catch {
    pzName = "";
  }
  const pzStats = { tried: 0, read: 0, people: 0, seen: [] as string[], gare: [] as string[], unsaved: 0 };
  /**
   * Come si sceglie una riga dell'elenco delle gare (il campo nascosto della tabella WEBDEV e se le righe si
   * contano da 1 o da 0): si scopre una volta premendo CLASSIFICA su una gara nota, come fa la ricerca del nome,
   * e si ricorda. Serve per premere PIAZZOLE sulla gara giusta, come si fa a mano.
   */
  const selOf = (p: FitastPage, f: string): Record<string, string> => ((p.wdAliases ?? []).includes(f) ? { [`${f}_SEL`]: p.form?.fields[f] ?? "" } : {});
  const rowIdx = (g: Gara) => g.alts.find((a): a is { kind: "row"; index: number } => a.kind === "row")?.index ?? 0;
  let rowSel: { field: string; shift: number } | null | undefined;
  try {
    const saved = JSON.parse(localStorage.getItem("aa-fitast-rowsel") ?? "null") as { field?: string; shift?: number } | null;
    if (saved?.field) rowSel = { field: saved.field, shift: Number(saved.shift) || 0 };
  } catch {
    rowSel = undefined;
  }
  const probeRow = async (): Promise<{ field: string; shift: number } | null> => {
    if (rowSel !== undefined) return rowSel;
    rowSel = null;
    const cl = (base.form?.buttons ?? []).find((b) => /classific/i.test(b.label) && !/squadr|general/i.test(b.label));
    const g2 = findGare(base).find((g) => g.id && rowIdx(g) > 1);
    if (!cl || !g2) return null;
    for (const f of rowFields(base)) {
      for (const shift of [0, -1]) {
        if (opts.stop()) return null;
        const t = await read(pressReq(base, cl, { ...choose, [f]: String(rowIdx(g2) + shift), ...selOf(base, f) }, "Riga dell'elenco"));
        if (t && garaIdOf(t) === g2.id) {
          rowSel = { field: f, shift };
          try {
            localStorage.setItem("aa-fitast-rowsel", JSON.stringify(rowSel));
          } catch {
            /* niente */
          }
          return rowSel;
        }
      }
    }
    return null;
  };
  /** le tendine della pagina delle piazzole: Piazzola (una alla volta), Turno, e il pulsante CERCA */
  const pzControls = (p: FitastPage) => {
    const form = p.form;
    if (!form) return null;
    const sels = form.selects;
    const numeric = (x: (typeof sels)[number]) => x.options.filter((o) => isNum(o.text)).length;
    const turn = sels.find((x) => /turn/i.test(x.label)) ?? null;
    const pz =
      sels.find((x) => /piazz|paglion|bersagl/i.test(x.label)) ??
      sels.filter((x) => x !== turn && !/categ|tipolog|classe|divisi|arco|sesso/i.test(x.label) && numeric(x) >= 3 && numeric(x) >= x.options.length * 0.6).sort((a, b) => numeric(b) - numeric(a))[0] ??
      null;
    const input = pz ? null : (form.inputs ?? []).find((x) => /piazz/i.test(x.label)) ?? null;
    const btn = form.buttons.find((b) => FILTER_BUTTON.test(b.label.trim())) ?? null;
    const now: Record<string, string> = Object.fromEntries(sels.map((x) => [x.name, (x.options.find((o) => o.selected) ?? x.options[0])?.value ?? ""]));
    return { pz, turn, input, btn, now, sels };
  };
  // una piazzola alla volta solo per le gare più vicine: le tre appena fatte e le prossime tre
  const pzDeep = { past: 0, next: 0 };
  /**
   * Tutte le piazzole di una gara dalla sua pagina: quelle già mostrate, poi «tutte» se il portale lo permette,
   * altrimenti una piazzola alla volta con CERCA (come si fa a mano), e per ogni turno.
   */
  const pzHarvest = async (id: string, p0: FitastPage, day: string): Promise<RankRow[]> => {
    const got = new Map<string, RankRow>();
    const add = (rows: RankRow[]) => {
      for (const r of rows) got.set(`${r.place}|${r.name}`, r);
    };
    const places = () => new Set([...got.values()].map((r) => r.place)).size;
    add(piazzoleRows(p0));
    const c = pzControls(p0);
    if (!c || !c.btn || (!c.pz && !c.input)) {
      if (!got.size && pzStats.seen.length < 3) {
        const sels = (p0.form?.selects ?? []).map((x) => `${x.label || x.name} (${x.options.length})`).join(", ");
        pzStats.seen.push(`${PZ_PAGE}?P1=${id} → tendine: ${sels || "nessuna"} · CERCA ${c?.btn ? "sì" : "no"}`);
      }
      return [...got.values()];
    }
    // già tutte (più piazzole nella stessa pagina): basta
    if (places() >= 2) return [...got.values()];
    const btn = c.btn;
    // il numero della gara deve restare nell'invio: senza P1 il portale riapre la sua gara predefinita
    const withP1 = (u: string) => (/[?&]P1=/i.test(u) ? u : `${u}${u.includes("?") ? "&" : "?"}P1=${id}`);
    const targets = [...new Set([withP1(p0.url), withP1(p0.form?.action || p0.url)])];
    let how = -1;
    // la tabella dei nomi (WEBDEV), per chiederne le righe come fa il browser
    const tAlias = p0.wdAliases?.[0] || /DeclareChamp (\w+):WDTable/.exec((p0.diag ?? []).join(" "))?.[1] || "";
    const baseLines = new Set(p0.lines.map((l) => l.trim()));
    const tried: string[] = [];
    /** i nomi comparsi dopo CERCA (righe di testo che la pagina vuota non aveva), se nessuna tabella li dà */
    const newNames = (q: FitastPage, pzNum: number) => {
      const fresh = q.lines.map((l) => l.trim()).filter((l) => l && !baseLines.has(l));
      const out: RankRow[] = [];
      fresh.forEach((l, i) => {
        const nm = cleanPz(l);
        if (!/^[\p{L}'’.\- ]{5,60}$/u.test(nm) || nm.split(/\s+/).length < 2 || /arcier|compagn|societ|gruppo|club|piazzol|categor|tipolog|turno|cerca|indietro|elenco/i.test(nm)) return;
        const next = fresh[i + 1] ?? "";
        out.push({ place: pzNum, name: nm, team: /arcier|compagn|a\.?s\.?d|societ|club|sagittar|frecc|tiro/i.test(next) ? next : "", score: null, camp: null });
      });
      return out.length >= 2 ? out.slice(0, 40) : [];
    };
    const rowsOf = (q: FitastPage, pzNum: number | null) => {
      let rows = piazzoleRows(q);
      if (!rows.length) rows = smartPiazzoleRows(q, pzNum);
      // la pagina di una sola piazzola a volte non ripete il numero: si prende quello scelto
      if (!rows.length && pzNum != null) rows = namesOnly(q).map((r) => ({ ...r, place: pzNum }));
      if (!rows.length && pzNum != null) rows = newNames(q, pzNum);
      return rows;
    };
    const press = async (choose: Record<string, string>, label: string, pzNum: number | null = null) => {
      if (opts.stop()) return 0;
      // la prima volta si provano i modi di inviare (indirizzo con P1, azione del modulo con P1): poi si tiene quello buono
      const ways = how >= 0 ? [how] : [...targets.map((_, k) => k), ...(tAlias ? [targets.length] : [])];
      for (const k of ways) {
        let r = pressReq(p0, btn, { ...c.now, ...choose, P1: id }, label);
        if (!r) return 0;
        if (k < targets.length) r.url = targets[k];
        else {
          // come la tabella AJAX del browser: le righe chieste alla pagina con i filtri scelti (pagine AWP senza sessione)
          const fields: Record<string, string> = { ...(p0.form?.fields ?? {}), ...c.now, ...choose, P1: id, WD_ACTION_: "AJAXEXECUTE", LIGNESTABLE: tAlias, "0": "100" };
          delete fields.WD_BUTTON_CLICK_;
          r = { url: targets[0], post: { fields, charset: p0.charset }, referer: p0.url, label };
        }
        const q = await read(r);
        if (!q) continue;
        const shown = pzGaraOf(q);
        const rows = shown && shown !== id ? [] : rowsOf(q, pzNum);
        if (tried.length < 2 && how < 0) {
          const tabs = q.tables.slice(0, 3).map((t) => `${t.rows.length}r:${t.rows[0]?.map((x) => x.text.slice(0, 10)).join("/") ?? ""}|${t.rows[1]?.map((x) => x.text.slice(0, 12)).join("/") ?? ""}`).join(" ; ");
          const fresh = q.lines.map((l) => l.trim()).filter((l) => l && !baseLines.has(l)).slice(0, 5).map((l) => l.slice(0, 30)).join(" / ");
          tried.push(`${k < targets.length ? `CERCA ${k + 1} (${targets[k].split("/").pop()?.slice(0, 34)})` : `AJAX ${tAlias}`} → gara ${shown || "?"} · ${rows.length} nomi · tabelle ${tabs || "nessuna"} · testo nuovo: ${fresh || "nessuno"} · ${(q.diag ?? []).join(" · ").slice(0, 400)}`);
        }
        if (rows.length) {
          how = k;
          add(rows);
          return rows.length;
        }
      }
      return 0;
    };
    // turni: «tutti» se c'è, altrimenti ognuno (di solito 1 o 2)
    const tAll = c.turn?.options.find((o) => isAll(o.text));
    const tNums = c.turn ? c.turn.options.filter((o) => isNum(o.text)).slice(0, 3).map((o) => o.value) : [];
    const turns = tAll ? [tAll.value] : tNums.length ? tNums : [""];
    const turnSet = (v: string) => (c.turn && v !== "" ? { [c.turn.name]: v } : c.turn ? { [c.turn.name]: c.now[c.turn.name] ?? "" } : {});
    // prima «tutte le piazzole», se la tendina lo offre
    const all = c.pz?.options.find((o) => isAll(o.text));
    if (c.pz && all) {
      for (const t of turns) await press({ [c.pz.name]: all.value, ...turnSet(t) }, `${step} · tutte`);
      if (places() >= 2) return [...got.values()];
    }
    // poi una alla volta: solo per poche gare (le più vicine), le pagine lette hanno un limite
    const future = Boolean(day) && day > today;
    if (future ? pzDeep.next >= 3 : pzDeep.past >= 3) return [...got.values()];
    if (future) pzDeep.next++;
    else pzDeep.past++;
    let spent = 0;
    // «0» è la tendina vuota (nessuna piazzola scelta): non mostra nessuno
    const values = c.pz ? c.pz.options.filter((o) => isNum(o.text) && Number(o.text.trim()) > 0).map((o) => ({ v: o.value, t: o.text.trim() })) : Array.from({ length: 40 }, (_, k) => ({ v: String(k + 1), t: String(k + 1) }));
    for (const [ti, t] of turns.entries()) {
      let empty = 0;
      let found = 0;
      for (const o of values) {
        if (opts.stop() || spent >= PZ_MAX || pages >= MAX_PAGES) break;
        spent++;
        const field = c.pz ? c.pz.name : c.input!.name;
        const n = await press({ [field]: o.v, ...turnSet(t) }, `${step} · piazzola ${o.t}${turns.length > 1 ? ` · turno ${ti + 1}` : ""}`, Number(/\d+/.exec(o.t)?.[0] ?? NaN) || null);
        found += n;
        empty = n ? 0 : empty + 1;
        // quando smettere: tendine oltre le piazzole usate, secondo turno vuoto, numeri a mano, e l'elenco di una
        // gara da fare che non è ancora uscito (prime piazzole vuote): senza, decine di pagine lette a vuoto
        if (pzStop({ future, found, empty, turn: ti, manual: !c.pz, got: got.size })) break;
      }
      // elenco non ancora uscito: gli altri turni non si provano
      if (future && !got.size) break;
    }
    if (!got.size && pzStats.seen.length < 4) pzStats.seen.push(`${PZ_PAGE}?P1=${id} → ${spent} piazzole provate con CERCA, nessun nome · tendine ${c.sels.map((x) => `${x.label || x.name}=${x.name}(${x.options.length})`).join(", ")} · CERCA=${btn.code} · ${tried.join(" | ")} · pagina: ${(p0.diag ?? []).join(" · ").slice(0, 500)}`);
    return [...got.values()];
  };
  const piazzole = async (id: string, gara: { id: string; title: string; day: string }, referer: string, g?: Gara, page?: FitastPage | null) => {
    if (opts.stop()) return;
    step = `${gara.title || "Gara"} · piazzole`;
    pzStats.tried++;
    const reqs: Req[] = [];
    // la pagina delle piazzole della gara, per numero: quella del portale, poi quella che ha funzionato l'ultima
    // volta e quelle nominate dal portale (pagina iniziale, campionato, pagina della gara)
    const names = [...new Set([PZ_PAGE, pzName, ...(home.awp ?? []), ...(base.awp ?? []), ...(page?.awp ?? [])].filter((x) => x && /piazz/i.test(x)))];
    for (const name of names.slice(0, 4)) reqs.push({ url: new URL(`${name}?P1=${id}`, FITAST_HOME).toString(), referer, label: step });
    for (const ref of (page?.refs ?? []).filter((x) => /piazz/i.test(x)).slice(0, 2)) reqs.push({ url: ref, referer, label: step });
    for (const l of (page?.links ?? []).filter((x) => /piazz/i.test(`${x.text} ${x.href}`) && x.href).slice(0, 2)) reqs.push({ url: l.href, referer, label: step });
    // il pulsante PIAZZOLE della pagina della gara (si preme lì, la gara è già scelta)
    const garaBtn = (page?.form?.buttons ?? []).find((b) => /piazzol/i.test(b.label));
    if (page && garaBtn) {
      const r = pressReq(page, garaBtn, {}, step);
      if (r) reqs.push(r);
    }
    // la gara scelta come riga dell'elenco (come toccarla), poi PIAZZOLE: il modo che si usa a mano
    if (pzBtn && g && rowIdx(g)) {
      const sel = await probeRow();
      if (sel) {
        const r = pressReq(base, pzBtn, { ...choose, [sel.field]: String(rowIdx(g) + sel.shift), ...selOf(base, sel.field) }, step);
        if (r) reqs.push(r);
      }
      const row = g.alts.find((a) => a.kind === "row" && a.alias);
      if (row && row.kind === "row" && row.alias && row.alias !== sel?.field) {
        const r = pressReq(base, pzBtn, { ...choose, [row.alias]: String(row.index), ...selOf(base, row.alias) }, step);
        if (r) reqs.push(r);
      }
    }
    if (pzBtn && g) {
      const how = g.alts.find((a) => a.kind === "option" || a.kind === "input");
      if (how) {
        const field = how.kind === "option" ? how.select : how.kind === "input" ? how.input : "";
        const value = how.kind === "option" ? how.value : id;
        const r = field ? pressReq(base, pzBtn, { ...choose, [field]: value }, step) : null;
        if (r) reqs.push(r);
      }
    }
    const done = new Set<string>();
    const other = new Set<string>();
    for (const r of reqs) {
      if (opts.stop()) return;
      const k = `${r.url}|${JSON.stringify(r.post ?? "")}`;
      if (done.has(k)) continue;
      done.add(k);
      const p = await read(r);
      if (!p) continue;
      // la pagina di un'altra gara (es. premendo PIAZZOLE sull'elenco si apre la gara sbagliata): si scarta
      const shown = pzGaraOf(p);
      if (shown && shown !== id) {
        other.add(shown);
        continue;
      }
      const rows = /piazz/i.test(`${p.url} ${p.title}`) ? await pzHarvest(id, p, gara.day) : piazzoleRows(p);
      if (!rows.length) {
        // com'è fatta la pagina (solo titoli delle colonne e conteggi), per capire cosa manca
        const heads = p.tables.slice(0, 3).map((t) => `${t.rows.length}r:${t.rows[0]?.map((c) => c.text.slice(0, 14)).join("/") ?? ""}`).join(" ; ");
        const file = p.url.split("/").pop()?.slice(0, 40) ?? "";
        // una volta sola per pagina: titolo, prime righe di testo, pulsanti e struttura, per capire dove sono i nomi
        if (pzStats.seen.length < 3 && !pzStats.seen.some((x) => x.startsWith(`${file} `))) {
          const sample = p.lines.filter((l) => l.trim().length > 2).slice(0, 6).map((l) => l.slice(0, 34)).join(" / ");
          const btns = (p.form?.buttons ?? []).map((b) => b.label).filter(Boolean).slice(0, 6).join("/");
          pzStats.seen.push(`${file} ${r.post ? "(premuto) " : ""}→ ${heads || "nessuna tabella"} · titolo «${(p.title || "").slice(0, 30)}» · testo: ${sample || "vuoto"}${btns ? ` · pulsanti: ${btns}` : ""}${p.redirect ? ` · rimanda a ${p.redirect.split("/").pop()?.slice(0, 40)}` : ""} · ${(p.diag ?? []).slice(0, 2).join(" · ")}`);
        }
        continue;
      }
      const name = /\/([\w-]+\.awp)/i.exec(r.url)?.[1] ?? "";
      if (name && /piazz/i.test(name)) {
        try {
          localStorage.setItem("aa-fitast-piazzole", name);
        } catch {
          /* niente */
        }
      }
      pzStats.read++;
      pzStats.people += rows.length;
      pending.push({ kind: "gara-piazzole", season, seasonName, garaId: gara.id, garaTitle: gara.title, day: gara.day, category: "Piazzole", rows });
      const before = saved;
      await flush();
      if (saved === before) pzStats.unsaved++;
      pzStats.gare.push(`gara ${gara.id} del ${gara.day ? gara.day.split("-").reverse().slice(0, 2).join("/") : "?"} (${rows.length})`);
      return;
    }
    if (other.size && pzStats.seen.length < 3) pzStats.seen.push(`gara ${id}: il portale ha aperto ${[...other].join(", ")} (scartata)`);
  };

  // quello che è già salvato: per gara, quando sono state lette classifica arcieri, squadre e piazzole (la più vecchia)
  // (della classifica arcieri conta l'ULTIMA lettura: le tabelle di un giro intero si salvano insieme, e una
  // categoria rimasta da vecchie letture con un altro nome non deve far rileggere la gara per sempre)
  type Have = { arcieri: string; squadre: string; pz: string };
  const have = new Map<string, Have>();
  const genAt = { sq: "", ar: "" };
  if (!opts.full) {
    try {
      const st = await fitastStandings();
      for (const it of st.items) {
        if (it.kind === "generale-squadre" || it.kind === "generale-arcieri") {
          const k = it.kind === "generale-squadre" ? "sq" : "ar";
          if (it.total && (!genAt[k] || it.updatedAt < genAt[k])) genAt[k] = it.updatedAt;
          continue;
        }
        if (!it.garaId || !it.total) continue;
        const h = have.get(it.garaId) ?? { arcieri: "", squadre: "", pz: "" };
        const k = it.kind === "gara-arcieri" ? "arcieri" : it.kind === "gara-squadre" ? "squadre" : "pz";
        if (k === "arcieri" ? it.updatedAt > h[k] : !h[k] || it.updatedAt < h[k]) h[k] = it.updatedAt;
        have.set(it.garaId, h);
      }
    } catch {
      /* senza l'indice si rilegge tutto */
    }
  }
  let skipped = 0;
  const pzMiss = missLog("aa-fitast-pz-miss");
  const sqMiss = missLog("aa-fitast-sq-miss");

  // le gare del campionato già fatte (dalla più recente) e quelle delle prossime tre settimane
  const range = now ? seasonRange(now.text) ?? seasonRange(now.value) : null;
  const learned = learnedIds();
  const listed = findGare(base);
  const gare = (opts.nextOnly || only ? [] : listed)
    .filter((g) => g.date && g.date <= today && (!range || (g.date >= range.from && g.date <= range.to)))
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const soon = isoDay(new Date(Date.now() + 21 * 86_400_000));
  const nextGare = only ? [] : listed.filter((x) => x.date && x.date > today && x.date <= soon);
  const idOfRow = (g: Gara) => [g.id, g.key ?? ""].find((x) => /^\d{3,6}$/.test(x)) ?? "";

  // 1. le piazzole prima di tutto (le pagine lette hanno un limite e le classifiche intere ne usano tante):
  //    prima le gare che l'app mostra ancora senza elenco, poi le ultime fatte, poi le prossime
  const wanted = new Map<string, { day: string; title: string }>();
  // i numeri delle gare dal calendario dell'app, per giorno: l'elenco del portale spesso non li dice, e la
  // memoria del telefono (gare già viste nelle ricerche) si perde reinstallando l'app
  let calIds = new Map<string, string[]>();
  if (!only) {
    try {
      const from = isoDay(new Date(Date.now() - 45 * 86_400_000));
      const { competitions } = await listCompetitions();
      calIds = idsByDay(competitions);
      for (const c of competitions) {
        const id = c.fitast?.garaId ?? "";
        if (/^\d{3,6}$/.test(id) && (opts.nextOnly ? c.startsOn > today : !c.pzInfo?.read && c.startsOn >= from) && c.startsOn <= soon) wanted.set(id, { day: c.startsOn, title: c.name });
      }
    } catch {
      /* senza l'elenco delle gare dell'app si va per data */
    }
  }
  // ogni gara fatta: il suo numero confermato dalla sua classifica (serve anche dopo, per le classifiche intere)
  type Done = { g: Gara; id: string; p0: FitastPage | null; r0: Req | null; gara: { id: string; title: string; day: string }; squadreOnly?: boolean };
  const done: Done[] = [];
  for (const g of gare) {
    if (opts.stop() || pages >= MAX_PAGES) break;
    // il numero della gara: dall'elenco, dalla chiave della riga o dalle gare già viste nelle ricerche (stessa data)
    const candidates = [g.id, g.key ?? "", ...(calIds.get(g.date ?? "") ?? []), ...Object.entries(learned).filter(([, d]) => d === g.date).map(([id]) => id)].filter((x, i, a) => /^\d{3,6}$/.test(x) && a.indexOf(x) === i);
    // già letta con i risultati definitivi: non si riapre (le piazzole mancanti si cercano lo stesso, più sotto)
    const knownId = candidates.find((id) => definitive(have.get(id)?.arcieri ?? "", g.date ?? "", WHOLE_SINCE));
    if (knownId) {
      const h = have.get(knownId) as Have;
      skipped++;
      const trySq = !h.squadre && (opts.full || !sqMiss.recent(knownId, 7));
      const tryPz = !h.pz && (opts.full || !pzMiss.recent(knownId, 3));
      if (trySq || tryPz) done.push({ g, id: knownId, p0: null, r0: null, gara: { id: knownId, title: cleanTitle(g.title) || g.title, day: g.date ?? "" }, squadreOnly: trySq });
      continue;
    }
    let hit: Done | null = null;
    for (const id of candidates.slice(0, 4)) {
      if (done.some((d) => d.id === id) || opts.stop()) continue;
      step = `${g.title || "Gara"} · ${g.date?.split("-").reverse().join("/") ?? ""}`;
      const r0: Req = { url: classificaUrl(id, FITAST_HOME), referer: FITAST_HOME, label: step };
      const p0 = await read(r0);
      if (!p0 || garaIdOf(p0) !== id) continue;
      // un numero preso dal calendario dell'app (o dalle gare già viste) vale solo se la pagina è di quel giorno
      if (!sameGara({ fromList: id === g.id || id === (g.key ?? ""), pageDay: garaDateOf(p0), listDay: g.date })) continue;
      // più gare nello stesso giorno: deve essere quella dell'elenco
      const title = cleanTitle(garaTitleOf(p0) || g.title) || g.title;
      if (candidates.length > 1 && titleScore(g.title, title) < 1 && candidates.indexOf(id) < candidates.length - 1) continue;
      hit = { g, id, p0, r0, gara: { id, title, day: garaDateOf(p0) ?? g.date ?? "" } };
      break;
    }
    // classifica non confermata: le piazzole si cercano lo stesso col numero dell'elenco (come a mano: riga della gara, poi PIAZZOLE)
    const id = hit?.id ?? candidates[0] ?? "";
    if (!id || done.some((d) => d.id === id)) continue;
    done.push(hit ?? { g, id, p0: null, r0: null, gara: { id, title: cleanTitle(g.title) || g.title, day: g.date ?? "" } });
  }
  // una sola gara chiesta: la sua classifica per numero, se è già stata fatta, è di questo campionato e non è
  // già salvata con i risultati definitivi (o appena letta)
  let onlyNote = "";
  let onlyState: "saved" | "had" | "partial" | "" = "";
  if (only && !opts.stop()) {
    step = `Gara ${only} · classifica`;
    const r0: Req = { url: classificaUrl(only, FITAST_HOME), referer: FITAST_HOME, label: step };
    const p0 = await read(r0);
    if (!p0 || garaIdOf(p0) !== only) onlyNote = "La classifica di questa gara non si apre sul portale.";
    else {
      const day = garaDateOf(p0) ?? "";
      const title = cleanTitle(garaTitleOf(p0)) || `Gara ${only}`;
      const at = have.get(only)?.arcieri ?? "";
      if (!day || day > today) onlyNote = "La gara è ancora da fare: la classifica non c'è.";
      else if (range && (day < range.from || day > range.to)) onlyNote = "Gara di un altro campionato: la sua classifica sta nell'archivio.";
      else if (at && !opts.full && (definitive(at, day, WHOLE_SINCE) || (at >= WHOLE_SINCE && Date.now() - Date.parse(at) < JUST_READ_MS))) {
        onlyNote = "Classifica già salvata.";
        onlyState = "had";
      }
      else done.push({ g: { id: only, date: day, title, alts: [] }, id: only, p0, r0, gara: { id: only, title, day } });
    }
  }
  // piazzole già salvate: delle gare fatte non cambiano più; delle prossime si rileggono una volta al giorno
  const pzSeen = new Set<string>();
  for (const [id, h] of have) {
    if (!h.pz) continue;
    const next = nextGare.some((x) => idOfRow(x) === id) || (Boolean(opts.nextOnly) && wanted.has(id));
    // chi cerca il suo nome prima della gara le fa rileggere adesso (l'elenco esce a ridosso della gara)
    if (!next || (!opts.nextOnly && Date.now() - Date.parse(h.pz) < 86_400_000)) pzSeen.add(id);
  }
  const pzOf = async (id: string, gara: { id: string; title: string; day: string }, g?: Gara, p0?: FitastPage | null) => {
    if (!id || pzSeen.has(id) || opts.stop() || pages >= MAX_PAGES) return;
    pzSeen.add(id);
    // una gara fatta il cui elenco il portale non ha dato: si riprova solo dopo qualche giorno
    const past = Boolean(gara.day) && gara.day < today;
    if (past && !opts.full && pzMiss.recent(id, 3)) return;
    step = `${gara.title || "Gara"} · ${gara.day ? gara.day.split("-").reverse().join("/") : ""} · piazzole`;
    const before = pzStats.read;
    await piazzole(id, gara, p0?.url ?? FITAST_HOME, g, p0 ?? null);
    if (pzStats.read > before) pzMiss.clear(id);
    else if (past && !opts.stop()) pzMiss.mark(id);
  };
  for (const [id, w] of wanted) {
    const d = done.find((x) => x.id === id);
    const g = d?.g ?? listed.find((x) => idOfRow(x) === id);
    await pzOf(id, d?.gara ?? { id, title: cleanTitle(g?.title ?? "") || w.title, day: g?.date ?? w.day }, g, d?.p0);
  }
  // (una sola gara chiesta: le sue piazzole restano all'aggiornamento di ogni giorno)
  if (!only) for (const d of done) await pzOf(d.id, d.gara, d.g, d.p0);
  for (const g of nextGare) await pzOf(idOfRow(g), { id: idOfRow(g), title: cleanTitle(g.title) || g.title, day: g.date ?? "" }, g);

  // 2. classifiche generali del campionato: compagnie e arcieri
  const btns = base.form?.buttons ?? [];
  const genSq = btns.find((b) => /general/i.test(b.label) && /squadr|compagn|societ/i.test(b.label));
  const genAr = btns.find((b) => /general/i.test(b.label) && /arcier/i.test(b.label));
  // le generali cambiano solo dopo una gara: si rileggono se è arrivata una gara nuova o se sono più vecchie dei risultati dell'ultima
  const newGare = done.filter((d) => d.p0).length;
  // gare la cui classifica è stata salvata per intero in questo giro, e quelle lette solo in parte (non salvate)
  let savedGare = 0;
  let partialGare = 0;
  const lastDay = gare[0]?.date ?? "";
  const genOld = (at: string) => !at || (Boolean(lastDay) && !settled(at, lastDay));
  const needGen = opts.nextOnly || only ? { sq: false, ar: false } : { sq: opts.full || newGare > 0 || genOld(genAt.sq), ar: opts.full || newGare > 0 || genOld(genAt.ar) };
  if (genSq && needGen.sq && !opts.stop()) {
    step = `Classifica generale compagnie · ${seasonName}`;
    const r0 = pressReq(base, genSq, choose, step);
    await allCombos(await read(r0), r0, "generale-squadre", 40, 8);
  }
  if (genAr && needGen.ar && !opts.stop()) {
    step = `Classifica generale arcieri · ${seasonName}`;
    const r0 = pressReq(base, genAr, choose, step);
    // tutta la classifica (non solo i primi dieci): serve la media di tutti gli arcieri di ogni compagnia
    await allCombos(await read(r0), r0, "generale-arcieri", 600, ALL_COMBOS);
  }

  // 3. per ogni gara fatta: tutti gli arcieri e la classifica squadre
  let sqName = "";
  try {
    sqName = localStorage.getItem("aa-fitast-squadre") ?? "";
  } catch {
    sqName = "";
  }
  for (const { id, p0, r0, gara, squadreOnly } of done) {
    if (opts.stop() || pages >= MAX_PAGES) break;
    if ((!p0 || !r0) && !squadreOnly) continue;
    let sqOk = false;
    step = `${gara.title || "Gara"} · ${gara.day ? gara.day.split("-").reverse().join("/") : ""}`;
    // tutti gli arcieri della gara, in ogni categoria: servono iscritti, risultati e gare di ogni compagnia
    if (p0 && r0) {
      const before = saved;
      const whole = await allCombos(p0, r0, "gara-arcieri", 400, ALL_COMBOS, gara);
      if (!whole) partialGare++;
      else if (saved > before) savedGare++;
      if (only) {
        onlyState = !whole ? "partial" : saved > before ? "saved" : "";
        if (!whole) onlyNote = "Classifica letta solo in parte: non salvata, si rilegge alla prossima ricerca.";
      }
    }
    // classifica squadre della gara: l'indirizzo che ha funzionato l'ultima volta, poi i nomi simili
    for (const name of [...new Set([sqName, ...(home.awp ?? []).filter((x) => /squadr|compagn|societ/i.test(x) && !/general/i.test(x)), ...SQUADRE_PAGES].filter(Boolean))].slice(0, 5)) {
      if (opts.stop()) break;
      const r1: Req = { url: new URL(`${name}?P1=${id}`, FITAST_HOME).toString(), referer: p0?.url ?? classificaUrl(id, FITAST_HOME), label: `${step} · squadre` };
      const p1 = await read(r1);
      if (!p1 || (garaIdOf(p1) && garaIdOf(p1) !== id)) continue;
      if (!rankingRows(p1, "squadre", 1).length && !garaIdOf(p1)) continue;
      sqName = name;
      try {
        localStorage.setItem("aa-fitast-squadre", name);
      } catch {
        /* niente */
      }
      await allCombos(p1, r1, "gara-squadre", 200, 4, gara);
      sqOk = true;
      break;
    }
    // classifica squadre che il portale non dà per questa gara: si riprova fra una settimana
    if (sqOk) sqMiss.clear(id);
    else if (!opts.stop()) sqMiss.mark(id);
  }
  await flush();
  step = "Fatto";
  const note = pzStats.tried
    ? pzStats.read
      ? `Piazzole lette per ${pzStats.read} ${pzStats.read === 1 ? "gara" : "gare"} su ${pzStats.tried} (${pzStats.people} arcieri): ${pzStats.gare.join(", ")}.${pzStats.unsaved ? ` Non salvate (${saveError || "errore"}).` : ""}`
      : `Piazzole non trovate sul portale per ${pzStats.tried} ${pzStats.tried === 1 ? "gara" : "gare"}.${pzStats.seen.length ? ` Pagine viste: ${pzStats.seen.join(" | ")}` : ""}`
    : "";
  // cosa c'era di nuovo: le gare già complete non si sono riaperte
  const fresh = [
    savedGare ? `${savedGare} ${savedGare === 1 ? "gara nuova o aggiornata" : "gare nuove o aggiornate"}` : "nessuna gara nuova",
    partialGare ? `${partialGare} ${partialGare === 1 ? "gara letta solo in parte (non salvata, si rilegge)" : "gare lette solo in parte (non salvate, si rileggono)"}` : "",
    overCap ? `${overCap} categorie oltre le prime ${ALL_COMBOS} non lette` : "",
  ]
    .filter(Boolean)
    .join(", ");
  const summary = only ? onlyNote : opts.full || opts.nextOnly ? "" : `Solo le novità: ${fresh}${skipped ? `, ${skipped} ${skipped === 1 ? "gara già letta non riaperta" : "gare già lette non riaperte"}` : ""}${needGen.sq || needGen.ar ? ", generali rilette" : ", generali già aggiornate"}.`;
  // l'ultimo esito delle piazzole resta: la gara lo mostra quando «Con te in piazzola» è vuoto
  try {
    if (note) localStorage.setItem("aa-fitast-pz-note", JSON.stringify({ at: new Date().toISOString(), note, pzBtn: Boolean(pzBtn), rowSel: rowSel ?? null }));
  } catch {
    /* niente */
  }
  const all = [summary, note].filter(Boolean).join(" ");
  report({ done: true, ...(only ? { gara: onlyState } : {}), ...(all ? { note: all } : {}) });
}
