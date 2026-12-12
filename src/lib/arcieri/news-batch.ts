/** Una notizia per una persona: «dedupe» la rende unica (la stessa non si scrive due volte). */
export type NewsNote = { userId: string; title: string; body: string; href: string; dedupe: string };

/**
 * Le notizie di una persona pronte per essere scritte nel database tutte insieme, nell'ordine in cui sono
 * nate: una colonna per campo. Prima era una richiesta al database per ogni notizia, a ogni apertura della
 * Home (decine di richieste, anche quando erano già tutte scritte). Null se non ce ne sono.
 */
export function noteColumns(notes: NewsNote[], userId: string) {
  const seen = new Set<string>();
  const mine = notes.filter((n) => {
    if (n.userId !== userId || seen.has(n.dedupe)) return false;
    seen.add(n.dedupe);
    return true;
  });
  if (!mine.length) return null;
  return { titles: mine.map((n) => n.title), bodies: mine.map((n) => n.body), hrefs: mine.map((n) => n.href), dedupes: mine.map((n) => n.dedupe) };
}
