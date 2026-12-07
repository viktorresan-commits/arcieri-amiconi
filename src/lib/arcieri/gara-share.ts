/**
 * Il messaggio per condividere una gara su WhatsApp: nome, giorno per esteso, quanto manca, dove,
 * e chi della compagnia parte da quale piazzola (o, finché l'elenco non è uscito, chi ci va).
 */
export type GaraShare = {
  name: string;
  /** giorno della gara, AAAA-MM-GG */
  startsOn: string;
  place?: string;
  step?: number | null;
  champ?: string;
  company?: string;
  lanes?: { name: string; piazzola: number }[];
  going?: string[];
  /** gara fatta: i risultati dei nostri (al posto di piazzole e presenze) e della squadra */
  results?: { name: string; score: number | null; place?: number | null; category?: string }[];
  team?: { place: number | null; score?: number | null } | null;
};

const APP_URL = "https://arcieri-amiconi.vercel.app";
const DAYS = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];
const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

function when(n: number) {
  if (n < 0) return "";
  if (n === 0) return " (oggi)";
  if (n === 1) return " (domani)";
  return ` (tra ${n} giorni)`;
}

export function garaShareText(g: GaraShare, today: string): string {
  const d = new Date(`${g.startsOn}T12:00:00Z`);
  const n = Math.round((d.getTime() - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
  const lines = [`*${g.name}*`, `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}${when(n)}`];
  const stage = [g.step ? `${g.step}ª tappa` : "", g.champ ?? ""].filter(Boolean).join(" · ");
  if (stage) lines.push(stage);
  if (g.place?.trim()) lines.push(`Dove: ${g.place.trim()}`);
  const done = Boolean(g.results?.length) || Boolean(g.team?.place);
  if (done) {
    if (g.team?.place) lines.push("", `${g.company || "La compagnia"}: ${g.team.place}° posto a squadre${g.team.score != null ? ` (${g.team.score} punti)` : ""}`);
    if (g.results?.length) {
      lines.push("", "I nostri risultati:");
      for (const r of g.results) {
        const rank = [r.place ? `${r.place}°` : "", r.category ?? ""].filter(Boolean).join(" ");
        lines.push(`• ${r.name}: ${[rank, r.score != null ? `${r.score} punti` : ""].filter(Boolean).join(", ")}`);
      }
    }
  } else if (g.lanes?.length) {
    const byLane = new Map<number, string[]>();
    for (const r of g.lanes) byLane.set(r.piazzola, [...(byLane.get(r.piazzola) ?? []), r.name]);
    lines.push("", `Piazzole${g.company ? ` ${g.company}` : " della compagnia"}:`);
    for (const [lane, names] of [...byLane.entries()].sort((a, b) => a[0] - b[0])) lines.push(`• Piazzola ${lane}: ${names.join(", ")}`);
  } else if (g.going?.length) {
    lines.push("", `Ci ${g.going.length === 1 ? "va" : "vanno"}: ${g.going.join(", ")}`);
  }
  lines.push("", `Dall'app Arcieri Amiconi: ${APP_URL}`);
  return lines.join("\n");
}
