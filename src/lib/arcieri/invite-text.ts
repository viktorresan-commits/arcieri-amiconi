export const SITE_URL = "https://arcieri-amiconi.vercel.app";
export const APK_URL = "https://github.com/viktorresan-commits/arcieri-amiconi/releases/latest/download/arcieri-amiconi.apk";

/**
 * Messaggio di invito per WhatsApp. Senza codice è l'invito libero, per chiunque e di qualsiasi compagnia:
 * chi ha Samsung o un altro Android installa l'app, chi ha iPhone per ora apre il sito; poi sceglie la sua
 * compagnia. Con il codice è l'invito a prendere il proprio posto in una squadra già pronta.
 */
export function inviteText(name?: string, code?: string) {
  return [
    `Ciao${name ? ` ${name}` : ""}! Ti invito negli *Arcieri Amiconi*, l'app per chi tira con l'arco: allenamenti, gare, classifiche e la tua compagnia.`,
    "",
    "*Samsung e altri Android*: installa l'app da qui",
    APK_URL,
    "",
    "*iPhone*: per ora si usa dal sito, aprilo con Safari",
    SITE_URL,
    "",
    code
      ? `Registrati con nome utente e password, poi nel profilo usa il codice *${code}* per prendere il tuo posto in squadra.`
      : "Registrati con nome utente e password, poi scegli la tua compagnia dall'elenco: se non c'è ancora, la puoi fondare tu.",
  ].join("\n");
}
