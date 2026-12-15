import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, ErrorNote, Field, Loading, Select, TextInput, cx } from "@/components/kit";
import { Glyph } from "@/components/icons";
import { FitastLogo } from "@/components/fitast-league";
import { saveEntry } from "@/lib/arcieri/club.api";
import { refreshActivity } from "@/lib/arcieri/xp";
import { DIVISIONS, divisionOf, type Division } from "@/lib/arcieri/labels";
import { FITAST_HOME, fitastRead } from "@/lib/arcieri/fitast.api";
import { type FitastCell, type FitastPage, type FitastTable } from "@/lib/arcieri/fitast-parse";
import { currentTexts, FILTER_SELECT, filterCombos, filterSelects, norm, orderCombos, pressReq, type Req } from "@/lib/arcieri/fitast-nav";
import { classificaUrl, findGare, titleScore, garaDateOf, garaIdOf, garaTitleOf, rowFields, seasonRange, seasonSelect, teamOfRow, teamRowsOf, teamTokens, type Gara } from "@/lib/arcieri/fitast-gare";
import { fitastTeam, saveCompanyResults } from "@/lib/arcieri/palmares.api";
import { openExternal } from "@/lib/arcieri/native";
import { fitastNextPiazzole, fitastPastHits } from "@/lib/arcieri/fitast-league.api";
import { syncStandings } from "@/lib/arcieri/fitast-sync";
import type { NextHit } from "@/lib/arcieri/fitast-next";
import type { PastHit } from "@/lib/arcieri/fitast-name-hits";
import { askAgain, nextEveryMs } from "@/lib/arcieri/fitast-fresh";
import { absenceSure, COLD_GARE, comboKey, comboPlan, knownDay, listStuck, nearestId, newestFirst, sameDayIds } from "@/lib/arcieri/fitast-scan-plan";
import { cleanCategory, titleName } from "@/lib/arcieri/fitast-league";

type Lane = { n: number; score: number; arrows: number[]; label: string; distanceM: number | null; note: string; aimAngle: string };
type Entry = { userId: string; score: number | null; rank: number | null; laneCount: number | null; spot: number | null; championshipPoints: number | null; targetKind: "" | "padiglione" | "sagoma"; sagomaMax: 11 | 10 | 8 | null; category: string; piazzole: Lane[] };
type Comp = { id: number; name: string; startsOn: string; notes?: string; entries: Entry[] };

const rowText = (r: FitastCell[]) => r.map((c) => c.text).join(" ");
const GROUP = /piazz|turn|grupp|paglion|bersagl|squadr|linea/i;
const sameSite = (href: string) => href.includes("89.46.73.21/FITAST_WEB/");

/** il nome cercato sta nella riga: tutte le parole, in qualsiasi ordine (COGNOME Nome o Nome Cognome) */
function hits(text: string, q: string) {
  const words = norm(q).split(" ").filter((w) => w.length > 1);
  if (!words.length) return false;
  const t = norm(text);
  if (words.every((w) => t.includes(w))) return true;
  // classifiche con il nome puntato ("TORRESAN V."): basta il cognome intero e l'iniziale del nome
  if (words.length < 2) return false;
  const toks = t.split(/[\s,;]+/);
  let full = 0;
  for (const w of words) {
    if (toks.includes(w)) full++;
    else if (!toks.some((x) => x === `${w[0]}.` || x === w[0])) return false;
  }
  return full >= 1;
}

function codeOf(c: Comp) {
  return (c.notes ?? "").match(/^fitast:(\d+)/)?.[1] ?? "";
}

/** una richiesta al portale: una pagina, oppure un comando premuto (modulo rimandato) */
type Page = FitastPage & { cookie: string };
type Match = { page: FitastPage; req: Req; table: FitastTable | null; index: number; line?: string };

const KEY_BUTTON = /piazz|classific|generale|campionat|iscritt|risultat|elenco|partecip|turn/i;
/** cosa si è letto di una pagina, per capire dove la ricerca si ferma: indirizzo, righe e filtri */
function seenOf(p: FitastPage) {
  const t = [...p.tables].sort((a, b) => b.rows.length - a.rows.length)[0];
  const sel = filterSelects(p).map((x) => x.label.replace(/[:\s]+$/, "") || x.name).join("/");
  return [fileOf(p.url), t ? `${t.rows.length - 1}${t.total ? ` su ${t.total}` : ""} righe` : "nessuna tabella", sel ? `filtri ${sel}` : "nessun filtro"].join(" · ");
}
const COMBO_KEY = "aa-fitast-filtri";
function loadCombos(): string[][] {
  try {
    const v = JSON.parse(localStorage.getItem(COMBO_KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string[] => Array.isArray(x) && x.every((t) => typeof t === "string")).slice(0, 4) : [];
  } catch {
    return [];
  }
}
function saveCombos(list: string[][]) {
  try {
    localStorage.setItem(COMBO_KEY, JSON.stringify(list.slice(0, 4)));
  } catch {
    /* memoria del browser non disponibile */
  }
}

/** gare già viste sul portale: numero → data (così le gare fuori periodo non si rileggono) */
const IDS_KEY = "aa-fitast-gare";
function loadIds(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(IDS_KEY) ?? "{}") as unknown;
    return v && typeof v === "object" ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}
function saveIds(map: Record<string, string>) {
  try {
    const keep = Object.entries(map).sort((a, b) => Number(b[0]) - Number(a[0])).slice(0, 1500);
    localStorage.setItem(IDS_KEY, JSON.stringify(Object.fromEntries(keep)));
  } catch {
    /* memoria del browser non disponibile */
  }
}
/** l'ultima gara nota del portale quando è stata scritta questa ricerca (15/11/2026): da qui si parte se l'elenco non dà i numeri */
const SEED_GARA = 2472;
/** le classifiche di squadra, accanto a pagView-Class-Arcieri-Gara.awp: nomi possibili, il primo che risponde resta ricordato */
const SQ_PAGES = ["pagView-Class-Squadre-Gara.awp", "pagView-Class-Compagnie-Gara.awp", "pagView-Class-Societa-Gara.awp", "pagView-Class-Squadra-Gara.awp"];
const SQ_KEY = "aa-fitast-squadre";
const fileOf = (url: string) => {
  try {
    const u = new URL(url);
    return `${u.pathname.split("/").pop() ?? ""}${u.search}`;
  } catch {
    return url;
  }
};

/**
 * gare lette senza trovare il nome (classifica completa, gara chiusa da una settimana, nome cercato in tutte le
 * categorie o in quelle in cui gareggia): non si rileggono. La v1 segnava anche le gare guardate solo nelle prime
 * quattro categorie, e chi gareggia in un'altra non veniva più trovato: si butta.
 */
const DONE_KEY = "aa-fitast-letti-v2";
function loadDone(): Record<string, string[]> {
  try {
    localStorage.removeItem("aa-fitast-letti-v1");
    const v = JSON.parse(localStorage.getItem(DONE_KEY) ?? "{}") as unknown;
    return v && typeof v === "object" ? (v as Record<string, string[]>) : {};
  } catch {
    return {};
  }
}
function saveDone(map: Record<string, string[]>) {
  try {
    const keep = Object.entries(map).slice(-6).map(([k, v]) => [k, v.slice(-1500)] as const);
    localStorage.setItem(DONE_KEY, JSON.stringify(Object.fromEntries(keep)));
  } catch {
    /* memoria del browser non disponibile */
  }
}
/** la tabella più grande della pagina ha tutte le righe dichiarate dal portale */
const complete = (p: FitastPage) => p.tables.some((t) => t.total != null && t.rows.length - 1 >= t.total);

const WINDOW_DAYS = 360;
const MAX_PAGES = 900;
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fmtDay = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");
const rowsOf = (p: FitastPage) => p.tables.reduce((n, t) => n + Math.max(0, t.rows.length - 1), 0);
/** una gara letta durante la ricerca: cosa si è aperto e cosa si è trovato */
type Step = { id: string; date: string | null; title: string; pages: number; rows: number; found: number; note: string; team: string; combos: number; seen?: string; diag?: string[]; /** il nome non c'è di sicuro: cercato in tutte le categorie, o in quelle in cui gareggia */ sure?: boolean };

/** quando la ricerca ha riletto dal portale le piazzole delle prossime gare l'ultima volta (non a ogni ricerca) */
let lastNextSync = 0;

const reqKey = (r: Req) => `${r.url}|${r.post ? JSON.stringify(r.post.fields) : ""}|${r.label ?? ""}`;

/** la tendina con più voci è di solito l'elenco delle gare */
function garaSelect(page: FitastPage) {
  return [...(page.form?.selects ?? [])].filter((x) => x.options.length >= 2).sort((a, b) => b.options.length - a.options.length)[0] ?? null;
}

/**
 * Portale FITAST dentro l'app: si sfoglia il calendario, si cerca il proprio nome nelle pagine delle
 * gare (iscritti, piazzole, classifiche), si vedono i compagni di piazzola e si porta il punteggio
 * nella propria gara del calendario. I pulsanti del portale (PIAZZOLE, CLASSIFICA…) si premono da qui.
 */
export function FitastPanel({ comps, myName, userId, startCode, onSaved, onClose, onEditLanes }: { comps: Comp[]; myName: string; userId: string; startCode?: string; onSaved: () => void; onClose?: () => void; /** dopo il salvataggio: aprire le piazzole della gara nel calendario */ onEditLanes?: (compId: number) => void }) {
  // aperto da una gara del calendario con il numero FITAST: si va dritti alla sua classifica
  const [req, setReq] = useState<Req>(() => (startCode && /^\d{3,6}$/.test(startCode) ? { url: classificaUrl(startCode, FITAST_HOME), referer: FITAST_HOME } : { url: FITAST_HOME }));
  const [back, setBack] = useState<Req[]>([]);
  const [page, setPage] = useState<Page | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState(myName);
  const [found, setFound] = useState<Match[] | null>(null);
  // il nome nelle piazzole delle prossime gare (null: non ancora cercato)
  const [next, setNext] = useState<NextGara[] | null>(null);
  // il nome nelle classifiche delle gare già fatte, salvate per tutti (null: non ancora cercato)
  const [past, setPast] = useState<PastHit[] | null>(null);
  // la classifica della gara aperta, letta per intero e salvata per tutti
  const [board, setBoard] = useState("");
  const [scan, setScan] = useState<{ gara: number; label: string; pages: number } | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [teamSaved, setTeamSaved] = useState(0);
  const [skipped, setSkipped] = useState(0);
  const [champ, setChamp] = useState("");
  // il campionato in cui cercare (le stagioni del portale); "tutte" = ultimi 360 giorni
  const [seasonOpts, setSeasonOpts] = useState<{ value: string; text: string }[]>([]);
  const [pick, setPick] = useState("");
  const [diagText, setDiagText] = useState<string[]>([]);
  const [, setExtra] = useState<{ text: string; req: Req; squadre: boolean }[]>([]);
  const stop = useRef(false);
  const cookie = useRef("");
  // gare in cui il portale ha già dato la riga (con il punteggio da portare nella gara): non si ripetono fra quelle salvate
  const foundIds = useMemo(() => new Set((found ?? []).map((m) => garaIdOf(m.page)).filter(Boolean)), [found]);
  // il campo che sceglie la riga dell'elenco gare, quando la ricerca l'ha scoperto
  const rowFieldRef = useRef<string | null>(null);

  const read = async (r: Req) => {
    const p = await fitastRead({ data: { url: r.url, post: r.post, referer: r.referer, cookie: cookie.current } });
    if (p.cookie) cookie.current = p.cookie;
    return p;
  };

  const [locating, setLocating] = useState("");
  /**
   * La gara toccata nell'elenco non ha il numero: la si cerca fra le classifiche per numero, partendo
   * dalla gara nota con la data più vicina, finché la data (e il nome) corrispondono.
   */
  async function locate(g: Gara) {
    if (!g.date) return;
    const learned = loadIds();
    // i numeri che il calendario dell'app sa già (non si perdono reinstallando): prima quelli di quel giorno
    const cal = new Map(comps.map((c) => [codeOf(c), c.startsOn.slice(0, 10)] as const).filter(([k]) => k));
    const near = nearestId(g.date, learned, cal, SEED_GARA);
    const order: number[] = sameDayIds(g.date, learned, cal).map(Number);
    for (let k = 0; order.length < 90; k++) {
      if (near + k > 0 && !order.includes(near + k)) order.push(near + k);
      if (k && near - k > 0 && !order.includes(near - k)) order.push(near - k);
    }
    setErr("");
    setLocating(`Cerco la classifica della gara del ${fmtDay(g.date)}…`);
    let fallback = "";
    try {
      for (let i = 0; i < order.length; i += 3) {
        const batch = order.slice(i, i + 3).filter((n) => !learned[String(n)] || learned[String(n)] === g.date);
        const found = await Promise.all(
          batch.map(async (n) => {
            const id = String(n);
            const p = await read({ url: classificaUrl(id, FITAST_HOME), referer: FITAST_HOME }).catch(() => null);
            if (!p || garaIdOf(p) !== id) return null;
            const d = garaDateOf(p);
            if (d) learned[id] = d;
            if (d !== g.date) return null;
            const sc = titleScore(g.title, garaTitleOf(p));
            if (sc === 0.5 && !fallback) fallback = id;
            return sc >= 1 ? id : null;
          }),
        );
        saveIds(learned);
        const id = found.find(Boolean);
        if (id) {
          setLocating("");
          go({ url: classificaUrl(id, FITAST_HOME), referer: FITAST_HOME, label: [fmtDay(g.date), id, g.title].filter(Boolean).join(" · ") });
          return;
        }
        setLocating(`Cerco la classifica della gara del ${fmtDay(g.date)}… ${Math.min(order.length, i + 3)} gare guardate`);
      }
      setLocating("");
      if (fallback) {
        go({ url: classificaUrl(fallback, FITAST_HOME), referer: FITAST_HOME, label: [fmtDay(g.date), fallback, g.title].filter(Boolean).join(" · ") });
        return;
      }
      setErr(`Non ho trovato la classifica della gara del ${fmtDay(g.date)}.`);
    } catch {
      setLocating("");
      setErr("Portale FITAST non raggiungibile.");
    }
  }

  // la pagina del portale aperta da chi usa l'app (non la prima, letta solo per i campionati)
  const [browse, setBrowse] = useState(false);
  const go = (next: Req, push = true) => {
    setBrowse(true);
    if (push && page) setBack((b) => [...b, req]);
    setReq(next);
  };
  const open = (url: string) => go({ url, referer: page?.url });

  useEffect(() => {
    let off = false;
    setBusy(true);
    setErr("");
    read(req)
      .then((p) => {
        if (off) return;
        setPage(p);
        // le stagioni del portale per la scelta del campionato, con quella di oggi già scelta
        const ssel = seasonSelect(p);
        if (ssel && !seasonOpts.length) {
          const today = isoDay(new Date());
          const opts = ssel.options.map((o) => ({ value: o.value, text: o.text.split(" - ").pop()?.trim() || o.text, range: seasonRange(o.text) ?? seasonRange(o.value) }));
          setSeasonOpts(opts.map(({ value, text }) => ({ value, text })));
          const now = opts.find((o) => o.range && o.range.from <= today && o.range.to >= today) ?? opts.find((o) => o.value === (ssel.options.find((x) => x.selected) ?? ssel.options[0]).value);
          if (now && !pick) setPick(now.value);
        }
        // riga di gara toccata: il portale la sceglie e risponde con la stessa pagina, si apre la classifica
        if (req.thenClassifica) {
          const b = p.form?.buttons.find((x) => /classific/i.test(x.label) && !/squadr/i.test(x.label));
          const r = b ? pressReq(p, b, {}, req.label ? `${req.label} · Classifica` : "Classifica") : null;
          if (r) go(r, false);
          return;
        }
        // aperto da una gara del calendario: si va dritti alla sua pagina, se il calendario la collega
        if (startCode && req.url === FITAST_HOME && !req.post) {
          const re = new RegExp(`(^|\\D)${startCode}(\\D|$)`);
          const l = p.links.find((x) => re.test(x.href));
          if (l) go({ url: l.href, referer: p.url });
          else {
            const sel = garaSelect(p);
            const opt = sel?.options.find((o) => re.test(o.value) || re.test(o.text));
            if (sel && opt) {
              if (sel.press) {
                const r = pressReq(p, sel.press, { [sel.name]: opt.value }, opt.text);
                if (r) go(r);
              }
            }
          }
        }
      })
      .catch((e: unknown) => !off && setErr(e instanceof Error ? e.message : "Portale FITAST non raggiungibile."))
      .finally(() => !off && setBusy(false));
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req]);

  /**
   * Cerca il nome gara per gara, dalla più recente all'indietro fino a 360 giorni fa: per ogni stagione
   * del portale (la più recente per prima) si riconoscono le gare con la data, si apre la classifica di
   * ciascuna e se ne provano i filtri (Categoria, Tipologia) finché il nome compare.
   */
  async function searchAll() {
    if (!q.trim()) return;
    // incollato un indirizzo del portale (es. la classifica di una gara): lo si apre qui sotto
    if (/^https?:\/\//i.test(q.trim())) {
      setErr("");
      go({ url: q.trim(), referer: FITAST_HOME });
      return;
    }
    stop.current = false;
    setFound([]);
    setErr("");
    setSteps([]);
    setTeamSaved(0);
    setSkipped(0);
    setChamp("");
    setDiagText([]);
    setExtra([]);
    setNext(null);
    setPast(null);
    setBoard("");
    // subito quello che è già salvato per tutti, senza aspettare il portale: il nome nelle classifiche delle gare
    // FATTE e nelle piazzole delle PROSSIME (lì la classifica non c'è ancora)
    setScan({ gara: 0, label: "Classifiche e piazzole già lette", pages: 0 });
    const [saved, up0] = await Promise.all([fitastPastHits({ data: { q } }).catch(() => null), fitastNextPiazzole({ data: { q } }).catch(() => null)]);
    let up = up0;
    setPast(saved?.hits ?? []);
    const upHit = Boolean(up?.gare.some((g) => g.hits.length));
    if (upHit) setNext(up?.gare ?? []);
    if (stop.current) {
      setNext(up?.gare ?? []);
      setScan(null);
      return;
    }
    // le categorie in cui il nome gareggia (dalle classifiche salvate): sul portale si guarda prima lì
    const savedCombos: string[][] = (saved?.combos ?? []).map((c) => c.split("·").map((x) => x.trim()).filter(Boolean)).filter((c) => c.length > 0);
    const todayIso = isoDay(new Date());
    const from = isoDay(new Date(Date.now() - WINDOW_DAYS * 86_400_000));
    const out: Match[] = [];
    const hitKeys = new Set<string>();
    const log: Step[] = [];
    let pages = 0;
    // pagine lette dagli aggiornamenti fatti durante la ricerca (piazzole delle prossime gare, classifica per tutti)
    let extra = 0;
    let garaN = 0;
    let label = "";
    const show = () => setScan({ gara: garaN, label, pages: pages + extra });
    show();
    /**
     * Le piazzole delle prossime gare rilette dal portale (escono a ridosso della gara) e salvate per tutti: solo
     * se il nome non è già fra quelle lette, ogni due minuti se si aspetta un elenco, ogni dieci se ci sono già
     * tutti. Dopo la gara aperta, non prima.
     */
    const refreshNext = async () => {
      // le gare delle prossime tre settimane che il calendario conosce, e quelle di cui l'elenco è già salvato
      const soon = isoDay(new Date(Date.now() + 21 * 86_400_000));
      const upcoming = comps.filter((c) => codeOf(c) && c.startsOn.slice(0, 10) > todayIso && c.startsOn.slice(0, 10) <= soon).map(codeOf);
      const listed = (up?.gare ?? []).filter((g) => g.total > 0).map((g) => g.garaId);
      if (!upHit && !stop.current && askAgain(lastNextSync, Date.now(), nextEveryMs(upcoming, listed))) {
        lastNextSync = Date.now();
        const got = { pages: 0 };
        await syncStandings({
          onProgress: (p) => {
            got.pages = p.pages;
            setScan({ gara: 0, label: `Prossime gare · ${p.step}`, pages: pages + extra + p.pages });
          },
          stop: () => stop.current,
          nextOnly: true,
        }).catch(() => undefined);
        extra += got.pages;
        up = await fitastNextPiazzole({ data: { q } }).catch(() => up);
        // le piazzole appena lette compaiono anche sulla scheda della gara
        onSaved();
        show();
      }
      setNext(up?.gare ?? []);
    };
    const get = async (r: Req | null) => {
      if (!r || stop.current || pages >= MAX_PAGES) return null;
      pages++;
      show();
      try {
        return await read(r);
      } catch {
        return null;
      }
    };
    // categoria dell'arciere (dalle sue gare nel calendario) e filtri dove il nome è comparso le altre volte
    const preferred = [...new Set(comps.flatMap((c) => c.entries.filter((e) => e.userId === userId).map((e) => e.category)).filter(Boolean))];
    const hints = loadCombos();
    const confirmed: string[][] = [];
    // la propria compagnia: nome sul portale (salvato da chi ha cercato prima) e parole che la distinguono
    const myTeam = await fitastTeam().catch(() => null);
    const teamNames = [myTeam?.fitastName ?? ""].filter(Boolean);
    const tokens = myTeam ? (teamTokens(myTeam.name).length ? teamTokens(myTeam.name) : teamTokens(myTeam.city)) : [];
    const calendar = new Map(comps.map((c) => [codeOf(c), c.startsOn.slice(0, 10)] as const).filter(([k]) => k));

    /** quante righe della pagina sono della propria compagnia */
    const teamCount = (p: FitastPage) =>
      p.tables.reduce(
        (sum, t) =>
          sum +
          t.rows.slice(1).filter((r) => {
            const x = norm(rowText(r));
            return teamNames.some((n) => n && x.includes(norm(n))) || (tokens.length > 0 && tokens.every((k) => x.includes(norm(k))));
          }).length,
        0,
      );
    const teamIn = (p: FitastPage) => teamCount(p) > 0;
    /** righe con il nome nella pagina: quante nuove */
    const take = (p: FitastPage, r: Req, texts: string[]) => {
      let n = 0;
      let inTables = false;
      for (const t of p.tables) {
        t.rows.forEach((row, i) => {
          const key = `${r.label ?? p.title}|${rowText(row)}`;
          if (i && hits(rowText(row), q)) {
            inTables = true;
            // dalla propria riga si impara come il portale scrive la compagnia (es. ARCIERI FABRIANO)
            const tn = teamOfRow(t.rows[0].map((c) => c.text), row.map((c) => c.text));
            if (tn && !teamNames.includes(tn)) teamNames.unshift(tn);
            if (!hitKeys.has(key)) {
              hitKeys.add(key);
              out.push({ page: p, req: r, table: t, index: i });
              n++;
            }
          }
        });
      }
      // pagine senza tabelle (zone ripetute WEBDEV): si cerca nelle righe di testo
      if (!inTables) {
        for (const line of p.lines) {
          const key = `${r.label ?? p.title}|${line}`;
          if (line.length < 400 && hits(line, q) && !hitKeys.has(key)) {
            hitKeys.add(key);
            out.push({ page: p, req: r, table: null, index: -1, line });
            n++;
          }
        }
      }
      if (n) {
        setFound([...out]);
        if (texts.length && !confirmed.some((c) => c.join("|") === texts.join("|"))) {
          confirmed.push(texts);
          saveCombos([texts, ...hints.filter((h) => h.join("|") !== texts.join("|"))]);
        }
      }
      return n;
    };

    const home = await get({ url: FITAST_HOME });
    if (!home) {
      setNext(up?.gare ?? []);
      throw new Error("Portale FITAST non raggiungibile.");
    }
    // classifiche a pulsante (anche squadre), da aprire a mano per la stagione scelta in tendina
    const ss = seasonSelect(home);
    const rankings: { text: string; req: Req; squadre: boolean }[] = [];
    for (const b of (home.form?.buttons ?? []).filter((x) => /classific|generale|campionat/i.test(x.label))) {
      const r = pressReq(home, b, {}, b.label);
      const st = ss ? (ss.options.find((o) => o.selected) ?? ss.options[0]).text : "";
      if (r) rankings.push({ text: [b.label, st].filter(Boolean).join(" · "), req: r, squadre: /squadr/i.test(b.label) });
    }
    setExtra(rankings);

    // stagioni dalla più recente; solo quelle che toccano gli ultimi 360 giorni
    type Season = { value: string | null; text: string; range: { from: string; to: string } | null };
    let seasons: Season[] = [{ value: null, text: "", range: null }];
    // campionato scelto: solo le sue gare, tutte quelle già fatte, ognuna letta per intero
    const oneSeason = Boolean(pick && pick !== "tutte" && ss?.options.some((o) => o.value === pick));
    if (ss && oneSeason) {
      const o = ss.options.find((x) => x.value === pick)!;
      seasons = [{ value: o.value, text: o.text, range: seasonRange(o.text) ?? seasonRange(o.value) }];
    } else if (ss) {
      const all: Season[] = ss.options.map((o) => ({ value: o.value, text: o.text, range: seasonRange(o.text) ?? seasonRange(o.value) }));
      const dated = all.filter((x) => x.range && x.range.to >= from && x.range.from <= todayIso).sort((a, b) => (b.range?.to ?? "").localeCompare(a.range?.to ?? ""));
      const sel = all.find((x) => x.value === (ss.options.find((o) => o.selected) ?? ss.options[0]).value);
      seasons = dated.length ? dated : sel ? [sel, ...all.filter((x) => x !== sel).slice(0, 1)] : all.slice(0, 2);
    }

    const seenIds = new Set<string>();
    const seenRows = new Set<string>();
    let savedN = 0;
    // gare di cui si è davvero aperta la classifica (pagina con il numero della gara o con i filtri)
    let classN = 0;
    const learned = loadIds();
    const learn = (id: string, date: string | null) => {
      if (id && date && learned[id] !== date) {
        learned[id] = date;
        saveIds(learned);
      }
    };
    /** il numero di una gara dell'elenco: gare già viste lo stesso giorno, poi i numeri vicini a quelle di date simili */
    const locateId = async (g: Gara): Promise<string> => {
      if (!g.date) return "";
      // stesso giorno e nome che somiglia (una parola che la distingue); se il nome è generico, la prima dello stesso giorno
      let fallback = "";
      const score = (p: FitastPage | null, id: string) => {
        if (!p || garaIdOf(p) !== id) return 0;
        const d = garaDateOf(p);
        learn(id, d);
        if (d !== g.date) return 0;
        const sc = titleScore(g.title, garaTitleOf(p));
        if (sc === 0.5 && !fallback) fallback = id;
        return sc >= 1 ? sc : 0;
      };
      const ok = (p: FitastPage | null, id: string) => score(p, id) >= 1;
      // prima i numeri già noti per quel giorno: visti sul portale nelle ricerche di prima, o scritti nel
      // calendario dell'app (che non si perde reinstallando)
      for (const id of sameDayIds(g.date, learned, calendar)) {
        if (stop.current) return "";
        if (ok(await get({ url: classificaUrl(id, FITAST_HOME), referer: FITAST_HOME }), id)) return id;
      }
      // poi i numeri vicini a quello della gara nota con la data più vicina
      const near = nearestId(g.date, learned, calendar, SEED_GARA);
      const order: number[] = [];
      for (let k = 0; order.length < 80; k++) {
        if (near + k > 0) order.push(near + k);
        if (k && near - k > 0) order.push(near - k);
      }
      for (let i = 0; i < order.length && !stop.current && pages < MAX_PAGES; i += 3) {
        const batch = order.slice(i, i + 3).filter((n) => !learned[String(n)]);
        const hits = await Promise.all(batch.map(async (n) => (ok(await get({ url: classificaUrl(String(n), FITAST_HOME), referer: FITAST_HOME }), String(n)) ? String(n) : "")));
        const id = hits.find(Boolean);
        if (id) return id;
      }
      return fallback;
    };
    let rowField: string | null | undefined;
    let rowShift = 0;
    const probe: { last: { id: string; p: FitastPage; r: Req } | null } = { last: null };
    // una tabella WEBDEV manda anche ALIAS_SEL (la riga scelta all'apertura della pagina)
    const selOf = (p: FitastPage, f: string): Record<string, string> => ((p.wdAliases ?? []).includes(f) ? { [`${f}_SEL`]: p.form?.fields[f] ?? "" } : {});
    const btnOf = (p: FitastPage) => p.form?.buttons.find((b) => /classific/i.test(b.label) && !/squadr/i.test(b.label)) ?? null;
    const pzOf = (p: FitastPage) => p.form?.buttons.find((b) => /piazzol/i.test(b.label)) ?? null;
    const sqOf = (p: FitastPage) => p.form?.buttons.find((b) => /classific/i.test(b.label) && /squadr/i.test(b.label)) ?? null;
    const isClassifica = (p: FitastPage) => Boolean(p.form?.selects.some((x) => FILTER_SELECT.test(x.label))) && !btnOf(p);
    const short = (t: string) => t.split(" - ").pop()?.trim() ?? t;

    /** la classifica di una gara è aperta: nome, PDF, categorie, piazzole e risultato della compagnia */
    const readOpened = async (opened: { p: FitastPage; r: Req; via: { page: FitastPage; choose: Record<string, string> } }, g: Gara, step: Step, lbl: (what: string) => string, direct: boolean, /** la gara aperta da chi cerca: tutte le categorie */ whole = false): Promise<number> => {
      step.note = "";
      const gotId = garaIdOf(opened.p);
      if (!g.id && gotId && seenIds.has(gotId)) {
        step.note = "gara già letta";
        return 0;
      }
      if (gotId) seenIds.add(gotId);
      if (g.id) seenIds.add(g.id);
      if (gotId || isClassifica(opened.p)) classN++;
      step.id ||= gotId;
      step.date ||= garaDateOf(opened.p);
      learn(gotId, garaDateOf(opened.p) ?? g.date);
      step.title = garaTitleOf(opened.p) || step.title;
      label = [fmtDay(g.date), step.title || (step.id ? `gara ${step.id}` : "")].filter(Boolean).join(" · ");
      show();

      let n = take(opened.p, opened.r, currentTexts(opened.p));
      step.rows += rowsOf(opened.p);
      step.seen = seenOf(opened.p);
      // classifica senza righe: come è fatta la pagina e cosa ha risposto il portale, per capire il perché
      if (!rowsOf(opened.p)) {
        step.diag = opened.p.diag;
        if (opened.p.diag?.length) setDiagText((cur) => (cur.length ? cur : [`${fileOf(opened.p.url)}`, ...(opened.p.diag ?? [])]));
      }
      // CLASSIFICA a volte risponde con il PDF
      for (const l of opened.p.links.filter((x) => sameSite(x.href) && /\.pdf($|\?)/i.test(x.href)).slice(0, 2)) {
        if (n) break;
        const pdf = await get({ url: l.href, referer: opened.p.url, label: lbl(l.text || "PDF") });
        if (pdf) {
          step.rows += pdf.lines.length;
          n += take(pdf, { url: l.href, referer: opened.p.url, label: lbl(l.text || "PDF") }, []);
        }
      }
      // poi una categoria alla volta, finché il nome compare
      if (!n) {
        // dove il nome gareggia: le categorie in cui è già comparso in questa ricerca e nelle classifiche salvate
        const lead = [...confirmed, ...savedCombos];
        const fc = filterCombos(opened.p, opened.r);
        // tutte le categorie, prima le più probabili (gara aperta, campionato scelto, scansione per numero); con
        // l'elenco delle gare degli ultimi 360 giorni, una volta saputo dove gareggia bastano quelle e le vicine
        const all = whole || oneSeason || scanning ? orderCombos(fc, [], [...lead, ...hints], preferred) : orderCombos(fc, lead, hints, preferred);
        const shown = comboKey(currentTexts(opened.p));
        const known = lead.map(comboKey);
        // scansione per numero senza sapere dove gareggia: le prime gare in tutte le categorie (se no chi non sta
        // nelle prime quattro non si trova mai), poi le prime quattro
        const cold = scanning && !whole && !known.length && coldLeft > 0;
        if (cold) coldLeft--;
        const combos = comboPlan(all, { scanning: scanning && !whole, known, shown, cold });
        step.combos = combos.length;
        let tried = 0;
        for (const c of combos) {
          if (stop.current || pages >= MAX_PAGES) break;
          const p = await get(c.req);
          if (!p) continue;
          tried++;
          step.rows += rowsOf(p);
          n += take(p, c.req, c.texts);
          if (n) break;
        }
        // il nome non c'è di sicuro: provate tutte le categorie, oppure guardato in quelle in cui gareggia
        const knownChecked = known.length > 0 && tried >= combos.length && (known.includes(shown) || combos.some((c) => known.includes(comboKey(c.texts))));
        step.sure = !n && absenceSure({ tried, total: fc.length, knownChecked });
      }
      // trovato: anche le piazzole della stessa gara, per i compagni di piazzola
      // una pagina aperta dopo (piazzole, squadre) è della stessa gara? Se non dice il numero, lo è solo
      // se ci si è arrivati dalla gara scelta, non da un indirizzo diretto
      const sameGara = (x: FitastPage) => (garaIdOf(x) ? garaIdOf(x) === (gotId || g.id) : !direct);
      if (n) {
        const pz = pzOf(opened.via.page);
        const pzName = (home.awp ?? []).find((x) => /piazz/i.test(x));
        const pr = pz ? pressReq(opened.via.page, pz, opened.via.choose, lbl("Piazzole")) : direct && pzName && (gotId || g.id) ? { url: new URL(`${pzName}?P1=${gotId || g.id}`, FITAST_HOME).toString(), referer: opened.p.url, label: lbl("Piazzole") } : null;
        const pp = await get(pr);
        if (pp && pr && sameGara(pp)) take(pp, pr, []);
      }
      // la compagnia in questa gara: posizione e punti dalla classifica squadre, salvati per tutta la compagnia
      const fid = gotId || g.id;
      const sq = sqOf(opened.via.page);
      if (fid && (teamNames.length || tokens.length) && (sq || (scanning ? n > 0 || teamCount(opened.p) >= 3 : teamIn(opened.p)))) {
        let r0: Req | null = null;
        let p0: FitastPage | null = null;
        if (sq) {
          r0 = pressReq(opened.via.page, sq, opened.via.choose, lbl("Classifica squadre"));
          p0 = await get(r0);
          // la classifica squadre di un'altra gara non va salvata
          if (p0 && !sameGara(p0)) p0 = null;
        } else {
          // accanto alla classifica arcieri: pagView-Class-Squadre-Gara.awp?P1=… (il nome scritto nella pagina
          // delle gare, quello che ha funzionato l'ultima volta o i nomi simili)
          const known = localStorage.getItem(SQ_KEY);
          const named = (home.awp ?? []).filter((x) => /squadr|compagn|societ/i.test(x) && !/general/i.test(x));
          for (const name of [...new Set([...(known ? [known] : []), ...named, ...SQ_PAGES])].slice(0, 5)) {
            if (stop.current) break;
            const r = { url: new URL(`${name}?P1=${fid}`, FITAST_HOME).toString(), referer: opened.p.url, label: lbl("Classifica squadre") };
            const t = await get(r);
            if (t && (garaIdOf(t) === fid || teamRowsOf(t, teamNames, tokens).length)) {
              [r0, p0] = [r, t];
              try {
                localStorage.setItem(SQ_KEY, name);
              } catch {
                /* niente */
              }
              break;
            }
          }
        }
        const rows: { team: string; place: number | null; score: number | null; teams: number; category: string }[] = [];
        const collect = (p: FitastPage, texts: string[]) => {
          for (const t of teamRowsOf(p, teamNames, tokens)) if (!rows.some((x) => x.team === t.team && x.category === texts.join(" · "))) rows.push({ ...t, category: texts.join(" · ") });
        };
        if (p0 && r0) {
          collect(p0, currentTexts(p0));
          const combos = orderCombos(filterCombos(p0, r0), [], [...confirmed, ...hints], []).slice(0, scanning ? 3 : 12);
          for (const c of combos) {
            if (stop.current || pages >= MAX_PAGES) break;
            const p = await get(c.req);
            if (p) collect(p, c.texts);
          }
        }
        if (rows.length) {
          const best = [...rows].sort((a, b) => (a.place ?? 999) - (b.place ?? 999))[0];
          step.team = [`${best.team}: ${best.place ? `${best.place}ª` : "in classifica"}${best.teams ? ` su ${best.teams}` : ""}`, best.score != null ? `${best.score.toLocaleString("it-IT")} punti` : "", rows.length > 1 ? `+${rows.length - 1} ${rows.length === 2 ? "altra" : "altre"}` : ""].filter(Boolean).join(" · ");
          await saveCompanyResults({
            data: {
              fitastName: teamNames[0] ?? "",
              results: rows.map((x) => ({ fitastId: fid, competition: step.title, day: step.date ?? g.date ?? "", team: x.team, category: x.category, place: x.place, score: x.score, teams: x.teams })),
            },
          })
            .then(() => {
              savedN++;
            })
            .catch(() => {
              step.team += " · non salvato";
            });
        }
      }
      step.found = n;
      return n;
    };
    let scanning = false;
    let coldLeft = COLD_GARE;

    // aperto dalla scheda di una gara già fatta: prima la SUA classifica, per numero, in tutte le categorie finché
    // il nome compare; poi la stessa classifica si legge per intero e resta salvata per tutti (i nostri, i compagni
    // di piazzola, la classifica della gara). Solo dopo vengono le prossime gare e le altre già fatte.
    const openedId = startCode && /^\d{3,6}$/.test(startCode) ? startCode : "";
    if (openedId && !stop.current) {
      label = `gara ${openedId}`;
      show();
      const r: Req = { url: classificaUrl(openedId, FITAST_HOME), referer: FITAST_HOME, label: `gara ${openedId}` };
      const p = await get(r);
      // deve essere proprio la classifica di QUESTA gara: non l'elenco delle gare, che può cominciare con lo stesso numero
      if (p && garaIdOf(p) === openedId && (isClassifica(p) || !findGare(p).some((x) => x.id !== openedId))) {
        const date = garaDateOf(p);
        learn(openedId, date);
        if (!date || date <= todayIso) {
          garaN++;
          const title = garaTitleOf(p);
          const g: Gara = { id: openedId, date, title, alts: [] };
          const step: Step = { id: openedId, date, title, pages: 0, rows: 0, found: 0, note: "", team: "", combos: 0 };
          log.push(step);
          setSteps([...log]);
          const startPages = pages - 1;
          const lbl = (what: string) => [fmtDay(date), openedId, title, what].filter(Boolean).join(" · ");
          await readOpened({ p, r: { ...r, label: lbl("") }, via: { page: p, choose: {} } }, g, step, lbl, true, true);
          step.pages = pages - startPages;
          setSteps([...log]);
          if (!stop.current) {
            const got: { pages: number; saved: number; gara: string } = { pages: 0, saved: 0, gara: "" };
            const base = label;
            await syncStandings({
              onProgress: (sp) => {
                got.pages = sp.pages;
                got.saved = sp.saved;
                if (sp.done) got.gara = sp.gara ?? "";
                setScan({ gara: garaN, label: `${base} · classifica per tutti`, pages: pages + extra + sp.pages });
              },
              stop: () => stop.current,
              onlyGara: openedId,
            }).catch(() => undefined);
            extra += got.pages;
            // si dice solo quello che è successo davvero: salvata per intero, oppure letta a metà e non salvata
            if (got.gara === "saved") setBoard("Classifica di questa gara letta per intero e salvata per tutti: i risultati dei compagni sono nella scheda della gara.");
            else if (got.gara === "partial" && !stop.current) setBoard("La classifica di questa gara è stata letta solo in parte (il portale non ha risposto): non è salvata, si rilegge alla prossima ricerca.");
            // quello che è stato salvato (classifica, squadre) compare sulla scheda della gara
            if (got.saved > 0) onSaved();
            show();
          }
        }
      }
    }
    await refreshNext();

    // classifiche aperte passando dall'elenco delle gare, e gare di fila in cui non ci si è riusciti
    let listOpened = 0;
    let listFails = 0;
    for (const season of seasons) {
      if (stop.current || pages >= MAX_PAGES || listStuck(listFails, listOpened, oneSeason)) break;
      const choose: Record<string, string> = {};
      /** la pagina della stagione, riletta da capo prima di ogni gara (come tornare INDIETRO nel portale) */
      const seasonPage = async (): Promise<FitastPage | null> => {
        const h = await get({ url: FITAST_HOME });
        if (!h) return null;
        const s2 = seasonSelect(h);
        if (!s2 || season.value == null) return h;
        choose[s2.name] = season.value;
        const selected = (s2.options.find((o) => o.selected) ?? s2.options[0]).value;
        if (selected === season.value || !s2.press) return h;
        return (await get(pressReq(h, s2.press, { [s2.name]: season.value }, season.text))) ?? h;
      };
      let page = await seasonPage();
      if (!page) continue;
      const every: Gara[] = findGare(page).map((g) => ({ ...g, date: g.date ?? calendar.get(g.id) ?? null }));
      // solo le gare già fatte, dalla più recente, fino a 360 giorni fa
      let gare = every.filter((g) => !g.date || ((oneSeason || g.date >= from) && g.date <= todayIso));
      // se il portale non lascia scegliere la riga, si legge almeno la gara che ha già scelta
      for (const g of gare) if (!g.alts.some((a) => a.kind === "current")) g.alts.push({ kind: "current" });
      if (!gare.length && every.some((g) => g.date)) continue;
      if (!gare.length) gare = [{ id: "", date: null, title: season.text ? short(season.text) : "Gara scelta nel portale", alts: [{ kind: "current" }] }];

      // il campo nascosto che sceglie la riga di un elenco: lo si cerca una volta (vale per tutte le stagioni)
      const idx = (g: Gara) => g.alts.find((a): a is { kind: "row"; index: number } => a.kind === "row")?.index ?? 0;
      const probeRow = async (p: FitastPage): Promise<string | null> => {
        const btn = btnOf(p);
        const g2 = every.find((g) => g.id && idx(g) > 1);
        if (!btn || !g2) return null;
        for (const f of rowFields(p)) {
          // la riga scelta: contata da 1 (come in WLangage) o da 0
          for (const shift of [0, -1]) {
            const r = pressReq(p, btn, { ...choose, [f]: String(idx(g2) + shift), ...selOf(p, f) }, "prova");
            const t = await get(r);
            if (t && r && garaIdOf(t) === g2.id) {
              probe.last = { id: g2.id, p: t, r };
              rowShift = shift;
              return f;
            }
          }
        }
        return null;
      };

      for (let gi = 0; gi < gare.length; gi++) {
        const g = gare[gi];
        if (stop.current || pages >= MAX_PAGES) break;
        // l'elenco non apre le classifiche: inutile provare le gare una per una, si passa a leggerle per numero
        if (listStuck(listFails, listOpened, oneSeason)) break;
        if (g.id && seenIds.has(g.id)) continue;
        // la stessa gara elencata in più stagioni si legge una volta sola
        const rowKey = g.id || `${g.date}|${norm(g.title)}`;
        if (seenRows.has(rowKey)) continue;
        seenRows.add(rowKey);
        // il modo più sicuro: la classifica della gara per numero (pagView-Class-Arcieri-Gara.awp?P1=…);
        // se l'elenco non lo dice, lo si cerca (gare già viste nello stesso giorno, poi fra i numeri vicini)
        if (!g.id && !g.key && oneSeason && g.date) {
          label = `Cerco il numero della gara del ${fmtDay(g.date)}`;
          show();
          const id = await locateId(g);
          if (id) g.key = id;
        }
        const direct = g.id || g.key;
        if (direct && !g.alts.some((a) => a.kind === "href" && a.href.includes(`P1=${direct}`))) g.alts.unshift({ kind: "href", href: classificaUrl(direct, FITAST_HOME) });
        if (gi > 0 && g.alts[0]?.kind !== "href") page = (await seasonPage()) ?? page;
        if (!page) break;
        const base: FitastPage = page;
        garaN++;
        label = [fmtDay(g.date), g.title || (g.id ? `gara ${g.id}` : "")].filter(Boolean).join(" · ");
        const step: Step = { id: g.id, date: g.date, title: g.title, pages: 0, rows: 0, found: 0, note: "", team: "", combos: 0 };
        log.push(step);
        setSteps([...log]);
        const startPages = pages;
        const lbl = (what: string) => [fmtDay(g.date), g.id, g.title || short(season.text), what].filter(Boolean).join(" · ");
        const wrong = (p: FitastPage) => {
          const id = garaIdOf(p);
          if (g.id) return Boolean(id && id !== g.id);
          // aperta con la chiave della riga: deve essere della stessa data
          if (g.key && id === g.key) return Boolean(g.date && garaDateOf(p) && garaDateOf(p) !== g.date);
          return false;
        };

        // si apre la classifica della gara, nel primo modo che funziona
        let opened: { p: FitastPage; r: Req; via: { page: FitastPage; choose: Record<string, string> } } | null = null;
        for (const how of g.alts) {
          if (stop.current) break;
          const btn = btnOf(base);
          let via = { page: base, choose: { ...choose } };
          let r: Req | null = null;
          if (how.kind === "href" || how.kind === "press") {
            const r0 = how.kind === "href" ? { url: how.href, referer: base.url, label: lbl("") } : pressReq(base, how.press, choose, lbl(""));
            const p0 = await get(r0);
            if (!p0 || !r0) continue;
            if (isClassifica(p0)) {
              if (wrong(p0)) continue;
              opened = { p: p0, r: r0, via };
              break;
            }
            const b2 = btnOf(p0);
            if (b2) {
              via = { page: p0, choose: {} };
              r = pressReq(p0, b2, {}, lbl("Classifica"));
            } else if (btn) r = pressReq(base, btn, choose, lbl("Classifica"));
          } else if (how.kind === "option" || how.kind === "input" || how.kind === "row") {
            let field = "";
            let value = "";
            if (how.kind === "option") [field, value] = [how.select, how.value];
            else if (how.kind === "input") [field, value] = [how.input, g.id];
            else {
              if (!rowField) rowField = await probeRow(base);
              if (!rowField) continue;
              rowFieldRef.current = rowField;
              [field, value] = [rowField, String(how.index + rowShift)];
            }
            via = { page: base, choose: { ...choose, [field]: value, ...(how.kind === "row" ? selOf(base, field) : {}) } };
            // la prova del campo ha già aperto proprio questa gara: la si usa
            const pr = probe.last;
            if (how.kind === "row" && pr && pr.id === g.id) {
              opened = { p: pr.p, r: pr.r, via };
              probe.last = null;
              break;
            }
            r = btn ? pressReq(base, btn, via.choose, lbl("Classifica")) : null;
          } else r = btn ? pressReq(base, btn, choose, lbl("Classifica")) : null;
          if (!r) continue;
          const p = await get(r);
          if (!p) continue;
          if (wrong(p)) {
            step.note = `si apre un'altra gara (${garaIdOf(p)})`;
            continue;
          }
          opened = { p, r, via };
          break;
        }
        if (!opened) {
          step.note ||= "classifica non aperta";
          step.pages = pages - startPages;
          setSteps([...log]);
          listFails++;
          continue;
        }
        const classBefore = classN;
        await readOpened(opened, g, step, lbl, !opened.r.post);
        if (classN > classBefore) {
          listOpened++;
          listFails = 0;
        } else if (step.note !== "gara già letta") listFails++;
        step.pages = pages - startPages;
        setSteps([...log]);
      }
    }
    // l'elenco non ha aperto nessuna classifica: si leggono le gare per numero
    // (pagView-Class-Arcieri-Gara.awp?P1=…), dalle più nuove all'indietro fino a 360 giorni fa
    if (!stop.current && listOpened === 0 && !oneSeason && pages < MAX_PAGES) {
      scanning = true;
      // le gare dell'elenco che non si sono aperte: le si rilegge per numero, non servono doppie
      const kept = log.filter((x) => x.found || (openedId !== "" && x.id === openedId));
      log.length = 0;
      log.push(...kept);
      setSteps([...log]);
      const ids = [...Object.keys(learned), ...comps.map(codeOf), ...seenIds].map(Number).filter((n) => Number.isFinite(n) && n > 0 && n < 1_000_000);
      const start = Math.max(SEED_GARA, ...ids);
      const done = loadDone();
      const qKey = norm(q);
      const doneHere = new Set(done[qKey] ?? []);
      const weekAgo = isoDay(new Date(Date.now() - 7 * 86_400_000));
      let skipped = 0;
      /** una gara appena aperta per numero, ancora da leggere per intero */
      type Fresh = { id: string; date: string | null; p: Page; r: Req };
      /** la gara con questo numero: c'è? di quando è? (una pagina; nessuna se la data è già nota e non serve) */
      const probe = async (n: number): Promise<"miss" | "future" | "old" | "ok" | Fresh> => {
        const id = String(n);
        if (seenIds.has(id)) return "ok";
        // la data vista nelle ricerche di prima; per le gare ancora da fare basta il calendario dell'app
        const known = knownDay(id, learned, calendar, todayIso);
        if (known && known > todayIso) return "future";
        if (known && known < from) return "old";
        // già letta in una ricerca di prima, senza il nome: la classifica di una gara chiusa non cambia
        if (known && doneHere.has(id)) {
          skipped++;
          return "ok";
        }
        const r: Req = { url: classificaUrl(id, FITAST_HOME), referer: FITAST_HOME, label: `gara ${id}` };
        const p = await get(r);
        if (!p) return "miss";
        const pid = garaIdOf(p);
        const date = garaDateOf(p);
        // una gara che non esiste non ha né il numero né la data: conta come mancante (e ferma la scansione)
        if (pid ? pid !== id : !(date && (isClassifica(p) || rowsOf(p) > 0))) return "miss";
        learn(id, date);
        if (date && date > todayIso) return "future";
        if (date && date < from) return "old";
        return { id, date, p, r };
      };
      /** la gara letta per intero: nome, categorie, piazzole e risultato della compagnia */
      const readFresh = async ({ id, date, p, r }: Fresh) => {
        if (seenIds.has(id) || stop.current) return;
        garaN++;
        const title = garaTitleOf(p);
        const g: Gara = { id, date, title, alts: [] };
        const step: Step = { id, date, title, pages: 0, rows: 0, found: 0, note: "", team: "", combos: 0 };
        log.push(step);
        setSteps([...log]);
        const startPages = pages - 1;
        const lbl = (what: string) => [fmtDay(date), id, title, what].filter(Boolean).join(" · ");
        const got = await readOpened({ p, r: { ...r, label: lbl("") }, via: { page: p, choose: {} } }, g, step, lbl, true);
        step.pages = pages - startPages;
        setSteps([...log]);
        // non si rilegge più solo se il nome non c'è di sicuro (non quando si sono guardate poche categorie)
        if (!got && date && date <= weekAgo && complete(p) && step.sure) doneHere.add(id);
      };
      const visit = async (n: number): Promise<"miss" | "future" | "old" | "ok"> => {
        const v = await probe(n);
        if (typeof v === "string") return v;
        await readFresh(v);
        return "ok";
      };
      // tre gare alla volta: il portale risponde a ognuna per conto suo
      const BATCH = 3;
      // prima le gare più nuove dell'ultima nota (finché i numeri esistono): si guarda solo quali sono, e si
      // leggono dalla più recente; poi all'indietro
      let misses = 0;
      const fresh: Fresh[] = [];
      for (let n = start + 1; misses < 6 && !stop.current && pages < MAX_PAGES; n += BATCH) {
        for (const v of await Promise.all([n, n + 1, n + 2].map(probe))) {
          misses = v === "miss" ? misses + 1 : 0;
          if (typeof v !== "string") fresh.push(v);
        }
      }
      const newest = newestFirst(fresh);
      for (let i = 0; i < newest.length && !stop.current && pages < MAX_PAGES; i += BATCH) await Promise.all(newest.slice(i, i + BATCH).map(readFresh));
      misses = 0;
      let old = 0;
      for (let n = start; n > 0 && misses < 12 && old < 40 && !stop.current && pages < MAX_PAGES; n -= BATCH) {
        for (const v of await Promise.all([n, n - 1, n - 2].filter((x) => x > 0).map(visit))) {
          misses = v === "miss" ? misses + 1 : 0;
          old = v === "old" ? old + 1 : v === "ok" ? 0 : old;
        }
      }
      done[qKey] = [...doneHere];
      saveDone(done);
      if (skipped) setSkipped(skipped);
    }
    // il campionato in corso: la classifica GENERALE SQUADRE della stagione di oggi (es. Camp. invernale
    // 2026/2027), con posizione e punti della compagnia salvati per tutti
    if (!stop.current && (teamNames.length || tokens.length)) {
      const gen = (home.form?.buttons ?? []).find((b) => /general/i.test(b.label) && /squadr/i.test(b.label));
      const now = ss ? ss.options.map((o) => ({ o, range: seasonRange(o.text) ?? seasonRange(o.value) })).find((x) => x.range && x.range.from <= todayIso && x.range.to >= todayIso)?.o ?? ss.options.find((o) => o.selected) ?? ss.options[0] : null;
      if (gen) {
        let base: FitastPage | null = home;
        const choose: Record<string, string> = ss && now ? { [ss.name]: now.value } : {};
        if (ss && now && ss.press && (ss.options.find((o) => o.selected) ?? ss.options[0]).value !== now.value) base = await get(pressReq(home, ss.press, choose, now.text));
        const champName = now ? short(now.text) : "Campionato";
        const r0 = base ? pressReq(base, (base.form?.buttons ?? []).find((b) => b.label === gen.label) ?? gen, choose, `Generale squadre · ${champName}`) : null;
        const p0 = await get(r0);
        const rows: { team: string; place: number | null; score: number | null; teams: number; category: string }[] = [];
        if (p0 && r0) {
          for (const t of teamRowsOf(p0, teamNames, tokens)) rows.push({ ...t, category: currentTexts(p0).join(" · ") });
          for (const c of orderCombos(filterCombos(p0, r0), [], [...confirmed, ...hints], []).slice(0, 4)) {
            if (stop.current) break;
            const p = await get(c.req);
            if (p) for (const t of teamRowsOf(p, teamNames, tokens)) if (!rows.some((x) => x.team === t.team && x.category === c.texts.join(" · "))) rows.push({ ...t, category: c.texts.join(" · ") });
          }
        }
        if (rows.length) {
          const code = (now?.value || champName).replace(/[^0-9A-Za-z_]/g, "").slice(0, 16);
          await saveCompanyResults({ data: { fitastName: teamNames[0] ?? "", results: rows.map((x) => ({ fitastId: `camp-${code}`, competition: `${champName} · classifica generale`, day: todayIso, team: x.team, category: x.category, place: x.place, score: x.score, teams: x.teams })) } })
            .then(() => {
              const best = [...rows].sort((a, b) => (a.place ?? 999) - (b.place ?? 999))[0];
              setChamp(`${champName}: ${best.team} ${best.place ? `${best.place}ª${best.teams ? ` su ${best.teams}` : ""}` : "in classifica"}${best.score != null ? ` · ${best.score.toLocaleString("it-IT")} punti` : ""}`);
            })
            .catch(() => undefined);
        } else if (p0) setChamp(`${champName}: classifica generale squadre aperta, compagnia non trovata${rowsOf(p0) ? "" : " (nessuna riga letta)"}.`);
      }
    }
    setTeamSaved(savedN);
    setNext(up?.gare ?? []);
    if (pages >= MAX_PAGES) setErr(`Fermato dopo ${MAX_PAGES} pagine lette: riprova con il cognome o apri la gara qui sotto.`);
    setScan(null);
  }

  return (
    <Card className="grid gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <FitastLogo size={60} />
          <div className="min-w-0">
            <p className="text-[0.66rem] font-semibold uppercase tracking-[0.16em] text-[#e0b15a]">Portale FITAST</p>
            <p className="font-display text-2xl leading-tight">Gare, piazzole e classifiche</p>
          </div>
        </div>
        {onClose ? <button type="button" onClick={onClose} aria-label="Chiudi" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/[0.08] text-lg leading-none">×</button> : null}
      </div>
      {seasonOpts.length ? (
        <Field label="Cerca nel campionato">
          <Select value={pick} onChange={(e) => setPick(e.target.value)} disabled={Boolean(scan)}>
            {seasonOpts.map((o) => <option key={o.value} value={o.value}>{o.text}</option>)}
            <option value="tutte">Tutte le gare degli ultimi {WINDOW_DAYS} giorni</option>
          </Select>
        </Field>
      ) : null}
      <form
        className="grid grid-cols-[1fr_auto] gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!scan && q.trim()) void searchAll().catch((err: unknown) => { setScan(null); setErr(err instanceof Error ? err.message : "Ricerca non riuscita."); });
        }}
      >
        <TextInput
          value={q}
          onChange={(e) => {
            const v = e.target.value;
            setQ(v);
            // un indirizzo del portale incollato: la pagina si apre subito, senza premere Cerca
            if (v.length - q.length > 10 && /^https?:\/\/89\.46\.73\.21\/FITAST_WEB\/\S+\.awp/i.test(v.trim()) && !scan) go({ url: v.trim().replace(/%20$/i, ""), referer: FITAST_HOME });
          }}
          placeholder="Cognome e nome"
          aria-label="Nome da cercare"
          enterKeyHint="search"
        />
        {scan ? <Button type="button" variant="ghost" onClick={() => { stop.current = true; }}>Ferma</Button> : <Button type="submit">Cerca</Button>}
      </form>
      <p className="-mt-1.5 text-[0.7rem] text-muted">{pick && pick !== "tutte" ? "Cerca il nome in ogni gara già fatta del campionato scelto: classifica arcieri di tutte le categorie, documenti, piazzole e squadre." : `Cerca il nome nelle piazzole delle prossime gare e nelle classifiche di quelle fatte, dalla più recente all'indietro fino a ${WINDOW_DAYS} giorni fa.`}</p>
      {scan ? (
        <p className="text-xs text-muted">
          {scan.gara ? `Gara ${scan.gara}${scan.label ? ` · ${scan.label}` : ""}` : scan.label || "Leggo l'elenco delle gare"} · {scan.pages} {scan.pages === 1 ? "pagina letta" : "pagine lette"}
        </p>
      ) : null}
      {/* la classifica della gara aperta, appena salvata per tutti (o letta a metà): si dice subito, la ricerca continua */}
      {board ? <p className="rounded-2xl bg-[#e0b15a]/10 p-3 text-sm">{board}</p> : null}
      {past?.length ? <PastGare hits={past} skip={foundIds} onOpen={(id) => go({ url: classificaUrl(id, FITAST_HOME), referer: FITAST_HOME, label: `gara ${id}` })} /> : null}
      {next ? <NextGare gare={next} q={q} /> : null}
      {found ? <Matches found={found} q={q} comps={comps} userId={userId} onSaved={onSaved} onOpen={(r) => go(r)} searching={Boolean(scan)} diag={diagText} onEditLanes={onEditLanes} saved={past?.length ?? 0} /> : null}
      {teamSaved > 0 && !scan ? <p className="rounded-2xl bg-[#e0b15a]/10 p-3 text-sm">Risultato della compagnia salvato per tutti in {teamSaved} {teamSaved === 1 ? "gara" : "gare"}: lo vedete in Gare e nella bacheca della Compagnia.</p> : null}
      {champ && !scan ? <p className="rounded-2xl bg-[#e0b15a]/10 p-3 text-sm">Campionato della compagnia · {champ}</p> : null}
      {/* le gare lette servono solo quando il nome non si trova (per capire dove si ferma) */}
      {steps.length && !scan && !found?.length ? <Steps steps={steps} searching={false} skipped={skipped} /> : null}
      {err ? <ErrorNote text={err} /> : null}
      {locating ? <p className="rounded-2xl bg-white/[0.04] p-3 text-sm text-muted">{locating}</p> : null}
      {/* la pagina del portale si vede solo se la si apre (un risultato toccato o un indirizzo incollato) */}
      {browse ? (
        <>
          <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2">
            {back.length ? <button type="button" className="aa-chip" onClick={() => { const prev = back[back.length - 1]; setBack((b) => b.slice(0, -1)); go(prev, false); }}><Glyph name="chevron" size={12} className="rotate-180" /> Indietro</button> : null}
            <button type="button" className="aa-chip" onClick={() => void openExternal(req.post ? req.referer || req.url : req.url)}>Apri sul sito</button>
            <button type="button" className="aa-chip" onClick={() => { setBrowse(false); setBack([]); }}>Chiudi la pagina</button>
          </div>
          {busy ? <Loading /> : null}
          {page && !busy ? <PageView page={page} label={req.label} q={q} rowField={rowFieldRef.current} onOpen={open} onGo={(r) => go(r)} onLocate={(g) => void locate(g)} /> : null}
        </>
      ) : null}
    </Card>
  );
}

type NextGara = { garaId: string; title: string; day: string; total: number; updatedAt: string; hits: NextHit[] };

/** il nome nelle classifiche delle gare fatte già salvate per tutti: gara, categoria, posto e punti; si tocca per aprire la classifica */
function PastGare({ hits, skip, onOpen }: { hits: PastHit[]; skip: Set<string>; onOpen: (garaId: string) => void }) {
  const [all, setAll] = useState(false);
  const list = hits.filter((h) => !skip.has(h.garaId));
  if (!list.length) return null;
  const day = (d: string) => (d ? d.split("-").reverse().join("/") : "");
  const shown = all ? list : list.slice(0, 6);
  return (
    <div className="grid gap-2 rounded-2xl border border-line bg-white/[0.04] p-3">
      <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-[#f1cf8a]">Gare fatte · dalle classifiche già lette</p>
      <ul className="grid gap-1.5">
        {shown.map((h, i) => (
          <li key={`${h.garaId}-${h.name}-${i}`}>
            <button type="button" disabled={!h.garaId} onClick={() => onOpen(h.garaId)} className="flex w-full min-w-0 items-center gap-2.5 rounded-xl bg-white/[0.035] px-2.5 py-2 text-left">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.7rem] text-muted">{[day(h.day), titleName(h.title)].filter(Boolean).join(" · ")}</span>
                <b className="block truncate text-sm">{titleName(h.name)}</b>
                <span className="block truncate text-xs text-muted">{[h.place ? `${h.place}°` : "", titleName(cleanCategory(h.category)), titleName(h.team)].filter(Boolean).join(" · ")}</span>
              </span>
              {h.score != null ? (
                <span className="shrink-0 text-right">
                  <b className="block font-display text-xl leading-none tabular-nums">{h.score}</b>
                  <span className="text-[0.56rem] uppercase tracking-wider text-muted">{h.camp != null ? `${h.camp} pt camp.` : "punti"}</span>
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
      {list.length > shown.length ? (
        <button type="button" className="aa-chip justify-self-start" onClick={() => setAll(true)}>
          Tutte le {list.length} righe
        </button>
      ) : null}
    </div>
  );
}

/** il nome nelle piazzole delle prossime gare: in quale piazzola e con chi */
function NextGare({ gare, q }: { gare: NextGara[]; q: string }) {
  const day = (d: string) => (d ? d.split("-").reverse().join("/") : "");
  if (!gare.length) return <p className="rounded-2xl bg-white/[0.04] p-3 text-sm text-muted">Prossime gare: il portale non ha ancora dato le piazzole.</p>;
  return (
    <div className="grid gap-2">
      {gare.map((g) => (
        <div key={g.garaId} className="grid gap-2 rounded-2xl border border-[#e0b15a]/40 bg-[#e0b15a]/10 p-3">
          <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-[#f1cf8a]">Prossima gara · {day(g.day)}</p>
          <p className="-mt-1 text-sm font-semibold">{g.title || `Gara ${g.garaId}`}</p>
          {g.hits.length ? (
            g.hits.map((h, i) => (
              <div key={i} className="grid gap-1">
                <p className="font-display text-2xl leading-none">{h.piazzola != null ? `Piazzola ${h.piazzola}` : "Piazzola non indicata"}</p>
                <p className="text-sm">
                  {h.name}
                  {h.team ? <span className="text-muted"> · {h.team}</span> : null}
                </p>
                {h.mates.length ? (
                  <>
                    <p className="mt-1 text-xs font-semibold">Con te in piazzola</p>
                    <ul className="grid gap-0.5 text-sm">
                      {h.mates.map((m, k) => (
                        <li key={k}>
                          {m.name}
                          {m.team ? <span className="text-muted"> · {m.team}</span> : null}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
              </div>
            ))
          ) : g.total ? (
            <p className="text-sm text-muted">
              Piazzole lette ({g.total} arcieri): «{q.trim()}» non c'è. Prova solo il cognome.
            </p>
          ) : (
            <p className="text-sm text-muted">Il portale non ha ancora dato le piazzole di questa gara.</p>
          )}
        </div>
      ))}
    </div>
  );
}

/** i comandi del portale: la tendina delle gare e i pulsanti (PIAZZOLE, CLASSIFICA arcieri…) */
function Commands({ page, onGo }: { page: FitastPage; onGo: (r: Req) => void }) {
  const form = page.form;
  const [choose, setChoose] = useState<Record<string, string>>(() => Object.fromEntries((form?.selects ?? []).map((x) => [x.name, (x.options.find((o) => o.selected) ?? x.options[0]).value])));
  if (!form || (!form.selects.length && !form.buttons.length)) return null;
  const textOf = (name: string) => form.selects.find((x) => x.name === name)?.options.find((o) => o.value === choose[name])?.text ?? "";
  const sel = garaSelect(page);
  const season = seasonSelect(page);
  const label = (b: string) => [sel ? textOf(sel.name) : "", b].filter(Boolean).join(" · ");
  return (
    <div className="grid gap-2 rounded-2xl bg-white/[0.04] p-3">
      {form.selects.filter((x) => x.options.length >= 2).slice(0, 4).map((x) => (
        <Field key={x.name} label={x === season ? "Campionato" : x.label || "Scegli"}>
          <Select
            value={choose[x.name] ?? ""}
            onChange={(e) => {
              const v = e.target.value;
              setChoose((c) => ({ ...c, [x.name]: v }));
              // la tendina che nel portale ricarica la pagina: la si ricarica anche qui
              if (x.press) {
                const r = pressReq(page, x.press, { ...choose, [x.name]: v }, x.options.find((o) => o.value === v)?.text ?? "");
                if (r) onGo(r);
              }
            }}
          >
            {x.options.map((o) => <option key={o.value + o.text} value={o.value}>{o.text || "—"}</option>)}
          </Select>
        </Field>
      ))}
      {form.buttons.length ? (
        <div className="flex flex-wrap gap-1.5">
          {form.buttons.slice(0, 24).map((b) => (
            <button
              key={b.code + b.label + JSON.stringify(b.set)}
              type="button"
              className={cx("aa-chip", KEY_BUTTON.test(b.label) && "border-[#e0b15a]/50 text-[#f1cf8a]")}
              onClick={() => {
                const r = pressReq(page, b, choose, label(b.label));
                if (r) onGo(r);
              }}
            >
              {b.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** la pagina letta: comandi, tabelle (con il nome evidenziato), testo e collegamenti utili */
function PageView({ page, label, q, rowField, onOpen, onGo, onLocate }: { page: FitastPage; label?: string; q: string; rowField: string | null; onOpen: (u: string) => void; onGo: (r: Req) => void; onLocate?: (g: Gara) => void }) {
  if (page.kind === "pdf") {
    const mine = page.lines.filter((l) => hits(l, q));
    return (
      <div className="grid gap-2 rounded-2xl bg-white/[0.04] p-3">
        <p className="text-sm">{page.lines.length ? `Documento PDF: ${page.lines.length} righe lette${q.trim() ? `, ${mine.length} con «${q.trim()}»` : ""}.` : "Documento PDF senza testo leggibile (forse una scansione): si apre fuori dall'app."}</p>
        {page.lines.length ? (
          <div className="grid max-h-80 gap-1 overflow-y-auto rounded-2xl bg-white/[0.03] p-3 text-sm">
            {page.lines.slice(0, 400).map((l, i) => <p key={i} className={cx(hits(l, q) && "rounded bg-[#e0b15a]/25 px-1")}>{l}</p>)}
          </div>
        ) : null}
        <Button variant="ghost" onClick={() => void openExternal(page.url)}>Apri il PDF</Button>
      </div>
    );
  }
  const useful = page.links.filter((l) => (sameSite(l.href) || /\.pdf/i.test(l.href)) && l.href !== page.url).slice(0, 60);
  // la gara aperta: numero, nome e data come li scrive il portale (2472 · GARA DI CAMPIONATO INVERNALE 3D · 15/11/2026)
  const garaHead = garaIdOf(page) ? [garaIdOf(page), garaTitleOf(page), fmtDay(garaDateOf(page))].filter(Boolean).join(" · ") : "";
  const heading = label || garaHead || (page.title && !/^view_/i.test(page.title) ? page.title : "");
  return (
    <div className="grid gap-3">
      {heading ? <p className="text-sm font-semibold">{heading}</p> : null}
      <Commands key={page.url + page.fetchedAt} page={page} onGo={onGo} />
      <GareList page={page} rowField={rowField} onOpen={onOpen} onGo={onGo} onLocate={onLocate} />
      {page.tables.slice(0, 8).map((t, i) => <TableView key={i} t={t} q={q} onOpen={onOpen} onPress={(code) => { const p = JSON.parse(code) as { code: string; set: Record<string, string> }; const r = pressReq(page, p, {}, label ?? ""); if (r) onGo(r); }} />)}
      {!page.tables.length && page.diag?.length ? (
        <details className="rounded-2xl bg-white/[0.03] p-3 text-xs text-muted">
          <summary className="cursor-pointer">Dettagli tecnici (nessuna tabella letta)</summary>
          <p className="mt-1 break-all font-mono text-[0.62rem] leading-snug">{page.diag.join(" | ")}</p>
        </details>
      ) : null}
      {!page.tables.length && page.lines.length && !findGare(page).length ? (
        <div className="grid max-h-80 gap-1 overflow-y-auto rounded-2xl bg-white/[0.03] p-3 text-sm">
          {page.lines.slice(0, 300).map((l, i) => <p key={i} className={cx(hits(l, q) && "rounded bg-[#e0b15a]/25 px-1")}>{l}</p>)}
        </div>
      ) : null}
      {useful.length ? (
        <div className="grid gap-1.5">
          <p className="text-xs text-muted">Pagine collegate</p>
          <div className="flex flex-wrap gap-1.5">
            {useful.map((l) => <button key={l.href + l.text} type="button" className="aa-chip max-w-full truncate" onClick={() => onOpen(l.href)}>{l.text.slice(0, 48)}</button>)}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** le gare della stagione scelta, dalla più recente: un tocco apre la classifica (o la gara) */
function GareList({ page, rowField, onOpen, onGo, onLocate }: { page: FitastPage; rowField: string | null; onOpen: (u: string) => void; onGo: (r: Req) => void; onLocate?: (g: Gara) => void }) {
  const today = isoDay(new Date());
  // prima le gare già fatte (dalla più recente), poi quelle da fare
  const gare = useMemo(() => {
    const list = findGare(page);
    const done = list.filter((g) => !g.date || g.date <= today);
    const next = list.filter((g) => g.date && g.date > today).reverse();
    return [...done, ...next];
  }, [page, today]);
  const [all, setAll] = useState(false);
  if (!gare.length) return null;
  const btn = page.form?.buttons.find((b) => /classific/i.test(b.label) && !/squadr/i.test(b.label)) ?? null;
  const learned = loadIds();
  const action = (g: Gara): (() => void) | null => {
    const lbl = [fmtDay(g.date), g.id, g.title].filter(Boolean).join(" · ");
    // la classifica per numero: dall'elenco, dalla riga o da una ricerca di prima (stessa data, una sola gara)
    const sameDay = g.date ? Object.entries(learned).filter(([, d]) => d === g.date).map(([id]) => id) : [];
    const direct = g.id || g.key || (sameDay.length === 1 ? sameDay[0] : "");
    if (direct) return () => onOpen(classificaUrl(direct, FITAST_HOME));
    const future = Boolean(g.date && g.date > today);
    if (!future && onLocate) return () => onLocate(g);
    for (const a of g.alts) {
      if (a.kind === "href") return () => onOpen(a.href);
      if (a.kind === "press") return () => {
        const r = pressReq(page, a.press, {}, lbl);
        if (r) onGo({ ...r, thenClassifica: true });
      };
      // senza ricerca fatta il campo della riga non è noto: si prova il più probabile (la classifica mostra il nome della gara)
      const field = a.kind === "option" ? a.select : a.kind === "input" ? a.input : a.kind === "row" ? (rowField ?? rowFields(page)[0] ?? null) : null;
      const value = a.kind === "option" ? a.value : a.kind === "input" ? g.id : a.kind === "row" ? String(a.index) : "";
      if (field && btn) return () => {
        const r = pressReq(page, btn, { [field]: value }, `${lbl} · Classifica`);
        if (r) onGo(r);
      };
    }
    return null;
  };
  const shown = all ? gare : gare.slice(0, 12);
  return (
    <div className="grid gap-1.5">
      <p className="text-sm font-semibold">Gare della stagione</p>
      <div className="grid gap-1">
        {shown.map((g, i) => {
          const act = action(g);
          const future = Boolean(g.date && g.date > today);
          return (
            <button key={`${g.id}-${i}`} type="button" disabled={!act} onClick={act ?? undefined} className={cx("flex items-baseline gap-2 rounded-xl bg-white/[0.04] px-3 py-2 text-left text-sm", act ? "hover:bg-white/[0.07]" : "cursor-default opacity-70")}>
              <span className="w-[5.2rem] shrink-0 tabular-nums text-muted">{fmtDay(g.date) || "—"}</span>
              <span className="min-w-0 flex-1">
                {g.title || "Gara"}
                {g.id ? <span className="text-muted"> · {g.id}</span> : null}
                {future ? <span className="text-muted"> · da fare</span> : null}
              </span>
              {act && !future ? <span className="shrink-0 text-xs font-semibold text-[#f1cf8a]">Classifica ›</span> : null}
            </button>
          );
        })}
      </div>
      {gare.length > 12 ? <button type="button" className="justify-self-start text-xs text-muted underline-offset-2 hover:underline" onClick={() => setAll((x) => !x)}>{all ? "Mostra meno" : `Mostra tutte le ${gare.length} gare`}</button> : null}
    </div>
  );
}

function TableView({ t, q, onOpen, onPress }: { t: FitastTable; q: string; onOpen: (u: string) => void; onPress: (press: string) => void }) {
  const [all, setAll] = useState(false);
  const rows = all ? t.rows : t.rows.slice(0, 40);
  return (
    <div className="grid gap-1">
      <div className="overflow-x-auto rounded-2xl border border-white/[0.07]">
        <table className="w-full min-w-max text-left text-[0.76rem]">
          <tbody>
            {rows.map((r, i) => {
              const mine = i > 0 && hits(rowText(r), q);
              const href = r.find((c) => c.href)?.href;
              const press = r.find((c) => c.press)?.press;
              const act = href ? () => onOpen(href) : press ? () => onPress(press) : undefined;
              return (
                <tr key={i} onClick={act} className={cx(i === 0 ? "bg-white/[0.06] font-semibold text-muted" : "border-t border-white/[0.05]", mine && "bg-[#e0b15a]/20", act && "cursor-pointer hover:bg-white/[0.04]")}>
                  {r.map((c, k) => <td key={k} className={cx("px-2 py-1.5 align-top", (c.href || c.press) && "text-[#8cc3f0] underline-offset-2")}>{c.text}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {t.rows.length > 40 ? <button type="button" className="justify-self-start text-xs text-muted underline-offset-2 hover:underline" onClick={() => setAll((x) => !x)}>{all ? "Mostra meno" : `Mostra tutte le ${t.rows.length} righe`}</button> : null}
    </div>
  );
}

/** le gare lette, dalla più recente: cosa si è aperto, quante righe e se il nome c'era */
function Steps({ steps: raw, searching, skipped = 0 }: { steps: Step[]; searching: boolean; skipped?: number }) {
  const steps = searching ? raw : [...raw].sort((a, b) => Number(Boolean(b.found)) - Number(Boolean(a.found)) || (b.date ?? "").localeCompare(a.date ?? ""));
  const dates = steps.map((s) => s.date).filter((d): d is string => Boolean(d)).sort();
  // i dettagli tecnici di una sola gara bastano (le altre pagine sono fatte allo stesso modo)
  const firstDiag = steps.findIndex((s) => s.diag?.length && !s.found);
  const span = dates.length ? ` dal ${fmtDay(dates[0])} al ${fmtDay(dates[dates.length - 1])}` : "";
  const noRows = !searching && steps.length > 0 && steps.every((s) => !s.rows && !s.found);
  return (
    <details className="rounded-2xl bg-white/[0.03] p-3 text-xs" open={!searching && !steps.some((s) => s.found)}>
      <summary className="cursor-pointer text-muted">
        Gare lette: {steps.length}
        {span}
        {skipped ? ` · ${skipped} già lette senza il nome` : ""}
      </summary>
      <ul className="mt-2 grid gap-1">
        {steps.slice(0, 60).map((s, i) => (
          <li key={i} className={cx("flex gap-2", s.found ? "text-[#f1cf8a]" : "text-muted")}>
            <span className="w-[4.6rem] shrink-0 tabular-nums">{fmtDay(s.date) || "—"}</span>
            <span className="min-w-0 flex-1">
              {s.id ? `${s.id} · ` : ""}
              {s.title.slice(0, 70) || "gara"}
              {" — "}
              {s.found ? `trovato (${s.found} ${s.found === 1 ? "riga" : "righe"})` : s.note || (searching && i === steps.length - 1 ? "in lettura…" : `non in classifica · ${s.rows} righe in ${s.pages} pagine · ${s.combos} categorie provate`)}
              {s.seen && !s.found ? <span className="block opacity-70">{s.seen}</span> : null}
              {s.diag?.length && !s.found && i === firstDiag ? <span className="mt-0.5 block break-all font-mono text-[0.6rem] leading-snug opacity-60">{s.diag.slice(0, 8).join(" | ")}</span> : null}
              {s.team ? <span className="block text-[#bfe3c8]">Compagnia · {s.team}</span> : null}
            </span>
          </li>
        ))}
      </ul>
      {noRows ? <p className="mt-2 text-muted">Le classifiche lette non contengono righe: il portale le carica solo nel browser. Apri la gara qui sotto o sul sito.</p> : null}
    </details>
  );
}

/** dove compare il nome: riga, compagni di piazzola e il punteggio da portare nella gara */
function Matches({ found, q, comps, userId, onSaved, onOpen, searching, diag = [], onEditLanes, saved = 0 }: { found: Match[]; q: string; comps: Comp[]; userId: string; onSaved: () => void; onOpen: (r: Req) => void; searching: boolean; diag?: string[]; onEditLanes?: (compId: number) => void; /** righe già mostrate dalle classifiche salvate */ saved?: number }) {
  if (!found.length) {
    return (
      <div className="grid gap-2 rounded-2xl bg-white/[0.04] p-3">
        <p className="text-sm text-muted">
          {saved
            ? searching
              ? "Sul portale cerco le altre righe con questo nome…"
              : "Sul portale nessun'altra riga con questo nome."
            : searching
              ? "Ancora nessuna riga con questo nome…"
              : `Nessuna riga con «${q}». Prova solo il cognome, o apri la gara qui sotto.`}
        </p>
        {/* la classifica si apre ma le righe non arrivano: i dettagli dicono perché (conteggi e nomi, nessun dato degli arcieri) */}
        {diag.length && !searching ? (
          <div className="grid gap-1.5 rounded-xl bg-black/20 p-2.5">
            <p className="text-xs font-semibold">Le classifiche si aprono ma arrivano senza righe. Dettagli tecnici:</p>
            <p className="break-all font-mono text-[0.62rem] leading-snug text-muted">{diag.join(" | ")}</p>
            <button
              type="button"
              className="aa-chip justify-self-start"
              onClick={() => {
                void navigator.clipboard?.writeText(diag.join("\n")).catch(() => undefined);
              }}
            >
              Copia i dettagli
            </button>
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <div className="grid gap-2">
      <p className="text-sm font-semibold">Trovato in {found.length} {found.length === 1 ? "riga" : "righe"}</p>
      {found.slice(0, 30).map((m, i) => <MatchCard key={i} m={m} comps={comps} userId={userId} onSaved={onSaved} onOpen={onOpen} onEditLanes={onEditLanes} />)}
    </div>
  );
}

function MatchCard({ m, comps, userId, onSaved, onOpen, onEditLanes }: { m: Match; comps: Comp[]; userId: string; onSaved: () => void; onOpen: (r: Req) => void; onEditLanes?: (compId: number) => void }) {
  const [savedIn, setSavedIn] = useState<number | null>(null);
  const head: FitastCell[] = m.table ? m.table.rows[0] : [];
  const row: FitastCell[] = m.table ? m.table.rows[m.index] : (m.line ?? "").split(" ").map((text) => ({ text }));
  const g = head.findIndex((c) => GROUP.test(c.text));
  const mates = m.table && g >= 0 && row[g]?.text ? m.table.rows.filter((r, i) => i > 0 && i !== m.index && r[g]?.text === row[g].text) : [];
  const nums = row.map((c, i) => ({ i, v: Number(c.text.replace(",", ".")), label: head[i]?.text || `${m.table ? "colonna" : "numero"} ${i + 1}` })).filter((x) => isNum(row[x.i]) && Number.isFinite(x.v) && x.v >= 0 && x.v < 2000);
  const [save, setSave] = useState(false);
  return (
    <div className="grid gap-2 rounded-2xl border border-[#e0b15a]/30 bg-[#e0b15a]/[0.06] p-3">
      <button type="button" onClick={() => onOpen(m.req)} className="text-left text-xs font-semibold text-[#e0b15a]">{m.req.label || (m.page.title && !/^view_/i.test(m.page.title) ? m.page.title : "Pagina FITAST")} ›</button>
      {m.table ? (
        <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
          {row.map((cell, i) => (cell.text ? <Pair key={i} k={head[i]?.text || "—"} v={cell.text} /> : null))}
        </div>
      ) : (
        <p className="text-sm font-semibold">{m.line}</p>
      )}
      {mates.length ? (
        <div className="rounded-xl bg-black/20 px-3 py-2">
          <p className="text-xs font-semibold">Con te {/squadr/i.test(head[g].text) ? "in squadra" : "in piazzola"} ({head[g].text} {row[g].text})</p>
          <ul className="mt-1 grid gap-0.5 text-xs text-muted">{mates.slice(0, 12).map((r, i) => <li key={i}>{r.filter((_, k) => k !== g).map((c2) => c2.text).filter(Boolean).slice(0, 3).join(" · ")}</li>)}</ul>
        </div>
      ) : null}
      {savedIn != null ? (
        // salvato: il passo dopo è segnare le piazzole della gara
        <div className="grid gap-2 rounded-xl bg-[#e0b15a]/10 p-3">
          <p className="text-sm font-semibold">Salvato nella gara del calendario.</p>
          {onEditLanes ? <Button onClick={() => onEditLanes(savedIn)}>Modifica le piazzole</Button> : null}
        </div>
      ) : nums.length ? (
        save ? <SaveScore nums={nums} row={row} m={m} comps={comps} userId={userId} onDone={(compId) => { setSave(false); setSavedIn(compId); onSaved(); }} onCancel={() => setSave(false)} /> : <Button className="justify-self-start" onClick={() => setSave(true)}>Porta il punteggio nella mia gara</Button>
      ) : null}
    </div>
  );
}

const isNum = (cell: FitastCell | undefined) => Boolean(cell && /^\d+([.,]\d+)?$/.test(cell.text.trim()));

function Pair({ k, v }: { k: string; v: string }) {
  return (
    <>
      <span className="text-xs text-muted">{k}</span>
      <span className="font-semibold">{v}</span>
    </>
  );
}

/** sceglie la gara del calendario e quali numeri sono punteggio e punti campionato */
/** la categoria (Madonne, Messeri, Pueri, Juniores) scritta nel titolo della classifica o nella riga */
function divisionIn(text: string): Division | "" {
  const t = norm(text);
  if (/\bpuer/.test(t)) return "Pueri";
  if (/\bjunior/.test(t)) return "Juniores";
  if (/\bmadonn|\bmadame|\bdam[ae]\b/.test(t)) return "Madonne";
  if (/\bmesser/.test(t)) return "Messeri";
  return "";
}

function SaveScore({ nums, row, m, comps, userId, onDone, onCancel }: { nums: { i: number; v: number; label: string }[]; row: FitastCell[]; m: Match; comps: Comp[]; userId: string; onDone: (compId: number) => void; onCancel: () => void }) {
  // la gara giusta: stesso codice nell'indirizzo, oppure la stessa data scritta nella pagina
  const guess = useMemo(() => {
    const text = `${m.page.url} ${m.req.label ?? ""} ${m.page.title} ${m.page.lines.slice(0, 40).join(" ")}`;
    const byCode = comps.find((x) => codeOf(x) && new RegExp(`(^|\\D)${codeOf(x)}(\\D|$)`).test(m.page.url));
    if (byCode) return byCode.id;
    const byDate = comps.find((x) => {
      const [y, mo, d] = x.startsOn.split("-");
      return text.includes(`${d}/${mo}/${y}`) || text.includes(`${Number(d)}/${Number(mo)}/${y}`);
    });
    return byDate?.id ?? 0;
  }, [m, comps]);
  const pick = (re: RegExp) => nums.find((x) => re.test(x.label))?.i ?? -1;
  const [compId, setCompId] = useState(guess);
  const [scoreCol, setScoreCol] = useState(() => { const k = pick(/tot|punt|score/i); return k >= 0 ? k : nums[nums.length - 1].i; });
  const [champCol, setChampCol] = useState(() => pick(/camp/i));
  // posizione in classifica: la colonna "Pos."/"Class." o il primo numero della riga (1°, 2°, 3°… = podio)
  const [rankCol, setRankCol] = useState(() => {
    const k = pick(/pos|clas|^cl|rank|ord|°/i);
    if (k >= 0) return k;
    return nums[0] && nums[0].i === 0 && nums[0].v >= 1 && nums[0].v <= 500 ? nums[0].i : -1;
  });
  // categoria per il posto in classifica: quella già segnata nella gara, altrimenti quella della classifica letta
  const [division, setDivision] = useState<Division | "">(() => {
    const prev = comps.find((x) => x.id === guess)?.entries.find((e) => e.userId === userId);
    return divisionOf(prev?.category ?? "") || divisionIn(`${m.req.label ?? ""} ${m.page.title} ${row.map((c) => c.text).join(" ")}`);
  });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const val = (i: number) => (i >= 0 ? Math.round(Number(row[i].text.replace(",", "."))) : null);
  const save = () => {
    const comp = comps.find((x) => x.id === compId);
    if (!comp) return setErr("Scegli la gara del calendario.");
    const old = comp.entries.find((e) => e.userId === userId);
    // piazzole già segnate (dal segnapunti o in Gare): restano, e il totale viene da quelle;
    // dal portale si aggiungono posto, categoria e punti campionato
    const kept = old?.piazzole ?? [];
    const rank = rankCol >= 0 && (val(rankCol) ?? 0) >= 1 ? val(rankCol) : (old?.rank ?? null);
    if (rank != null && !division) {
      setErr("Per il posto in classifica scegli la categoria: Madonne, Messeri, Pueri o Juniores.");
      return;
    }
    setBusy(true);
    setErr("");
    // il nome come lo scrive il portale (due parole o più, senza numeri, non la compagnia): collega il profilo alla classifica
    const fitastName = row.map((c) => c.text.trim()).find((t) => /^[\p{L}' .-]{5,}$/u.test(t) && t.split(/\s+/).length >= 2 && !/arcier|compagni|asd|societ|gruppo|club|sagittar/i.test(t)) ?? "";
    saveEntry({ data: { fitastName, competitionId: comp.id, score: val(scoreCol), championshipPoints: val(champCol), rank, category: rank != null ? division : (old?.category ?? division), laneCount: old?.laneCount ?? null, spot: old?.spot ?? null, targetKind: old?.targetKind ?? "", sagomaMax: old?.sagomaMax ?? null, notes: kept.length ? "Piazzole dal segnapunti, risultato dal portale FITAST" : "Dal portale FITAST", piazzole: kept } })
      .then(() => {
        refreshActivity();
        onDone(comp.id);
      })
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : "Non salvato."))
      .finally(() => setBusy(false));
  };
  return (
    <div className="grid gap-2 rounded-xl bg-black/25 p-3">
      <Field label="Gara del calendario">
        <Select value={String(compId || "")} onChange={(e) => setCompId(Number(e.target.value))}>
          <option value="">Scegli la gara…</option>
          {comps.map((x) => <option key={x.id} value={x.id}>{x.startsOn} · {x.name}</option>)}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Punteggio gara">
          <Select value={String(scoreCol)} onChange={(e) => setScoreCol(Number(e.target.value))}>
            {nums.map((x) => <option key={x.i} value={x.i}>{x.label}: {row[x.i].text}</option>)}
          </Select>
        </Field>
        <Field label="Posizione in classifica">
          <Select value={String(rankCol)} onChange={(e) => setRankCol(Number(e.target.value))}>
            <option value="-1">Non indicata</option>
            {nums.map((x) => <option key={x.i} value={x.i}>{x.label}: {row[x.i].text}</option>)}
          </Select>
        </Field>
        <Field label="Punti campionato">
          <Select value={String(champCol)} onChange={(e) => setChampCol(Number(e.target.value))}>
            <option value="-1">Nessuno</option>
            {nums.map((x) => <option key={x.i} value={x.i}>{x.label}: {row[x.i].text}</option>)}
          </Select>
        </Field>
      </div>
      <div>
        <p className="mb-1 text-[0.68rem] font-semibold uppercase tracking-[0.1em] text-muted">Categoria</p>
        <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Categoria">
          {DIVISIONS.map((name) => (
            <button key={name} type="button" role="radio" aria-checked={division === name} onClick={() => { setDivision(name); setErr(""); }} className={cx("min-h-10 rounded-xl px-1 text-sm font-semibold", division === name ? "bg-primary text-primary-fg" : "border border-line")}>{name}</button>
          ))}
        </div>
      </div>
      {(() => {
        const prev = comps.find((x) => x.id === compId)?.entries.find((e) => e.userId === userId);
        return prev?.piazzole.length ? (
          <p className="text-xs text-muted">In questa gara hai già {prev.piazzole.length} piazzole ({prev.piazzole.reduce((a, l) => a + l.score, 0)} punti): restano, e si aggiungono posto, categoria e punti campionato.</p>
        ) : null;
      })()}
      {err ? <ErrorNote text={err} /> : null}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="ghost" onClick={onCancel}>Annulla</Button>
        <Button onClick={save} disabled={busy}>{busy ? "Salvo…" : "Salva nella gara"}</Button>
      </div>
    </div>
  );
}
