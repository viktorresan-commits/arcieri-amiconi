/**
 * Bonifico alla compagnia già compilato: l'app prepara beneficiario, IBAN, importo e causale; il pagamento lo fa
 * sempre l'arciere nella app della sua banca. Qui solo i conti puri (controlli e testi), senza dipendenze.
 */

/** lunghezza dell'IBAN per paese (quelli che possono capitare a una compagnia italiana o di confine) */
const IBAN_LEN: Record<string, number> = { IT: 27, SM: 27, VA: 22, CH: 21, AT: 20, DE: 22, FR: 27, SI: 19, HR: 21, ES: 24, NL: 18, BE: 16, LU: 20, PT: 25, GB: 22, IE: 22, MT: 31 };

export function cleanIban(raw: unknown): string {
  return String(raw ?? "").replace(/\s+/g, "").toUpperCase();
}

/** IBAN scritto giusto: caratteri, lunghezza del paese e cifre di controllo (resto 1 dividendo per 97) */
export function ibanOk(raw: unknown): boolean {
  const iban = cleanIban(raw);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  const want = IBAN_LEN[iban.slice(0, 2)];
  if (want ? iban.length !== want : iban.length < 15 || iban.length > 34) return false;
  const moved = iban.slice(4) + iban.slice(0, 4);
  let rest = 0;
  for (const ch of moved) {
    const v = ch >= "A" ? ch.charCodeAt(0) - 55 : Number(ch);
    rest = (v > 9 ? rest * 100 + v : rest * 10 + v) % 97;
  }
  return rest === 1;
}

export function ibanPretty(raw: unknown): string {
  return cleanIban(raw).replace(/(.{4})/g, "$1 ").trim();
}

/** solo i caratteri che i bonifici accettano dappertutto (lettere senza accenti, cifre e pochi segni) */
function sepa(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9 /\-?:().,'+]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** causale: «titolo - nome», al più 140 caratteri; se è lunga si accorcia il titolo, mai il nome */
export function causale(title: string, name: string): string {
  const who = sepa(name).slice(0, 60);
  const tail = who ? ` - ${who}` : "";
  return sepa(title).slice(0, 140 - tail.length).trim() + tail;
}

export function euro(cents: number): string {
  return (Math.round(cents) / 100).toFixed(2).replace(".", ",");
}

/** importo scritto a mano in centesimi; null se non è un importo tra 0,01 e 9.999,99 € */
export function parseEuro(raw: unknown): number | null {
  const s = String(raw ?? "").replace(/[€\s]/g, "").replace(",", ".");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) return null;
  const cents = Math.round(Number(s) * 100);
  return cents >= 1 && cents <= 999_999 ? cents : null;
}

/**
 * Testo del codice QR dei bonifici (standard europeo EPC, versione 002): le app bancarie che lo leggono compilano
 * da sole beneficiario, IBAN, importo e causale.
 */
export function epcPayload(p: { holder: string; iban: string; cents: number; text: string }): string {
  return ["BCD", "002", "1", "SCT", "", sepa(p.holder).slice(0, 70), cleanIban(p.iban), `EUR${(Math.round(p.cents) / 100).toFixed(2)}`, "", "", sepa(p.text).slice(0, 140)].join("\n");
}

export type FeeState = "da-pagare" | "in-attesa" | "pagata";
/** pagata solo quando chi guida la compagnia l'ha confermata: l'app non vede il conto */
export function feeState(p: { declaredAt: string | null; confirmedAt: string | null } | null | undefined): FeeState {
  if (p?.confirmedAt) return "pagata";
  return p?.declaredAt ? "in-attesa" : "da-pagare";
}

/** il titolo dell'importo d'iscrizione a una gara: «Iscrizione <gara> GG/MM», al più 80 caratteri */
export function garaFeeTitle(name: string, startsOn: string): string {
  const m = String(startsOn ?? "").match(/^\d{4}-(\d{2})-(\d{2})/);
  const day = m ? ` ${m[2]}/${m[1]}` : "";
  const head = "Iscrizione ";
  return head + String(name ?? "").replace(/\s+/g, " ").trim().slice(0, 80 - head.length - day.length).trim() + day;
}

/** l'importo collegato a una gara del calendario (uno solo aperto per gara) */
export function feeOfGara<T extends { competitionId: number | null }>(fees: readonly T[], competitionId: number): T | null {
  if (!(competitionId > 0)) return null;
  return fees.find((f) => f.competitionId === competitionId) ?? null;
}

/** la quota d'iscrizione a una gara quando nessuno ne ha scritta un'altra */
export const GARA_BASE_CENTS = 1000;

export type GaraPayRow = { competitionId: number; cents: number; title: string; day: string };
export type GaraSpendRow = { competitionId: number; name: string; day: string; cents: number; /** segnata pagata dall'arciere (altrimenti: gara fatta, quota base) */ marked: boolean };

/**
 * Le spese per le gare, dalla più recente: quelle che l'arciere ha segnato pagate (col loro importo, anche se la
 * gara non è più in calendario) e quelle già fatte a cui ha partecipato senza segnare niente (quota base).
 */
export function garaSpend(comps: readonly { id: number; name: string; startsOn: string; took: boolean }[], pays: readonly GaraPayRow[], today: string): GaraSpendRow[] {
  const paid = new Map(pays.map((p) => [p.competitionId, p]));
  const rows: GaraSpendRow[] = pays.map((p) => {
    const comp = comps.find((c) => c.id === p.competitionId);
    return { competitionId: p.competitionId, name: comp?.name || p.title, day: comp?.startsOn || p.day, cents: p.cents, marked: true };
  });
  for (const c of comps) if (!paid.has(c.id) && c.took && c.startsOn < today) rows.push({ competitionId: c.id, name: c.name, day: c.startsOn, cents: GARA_BASE_CENTS, marked: false });
  return rows.sort((a, b) => b.day.localeCompare(a.day) || b.competitionId - a.competitionId);
}

/** da un indirizzo o da un nome scritto a mano tiene solo il nome, se l'indirizzo è di uno dei siti ammessi */
function linkUser(raw: unknown, hosts: RegExp, ok: RegExp): string {
  let s = String(raw ?? "").trim().replace(/^@/, "");
  if (/[/.]/.test(s)) {
    const m = s.replace(/^https?:\/\//i, "").replace(/^www\./i, "").match(hosts);
    if (!m) return "";
    s = m[1];
  }
  return ok.test(s) ? s : "";
}

/** il nome PayPal.Me della compagnia (lettere e cifre, al più 20), da un link o scritto a mano; vuoto se non va */
export function payPalUser(raw: unknown): string {
  return linkUser(raw, /^(?:paypal\.me|paypal\.com\/paypalme)\/([^/?#]+)/i, /^[A-Za-z0-9]{1,20}$/);
}
/** il link PayPal.Me con la cifra già scritta */
export function payPalLink(user: string, cents: number): string {
  const amount = cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
  return `https://paypal.me/${user}/${amount}EUR`;
}
/** il nome Revolut.me della compagnia, da un link o scritto a mano; vuoto se non va */
export function revolutUser(raw: unknown): string {
  return linkUser(raw, /^revolut\.me\/([^/?#]+)/i, /^[A-Za-z0-9_.-]{3,30}$/);
}
/** il link Revolut.me (la cifra si scrive nell'app di Revolut) */
export function revolutLink(user: string): string {
  return `https://revolut.me/${user}`;
}
