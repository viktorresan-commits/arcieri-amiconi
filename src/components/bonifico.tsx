// Bonifico alla compagnia già compilato. Ogni iscritto vede gli importi della sua compagnia (quota, iscrizione a
// una gara, evento) con beneficiario, IBAN, importo e causale pronti da copiare, e il codice QR dei bonifici.
// Chi guida la compagnia scrive il conto e gli importi e conferma quando il bonifico arriva. L'app non muove denaro.
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Button, Card, ErrorNote, Select, TextInput, cx } from "@/components/kit";
import { causale, cleanIban, epcPayload, euro, GARA_BASE_CENTS, feeOfGara, garaFeeTitle, garaSpend, ibanOk, ibanPretty, parseEuro, payPalLink, payPalUser, revolutLink, revolutUser, type FeeState, type GaraPayRow, type GaraSpendRow } from "@/lib/arcieri/bonifico";
import { closeFee, confirmPaid, declarePaid, garaPays, payBoard, saveBank, saveFee, savePayLinks, setGaraPaid } from "@/lib/arcieri/bonifico.api";
import { BANKS, bankById, copyOrder, playLink, type Bank } from "@/lib/arcieri/banks";
import { nativeFacts, openApp, openAppWhy, openExternal } from "@/lib/arcieri/native";
import { qrMatrix } from "@/lib/arcieri/qr";
import { messageOf, useLoad } from "@/lib/arcieri/use-load";

/** quanto si aspetta la risposta a un salvataggio prima di dirlo e lasciar riprovare */
const SAVE_WAIT_MS = 25_000;

type Board = Awaited<ReturnType<typeof payBoard>>;
type Fee = Board["fees"][number];

// Il riquadro «Quote e iscrizioni» e il pulsante sulla scheda di una gara leggono gli stessi dati: quando uno
// dei due salva, si ricaricano tutti e due.
let boardTick = 0;
const boardSubs = new Set<() => void>();
function bumpBoard() {
  boardTick += 1;
  boardSubs.forEach((fn) => fn());
}
function useBoardTick() {
  return useSyncExternalStore(
    (fn) => {
      boardSubs.add(fn);
      return () => boardSubs.delete(fn);
    },
    () => boardTick,
    () => 0,
  );
}

const itDate = (d: string) => (d ? d.split("-").reverse().join("/") : "");
const STATE: Record<FeeState, { text: string; tone: string }> = {
  "da-pagare": { text: "Da pagare", tone: "bg-[#e07a2f]/25 text-[#f3a46a]" },
  "in-attesa": { text: "In attesa di conferma", tone: "bg-sky-500/20 text-sky-300" },
  pagata: { text: "Pagata", tone: "bg-[#3f8a76]/25 text-[#7cf0a8]" },
};

function Tag({ state }: { state: FeeState }) {
  return <span className={cx("shrink-0 rounded-full px-2.5 py-0.5 text-[0.7rem] font-bold", STATE[state].tone)}>{STATE[state].text}</span>;
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // browser vecchi o senza permesso: il vecchio modo con una casella nascosta
    const el = document.createElement("textarea");
    el.value = text;
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand("copy");
    el.remove();
    return ok;
  }
}

/** una riga con il dato e il pulsante «Copia» (che per un attimo dice «Copiato») */
function CopyRow({ label, shown, value, mono }: { label: string; shown: string; value: string; mono?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <div className="rounded-xl border border-hair bg-black/20 px-3 py-2">
      <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-muted">{label}</p>
      <div className="flex items-center justify-between gap-2">
        <span className={cx("min-w-0 break-words text-sm font-semibold", mono ? "font-mono tracking-wide" : "")}>{shown}</span>
        <button
          type="button"
          onClick={() => {
            void copyText(value).then((ok) => {
              setDone(ok);
              if (ok) window.setTimeout(() => setDone(false), 1600);
            });
          }}
          aria-label={`Copia ${label.toLowerCase()}`}
          className={cx("min-h-9 shrink-0 rounded-full px-3 text-xs font-bold", done ? "bg-[#3f8a76]/30 text-[#7cf0a8]" : "bg-accent text-accent-fg")}
        >
          {done ? "Copiato" : "Copia"}
        </button>
      </div>
    </div>
  );
}

/** il codice QR dei bonifici: nero su bianco con il suo bordo, come lo vogliono i lettori */
function PayQr({ text }: { text: string }) {
  const m = useMemo(() => qrMatrix(text), [text]);
  if (!m) return null;
  const n = m.length;
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  return (
    <svg viewBox={`0 0 ${n + 8} ${n + 8}`} role="img" aria-label="Codice QR del bonifico" shapeRendering="crispEdges" className="mx-auto h-44 w-44 rounded-lg bg-white">
      <path d={d} fill="#000" />
    </svg>
  );
}

const BANK_KEY = "aa-banca";
function savedBank() {
  try {
    return localStorage.getItem(BANK_KEY) ?? "";
  } catch {
    return "";
  }
}

type TransferData = { holder: string; iban: string; amount: string; text: string };

/**
 * Copia i dati del bonifico (l'IBAN per ultimo, pronto da incollare) e apre l'app della banca. Torna il testo da
 * mostrare sotto il pulsante: cosa è stato copiato e, se la banca non è partita da sola, perché.
 */
async function copyAndOpen({ holder, iban, amount, text }: TransferData, bank: Bank | null): Promise<string> {
  let copied = false;
  // uno dopo l'altro: dove la tastiera tiene la cronologia degli appunti ci restano tutti e quattro
  for (const piece of copyOrder({ holder, iban, amount, text })) {
    copied = await copyText(piece);
    await new Promise((r) => window.setTimeout(r, 140));
  }
  const how = bank ? await openApp(bank.pkg, playLink(bank.pkg)).catch(() => null) : null;
  // con un'app installata vecchia lo si dice chiaro, con il numero di versione che c'è sul telefono
  let oldApp = "";
  if (bank && how !== "aperta" && openAppWhy.includes("APK installato")) {
    const facts = await nativeFacts().catch(() => "");
    oldApp = ` Sul telefono c'è la versione ${facts.match(/versione=([^/ ]+)/)?.[1] ?? "vecchia"} dell'app Arcieri Amiconi, che non sa aprire la banca: serve l'ultima (Profilo › Scarica APK, poi installa il file appena scaricato, non uno vecchio rimasto nei Download).`;
  }
  if (bank && how !== "aperta") {
    // perché non è partita: nei registri del server, per capirlo senza chiedere schermate
    void nativeFacts().then((facts) => {
      try {
        const body = JSON.stringify({ kind: "banca", url: location.pathname, ua: navigator.userAgent, errs: [], extra: `${bank.pkg} esito=${how} motivo=${openAppWhy} ${facts}`.slice(0, 900) });
        if (navigator.sendBeacon) navigator.sendBeacon("/api/errore", body);
        else void fetch("/api/errore", { method: "POST", body, keepalive: true });
      } catch {
        /* la segnalazione non deve rompere niente */
      }
    });
  }
  return (
      (copied ? "IBAN copiato: incollalo nel nuovo bonifico. Importo, causale e beneficiario li trovi negli appunti della tastiera, se il telefono li conserva; altrimenti copiali uno alla volta da qui." : "Non sono riuscito a copiare: usa i pulsanti «Copia» qui sopra.") +
        (how === "pagina" || how === "tentata" ? ` Se invece della banca compare Play Store, tocca «Apri».${oldApp || (openAppWhy ? ` (Avvio diretto non riuscito: ${openAppWhy}.)` : "")}` : "")
  );
}

/**
 * «Paga subito»: copia i dati del bonifico (l'IBAN per ultimo, pronto da incollare) e apre l'app della banca
 * scelta, che il telefono ricorda. L'app della banca si apre soltanto: i dati si incollano a mano.
 */
function PayNow({ holder, iban, amount, text }: { holder: string; iban: string; amount: string; text: string }) {
  const [bankId, setBankId] = useState(savedBank);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const bank = bankById(bankId);
  const go = async () => {
    setBusy(true);
    setNote("");
    setNote(await copyAndOpen({ holder, iban, amount, text }, bank));
    setBusy(false);
  };
  return (
    <div className="grid gap-2 rounded-xl border border-hair bg-black/20 px-3 py-2">
      <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-muted">Paga subito dalla tua banca</p>
      <Select
        value={bankId}
        aria-label="La tua banca"
        onChange={(e) => {
          setBankId(e.target.value);
          try {
            localStorage.setItem(BANK_KEY, e.target.value);
          } catch {
            /* telefono senza archivio: la scelta vale per questa volta */
          }
        }}
      >
        <option value="">Scegli la tua banca…</option>
        {BANKS.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
        <option value="altra">Un'altra banca</option>
      </Select>
      <Button disabled={busy || !bankId} onClick={() => void go()}>
        {bank ? `Copia i dati e apri ${(bank.name.split(" · ")[1] ?? bank.name.split(" (")[0])}` : "Copia i dati"}
      </Button>
      {note ? <p role="status" className="text-xs text-muted">{note}</p> : <p className="text-xs text-muted">Si apre l'app della banca; i dati non si compilano da soli: li incolli tu.</p>}
    </div>
  );
}

/** la scheda del bonifico di un importo, per l'arciere */
function Transfer({ fee, board, busy, onDeclare }: { fee: Fee; board: Board; busy: boolean; onDeclare: (on: boolean) => void }) {
  const bank = board.bank;
  if (!bank) return <p className="text-sm text-muted">La compagnia non ha ancora scritto il suo conto: chiedi al presidente.</p>;
  const text = causale(fee.title, board.myName);
  return (
    <div className="grid gap-2 pt-2">
      <CopyRow label="Beneficiario" shown={bank.holder} value={bank.holder} />
      <CopyRow label="IBAN" shown={ibanPretty(bank.iban)} value={cleanIban(bank.iban)} mono />
      <CopyRow label="Importo" shown={`€ ${euro(fee.cents)}`} value={euro(fee.cents)} />
      <CopyRow label="Causale" shown={text} value={text} />
      <PayNow holder={bank.holder} iban={cleanIban(bank.iban)} amount={euro(fee.cents)} text={text} />
      <PayLinks board={board} cents={fee.cents} />
      <div className="rounded-xl border border-hair bg-black/20 px-3 py-2 text-center">
        <p className="pb-2 text-[0.65rem] font-semibold uppercase tracking-wide text-muted">Oppure inquadralo con la app della banca</p>
        <PayQr text={epcPayload({ holder: bank.holder, iban: bank.iban, cents: fee.cents, text })} />
        <p className="pt-1.5 text-xs text-muted">Codice standard europeo dei bonifici: non tutte le banche lo leggono.</p>
      </div>
      {fee.state === "pagata" ? (
        <p className="text-center text-sm font-semibold text-[#7cf0a8]">La compagnia ha confermato il pagamento.</p>
      ) : fee.state === "in-attesa" ? (
        <Button variant="ghost" disabled={busy} onClick={() => onDeclare(false)}>
          Non l'ho ancora fatto
        </Button>
      ) : (
        <Button disabled={busy} onClick={() => onDeclare(true)}>
          Ho fatto il bonifico
        </Button>
      )}
      <p className="text-center text-xs text-muted">L'app prepara solo i dati: il bonifico lo fai tu dalla tua banca, e la compagnia lo conferma quando arriva.</p>
    </div>
  );
}

/** conto della compagnia, importi e conferme: per il presidente e l'admin della compagnia */
function Manage({ board, busy, run }: { board: Board; busy: boolean; run: (work: () => Promise<unknown>, done?: string) => Promise<boolean> }) {
  const [holder, setHolder] = useState(board.bank?.holder ?? "");
  const [iban, setIban] = useState(board.bank ? ibanPretty(board.bank.iban) : "");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [paypal, setPaypal] = useState(board.links.paypal ? `paypal.me/${board.links.paypal}` : "");
  const [revolut, setRevolut] = useState(board.links.revolut ? `revolut.me/${board.links.revolut}` : "");
  const ibanBad = iban.trim() !== "" && !ibanOk(iban);
  const cents = parseEuro(amount);
  return (
    <div className="grid gap-3 border-t border-white/[0.08] pt-3">
      <div className="grid gap-1.5">
        <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-muted">Conto della compagnia</p>
        <TextInput value={holder} onChange={(e) => setHolder(e.target.value)} placeholder="Intestatario (es. A.S.D. Compagnia Arcieri…)" aria-label="Intestatario del conto" maxLength={70} />
        <TextInput value={iban} onChange={(e) => setIban(e.target.value)} placeholder="IBAN" aria-label="IBAN della compagnia" autoCapitalize="characters" autoComplete="off" spellCheck={false} className="font-mono" maxLength={42} />
        {ibanBad ? <p className="text-xs text-danger">Questo IBAN non è scritto giusto: controlla lettere e cifre.</p> : null}
        <p className="text-xs text-muted">Lo vedono solo gli iscritti alla compagnia.</p>
        <Button variant="primary" disabled={busy || ibanBad || !holder.trim() || !iban.trim()} onClick={() => void run(() => saveBank({ data: { holder, iban } }), "Conto salvato: ora gli iscritti trovano «Paga con bonifico».")}>
          {busy ? "Salvo…" : "Salva il conto"}
        </Button>
      </div>
      <div className="grid gap-1.5">
        <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-muted">PayPal e Revolut (facoltativi)</p>
        <TextInput value={paypal} onChange={(e) => setPaypal(e.target.value)} placeholder="paypal.me/NomeDellaCompagnia" aria-label="Link PayPal.Me della compagnia" autoCapitalize="none" autoComplete="off" spellCheck={false} maxLength={120} />
        {paypal.trim() && !payPalUser(paypal) ? <p className="text-xs text-danger">Deve essere come paypal.me/NomeDellaCompagnia.</p> : null}
        <TextInput value={revolut} onChange={(e) => setRevolut(e.target.value)} placeholder="revolut.me/nomedellacompagnia" aria-label="Link Revolut.me della compagnia" autoCapitalize="none" autoComplete="off" spellCheck={false} maxLength={120} />
        {revolut.trim() && !revolutUser(revolut) ? <p className="text-xs text-danger">Deve essere come revolut.me/nomedellacompagnia.</p> : null}
        <p className="text-xs text-muted">Se li scrivi, sulle gare compare «Paga con PayPal» o «Paga con Revolut». Il conto lo apre la compagnia: l'app porta solo al link.</p>
        <Button variant="ghost" disabled={busy || Boolean(paypal.trim() && !payPalUser(paypal)) || Boolean(revolut.trim() && !revolutUser(revolut))} onClick={() => void run(() => savePayLinks({ data: { paypal, revolut } }), "Link salvati")}>
          Salva i link
        </Button>
      </div>
      {board.fees.length ? (
        <div className="grid gap-1.5">
          <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-muted">Chi ha pagato</p>
          {board.fees.map((f) => {
            const paid = f.people.filter((p) => p.state === "pagata").length;
            const waiting = f.people.filter((p) => p.state === "in-attesa").length;
            const isOpen = open === f.id;
            return (
              <div key={f.id} className="rounded-xl border border-hair bg-black/20">
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : f.id)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left">
                  <span className="min-w-0">
                    <b className="block truncate text-sm">{f.title}</b>
                    <span className="text-xs text-muted">
                      € {euro(f.cents)} · {paid} di {f.people.length} pagate{waiting ? ` · ${waiting} da confermare` : ""}
                    </span>
                  </span>
                  <span aria-hidden className="text-muted">{isOpen ? "▴" : "▾"}</span>
                </button>
                {isOpen ? (
                  <div className="grid gap-0 border-t border-white/[0.06] px-3 pb-2">
                    {f.people.map((p, i) => (
                      <div key={p.userId} className={cx("flex items-center justify-between gap-2 py-2", i ? "border-t border-white/[0.06]" : "")}>
                        <span className="min-w-0">
                          <b className="block truncate text-sm">{p.name}</b>
                          <span className="text-xs text-muted">{p.state === "pagata" ? `confermata il ${itDate(p.confirmedOn)}` : p.state === "in-attesa" ? `dice di aver pagato il ${itDate(p.declaredOn)}` : "non ancora"}</span>
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          aria-pressed={p.state === "pagata"}
                          onClick={() => void run(() => confirmPaid({ data: { feeId: f.id, userId: p.userId, on: p.state !== "pagata" } }))}
                          className={cx("min-h-9 shrink-0 rounded-full px-3 text-xs font-bold disabled:opacity-60", p.state === "pagata" ? "bg-[#3f8a76]/30 text-[#7cf0a8]" : p.state === "in-attesa" ? "bg-accent text-accent-fg" : "border border-hair bg-white/5 text-muted")}
                        >
                          {p.state === "pagata" ? "Pagata" : p.state === "in-attesa" ? "Conferma" : "Segna pagata"}
                        </button>
                      </div>
                    ))}
                    <Button variant="ghost" disabled={busy} onClick={() => void run(() => closeFee({ data: { id: f.id } }))}>
                      Chiudi questo importo
                    </Button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
      <div className="grid gap-1.5">
        <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-muted">Nuovo importo</p>
        <TextInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Per cosa (es. Iscrizione Torneo di primavera)" aria-label="Per cosa è l'importo" maxLength={80} />
        <div className="flex gap-2">
          <TextInput value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="€" aria-label="Importo in euro" className="!w-24" />
          <TextInput type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} aria-label="Da pagare entro (facoltativo)" className="min-w-0 flex-1" />
        </div>
        <Button
          disabled={busy || title.trim().length < 3 || cents == null}
          onClick={() =>
            void run(() => saveFee({ data: { title, cents, dueOn } })).then((ok) => {
              if (!ok) return;
              setTitle("");
              setAmount("");
              setDueOn("");
            })
          }
        >
          Aggiungi
        </Button>
      </div>
    </div>
  );
}

/** Nella pagina della compagnia: gli importi da versare con il bonifico già compilato. */
/** i dati dei bonifici della propria compagnia, e come salvare ricaricandoli ovunque siano in vista */
function usePayBoard() {
  const tick = useBoardTick();
  const { data, error } = useLoad(`bonifici-${tick}`, () => payBoard());
  const [last, setLast] = useState<Board | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [ok, setOk] = useState("");
  // mentre si ricarica dopo un salvataggio resta in vista l'ultima risposta
  if (data && data !== last) setLast(data);

  async function run(work: () => Promise<unknown>, done = "") {
    setNote("");
    setOk("");
    setBusy(true);
    let timer = 0;
    try {
      // un server che non risponde non deve lasciare i pulsanti spenti per sempre: dopo un po' si dice e si può riprovare
      await Promise.race([
        work(),
        new Promise<never>((_, reject) => {
          timer = window.setTimeout(() => reject(new Error("Il server non ha risposto in tempo: controlla la rete e riprova.")), SAVE_WAIT_MS);
        }),
      ]);
      bumpBoard();
      setOk(done);
      return true;
    } catch (e) {
      setNote(messageOf(e));
      return false;
    } finally {
      window.clearTimeout(timer);
      setBusy(false);
    }
  }

  return { b: data ?? last, error, busy, note, ok, run };
}

/**
 * «Paga con PayPal» e «Paga con Revolut», se la compagnia ha scritto i suoi link: si apre l'app con il
 * destinatario già scelto (con PayPal anche la cifra; con Revolut la cifra si copia e si scrive lì).
 */
function PayLinks({ board, cents, onLeave }: { board: Board; cents: number; onLeave?: () => void }) {
  const [note, setNote] = useState("");
  const { paypal, revolut } = board.links;
  if (!paypal && !revolut) return null;
  return (
    <div className="grid gap-2">
      <div className={cx("grid gap-2", paypal && revolut ? "grid-cols-2" : "")}>
        {paypal ? (
          <button
            type="button"
            onClick={() => {
              onLeave?.();
              void openExternal(payPalLink(paypal, cents));
            }}
            className="min-h-12 rounded-2xl bg-[#ffc439] px-3 text-sm font-bold text-[#142c8e]"
          >
            Paga con PayPal
          </button>
        ) : null}
        {revolut ? (
          <button
            type="button"
            onClick={() => {
              void copyText(euro(cents)).then((ok) => setNote(ok ? `Cifra copiata (€ ${euro(cents)}): scrivila o incollala in Revolut.` : `In Revolut scrivi € ${euro(cents)}.`));
              onLeave?.();
              void openExternal(revolutLink(revolut));
            }}
            className="min-h-12 rounded-2xl bg-white px-3 text-sm font-bold text-black"
          >
            Paga con Revolut
          </button>
        ) : null}
      </div>
      {note ? <p role="status" className="text-xs text-muted">{note}</p> : null}
    </div>
  );
}

/**
 * Sulla scheda di una gara: l'iscrizione, nel modo più semplice. L'arciere dice «Già pagata» e non se ne parla
 * più (finisce fra le spese in Acquisti), oppure «Paga ora» e trova il bonifico alla compagnia già compilato.
 * La cifra è la quota base, o quella che la compagnia ha scritto per la gara; si può cambiare.
 */
export function GaraPay({ compId, name, startsOn }: { compId: number; name: string; startsOn: string }) {
  const { b, busy, note, run } = usePayBoard();
  const tick = useBoardTick();
  const loaded = useLoad(`gare-pagate-${tick}`, () => garaPays());
  const [lastPays, setLastPays] = useState<GaraPayRow[] | null>(null);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState<string | null>(null);
  // «Paga ora» in un tocco con la banca già scelta: si copia, si apre la banca, e al ritorno si chiede com'è andata
  const [away, setAway] = useState(false);
  const [ask, setAsk] = useState(false);
  const [quickNote, setQuickNote] = useState("");
  useEffect(() => {
    if (!away) return;
    const back = () => {
      if (document.visibilityState !== "visible") return;
      setAway(false);
      setAsk(true);
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [away]);
  if (loaded.data && loaded.data.pays !== lastPays) setLastPays(loaded.data.pays);
  const pays = loaded.data?.pays ?? lastPays;
  // finché non si sa se è già pagata non si mostra niente: una gara pagata non deve ricomparire nemmeno per un attimo
  if (!compId || !pays || pays.some((p) => p.competitionId === compId)) return null;
  const linked = b ? feeOfGara<Fee>(b.fees, compId) : null;
  const base = linked?.cents ?? GARA_BASE_CENTS;
  const cents = amount == null ? base : parseEuro(amount);
  const paid = () => void run(() => setGaraPaid({ data: { competitionId: compId, cents: cents ?? base, on: true, title: name, day: startsOn } }));
  const quick = b?.bank ? bankById(savedBank()) : null;
  const payQuick = async () => {
    if (!quick || !b?.bank) return;
    setOpen(true);
    setAsk(false);
    setAway(true);
    setQuickNote(await copyAndOpen({ holder: b.bank.holder, iban: cleanIban(b.bank.iban), amount: euro(cents ?? base), text: causale(garaFeeTitle(name, startsOn), b.myName) }, quick));
  };
  return (
    <div className="grid gap-2 rounded-2xl border border-hair bg-black/15 p-3">
      {ask ? (
        <div role="status" className="grid gap-2 rounded-xl border border-accent/50 bg-accent/10 p-3">
          <p className="text-sm font-semibold">Hai pagato?</p>
          <div className="grid grid-cols-2 gap-2">
            <Button disabled={busy} onClick={paid}>
              Sì, è pagata
            </Button>
            <Button variant="ghost" onClick={() => setAsk(false)}>
              Non ancora
            </Button>
          </div>
        </div>
      ) : null}
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0">
          <b className="block text-sm">Iscrizione</b>
          <span className="text-xs text-muted">Da pagare alla compagnia</span>
        </span>
        {amount == null ? (
          <button type="button" onClick={() => setAmount(euro(base))} aria-label="Cambia la cifra dell'iscrizione" className="min-h-9 shrink-0 rounded-full border border-hair px-3 text-sm font-bold tabular-nums">
            € {euro(base)}
          </button>
        ) : (
          <TextInput value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" aria-label="Cifra dell'iscrizione in euro" className="!w-24 text-right" />
        )}
      </div>
      {amount != null && cents == null ? <p className="text-xs text-danger">Scrivi la cifra in euro, per esempio 10 oppure 12,50.</p> : null}
      {open ? (
        b?.bank ? (
          <Transfer fee={{ ...(linked ?? {}), title: garaFeeTitle(name, startsOn), cents: cents ?? base, state: "da-pagare" } as Fee} board={b} busy={busy} onDeclare={paid} />
        ) : (
          <p className="text-sm text-muted">La tua compagnia non ha ancora scritto il conto per i bonifici: chiedi al presidente. Se paghi in un altro modo, tocca «Già pagata».</p>
        )
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={busy || cents == null} onClick={paid} className="min-h-12 rounded-2xl border border-hair text-sm font-bold disabled:opacity-60">
          Già pagata
        </button>
        <button type="button" aria-expanded={open} disabled={cents == null} onClick={() => (open ? setOpen(false) : quick ? void payQuick() : setOpen(true))} className={cx("min-h-12 rounded-2xl text-sm font-bold disabled:opacity-60", open ? "border border-hair text-muted" : "bg-accent text-accent-fg")}>
          {open ? "Chiudi" : quick ? `Paga ora con ${quick.name.split(" · ")[1] ?? quick.name.split(" (")[0]}` : "Paga ora"}
        </button>
      </div>
      {quickNote ? <p className="text-xs text-muted">{quickNote}</p> : null}
      {b && cents != null ? (
        <PayLinks
          board={b}
          cents={cents}
          onLeave={() => {
            setAsk(false);
            setAway(true);
          }}
        />
      ) : null}
      {note ? <ErrorNote text={note} /> : null}
    </div>
  );
}

const itDay = (d: string) => (d ? d.split("-").reverse().join("/") : "");

/**
 * In Acquisti: le spese per le gare. Quelle segnate pagate col loro importo, e quelle già fatte a cui si è
 * partecipato (alla quota base finché non si scrive la cifra vera). Toccando una riga si corregge o si toglie.
 */
export function GaraSpendCard({ comps, today }: { comps: readonly { id: number; name: string; startsOn: string; took: boolean }[]; today: string }) {
  const tick = useBoardTick();
  const loaded = useLoad(`gare-pagate-${tick}`, () => garaPays());
  const [edit, setEdit] = useState<number | null>(null);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  if (!loaded.data) return null;
  const rows = garaSpend(comps, loaded.data.pays, today);
  if (!rows.length) return null;
  const year = today.slice(0, 4);
  const total = rows.filter((r) => r.day.startsWith(year)).reduce((t, r) => t + r.cents, 0);
  const save = (r: GaraSpendRow, on: boolean, cents: number) => {
    setBusy(true);
    setNote("");
    void setGaraPaid({ data: { competitionId: r.competitionId, cents, on, title: r.name, day: r.day } })
      .then(() => {
        setEdit(null);
        bumpBoard();
      })
      .catch((e: unknown) => setNote(messageOf(e)))
      .finally(() => setBusy(false));
  };
  return (
    <Card className="grid gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-display text-2xl">Gare</h2>
        <span className="text-sm text-muted">
          nel {year}: <b className="text-fg tabular-nums">€ {euro(total)}</b>
        </span>
      </div>
      <p className="text-sm text-muted">Le iscrizioni che hai segnato pagate e le gare che hai fatto. Tocca una riga per correggere la cifra.</p>
      {rows.map((r) => {
        const isEdit = edit === r.competitionId;
        const cents = parseEuro(amount);
        return (
          <div key={r.competitionId} className="rounded-xl border border-hair bg-black/15 px-3 py-2">
            <button
              type="button"
              aria-expanded={isEdit}
              onClick={() => {
                setEdit(isEdit ? null : r.competitionId);
                setAmount(euro(r.cents));
              }}
              className="flex w-full items-center justify-between gap-2 text-left"
            >
              <span className="min-w-0">
                <b className="block truncate text-sm">{r.name}</b>
                <span className="text-xs text-muted">
                  {itDay(r.day)} · {r.marked ? "iscrizione pagata" : "gara fatta · quota base"}
                </span>
              </span>
              <b className="shrink-0 text-sm tabular-nums">€ {euro(r.cents)}</b>
            </button>
            {isEdit ? (
              <div className="mt-2 flex gap-2">
                <TextInput value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" aria-label={`Cifra pagata per ${r.name}`} className="!w-24" />
                <Button className="min-w-0 flex-1" disabled={busy || cents == null} onClick={() => save(r, true, cents ?? r.cents)}>
                  Salva
                </Button>
                {r.marked ? (
                  <Button variant="ghost" disabled={busy} onClick={() => save(r, false, 0)}>
                    Togli
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
      {note ? <ErrorNote text={note} /> : null}
    </Card>
  );
}

export function PayCard() {
  const { b, error, busy, note, ok, run } = usePayBoard();
  const [openFee, setOpenFee] = useState<number | null>(null);
  const [manage, setManage] = useState(false);

  if (!b) return error ? <ErrorNote text={error} /> : null;
  // chi non guida la compagnia non vede niente finché non c'è qualcosa da pagare
  // le iscrizioni alle gare si pagano dalla scheda della gara: qui restano gli altri importi (quota, eventi)
  const fees = b.fees.filter((f) => f.competitionId == null);
  if (!b.canManage && (!b.bank || !fees.length)) return null;
  return (
    <Card className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-lg leading-tight">Quote e iscrizioni</h3>
        {b.canManage ? (
          <button type="button" aria-expanded={manage} onClick={() => setManage(!manage)} className="min-h-9 rounded-full border border-hair px-3 text-xs font-bold">
            {manage ? "Chiudi" : "Gestisci"}
          </button>
        ) : null}
      </div>
      {b.canManage && !b.bank ? (
        b.fees.length ? (
          // importi già scritti ma senza conto: nessuno vede «Paga con bonifico», e chi gestisce deve saperlo
          <div role="alert" className="grid gap-2 rounded-xl border border-[#e07a2f]/50 bg-[#e07a2f]/15 px-3 py-2">
            <p className="text-sm font-semibold text-[#f3a46a]">Manca il conto della compagnia: gli iscritti non possono ancora pagare.</p>
            <p className="text-xs text-muted">Finché non salvi intestatario e IBAN, «Paga con bonifico» resta nascosto a tutti.</p>
            {manage ? null : (
              <Button variant="primary" onClick={() => setManage(true)}>
                Scrivi il conto
              </Button>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted">Scrivi il conto della compagnia e gli importi: ogni iscritto troverà il bonifico già compilato.</p>
        )
      ) : null}
      {!fees.length && b.bank ? <p className="text-sm text-muted">Nessun importo aperto.</p> : null}
      {b.bank
        ? fees.map((f) => {
            const isOpen = openFee === f.id;
            return (
              <div key={f.id} className="rounded-xl border border-hair bg-black/15 px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0">
                    <b className="block truncate text-sm">{f.title}</b>
                    <span className="text-xs text-muted">
                      € {euro(f.cents)}
                      {f.dueOn ? ` · entro il ${itDate(f.dueOn)}` : ""}
                    </span>
                  </span>
                  <Tag state={f.state} />
                </div>
                {isOpen ? (
                  <Transfer fee={f} board={b} busy={busy} onDeclare={(on) => void run(() => declarePaid({ data: { feeId: f.id, on } }))} />
                ) : null}
                <button type="button" aria-expanded={isOpen} onClick={() => setOpenFee(isOpen ? null : f.id)} className={cx("mt-2 min-h-10 w-full rounded-xl text-sm font-bold", isOpen || f.state !== "da-pagare" ? "border border-hair text-muted" : "bg-accent text-accent-fg")}>
                  {isOpen ? "Chiudi" : f.state === "da-pagare" ? "Paga con bonifico" : "Rivedi i dati"}
                </button>
              </div>
            );
          })
        : null}
      {note ? <ErrorNote text={note} /> : null}
      {ok && !note ? (
        <p role="status" className="rounded-xl border border-[#3f8a76]/50 bg-[#3f8a76]/15 px-3 py-2 text-sm font-semibold text-[#7cf0a8]">
          {ok}
        </p>
      ) : null}
      {b.canManage && manage ? <Manage key={b.bank?.iban ?? "nuovo"} board={b} busy={busy} run={run} /> : null}
    </Card>
  );
}
