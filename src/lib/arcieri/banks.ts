/**
 * Le app delle banche più diffuse in Italia, per «Apri la mia banca» dalla scheda del bonifico. Il nome del
 * pacchetto Android è quello della pagina della app su Google Play (controllati uno per uno a dicembre 2026).
 * L'app della banca si apre soltanto: nessuna banca accetta i dati del bonifico da un'altra app.
 * Chi aggiunge una banca qui deve aggiungerla anche all'elenco <queries> in .github/workflows/apk.yml
 * (lo controlla banks.test.ts), altrimenti Android non la lascia aprire.
 */
export type Bank = { id: string; name: string; pkg: string };

export const BANKS: readonly Bank[] = [
  { id: "intesa", name: "Intesa Sanpaolo", pkg: "com.latuabancaperandroid" },
  { id: "unicredit", name: "UniCredit", pkg: "com.unicredit" },
  { id: "poste", name: "Poste Italiane (BancoPosta, Postepay)", pkg: "com.posteitaliane.spim" },
  { id: "bcc", name: "BCC · RelaxBanking", pkg: "it.relaxbanking" },
  { id: "inbank", name: "BCC e Casse Rurali · Inbank", pkg: "it.phoenixspa.inbank" },
  { id: "bper", name: "BPER Banca", pkg: "it.gruppobper.ams.android.bper" },
  { id: "mps", name: "Monte dei Paschi di Siena", pkg: "it.copergmps.rt.pf.android.sp.bmps" },
  { id: "fineco", name: "Fineco", pkg: "com.fineco.it" },
  { id: "bpm", name: "Banco BPM", pkg: "com.lynxspa.bancopopolare" },
  { id: "bnl", name: "BNL", pkg: "it.bnl.apps.banking" },
  { id: "ca", name: "Crédit Agricole", pkg: "it.caitalia.apphub" },
  { id: "mediolanum", name: "Banca Mediolanum", pkg: "com.mediolanum.android.fullbanca" },
  { id: "ing", name: "ING", pkg: "it.ing.banking" },
  { id: "hype", name: "Hype", pkg: "it.hype.app" },
  { id: "revolut", name: "Revolut", pkg: "com.revolut.revolut" },
  { id: "n26", name: "N26", pkg: "de.number26.android" },
];

export function bankById(id: string | null | undefined): Bank | null {
  return BANKS.find((b) => b.id === id) ?? null;
}

/** la pagina della app su Google Play: da lì «Apri» la avvia (o si installa) */
export function playLink(pkg: string): string {
  return `https://play.google.com/store/apps/details?id=${encodeURIComponent(pkg)}`;
}

/**
 * I dati del bonifico nell'ordine in cui copiarli uno dopo l'altro: l'IBAN per ultimo, così è quello pronto da
 * incollare; gli altri restano nella cronologia degli appunti della tastiera, dove il telefono la tiene.
 */
export function copyOrder(p: { holder: string; iban: string; amount: string; text: string }): string[] {
  return [p.text, p.amount, p.holder, p.iban].map((s) => s.trim()).filter(Boolean);
}
