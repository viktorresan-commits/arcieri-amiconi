/**
 * Il riepilogo che compare dopo aver salvato un allenamento: la media a confronto con le sessioni
 * uguali (stessa distanza, stesso bersaglio) fatte prima, e se è il record personale.
 * Sotto RECAP_MIN_ARROWS frecce segnate non si confronta niente: tre frecce buone non sono un record.
 */
export const RECAP_MIN_ARROWS = 12;

export type RecapNow = { arrows: number; volume: number; avg: number; points: number; distanceM: number; faceLabel?: string; startedAt: string };
/** sessioni uguali fatte prima, dalla più recente */
export type RecapPast = { startedAt: string; arrows: number; avg: number };
export type Recap = { lines: string[]; record: boolean; delta: number | null };

const APP_URL = "https://arcieri-amiconi.vercel.app";
const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

function num(v: number) {
  return v.toFixed(2).replace(".", ",");
}

function day(iso: string) {
  const d = iso.slice(0, 10).split("-").map(Number);
  return `${d[2]} ${MONTHS[(d[1] || 1) - 1]}`;
}

export function sessionRecap(now: RecapNow, past: RecapPast[]): Recap {
  if (now.arrows < RECAP_MIN_ARROWS) return { lines: [], record: false, delta: null };
  const kind = `${now.distanceM} m${now.faceLabel ? `, ${now.faceLabel}` : ""}`;
  const prev = past[0];
  if (!prev) return { lines: [`Prima sessione a ${kind} con almeno ${RECAP_MIN_ARROWS} frecce segnate: da qui in poi la confronto con le prossime.`], record: false, delta: null };
  const delta = now.avg - prev.avg;
  const same = Math.abs(delta) < 0.005;
  const lines = [
    same
      ? `Stessa media dell'ultima sessione a ${kind} (${day(prev.startedAt)}): ${num(now.avg)}.`
      : `Media ${num(now.avg)} contro ${num(prev.avg)} dell'ultima sessione a ${kind} (${day(prev.startedAt)}): ${delta > 0 ? "+" : "−"}${num(Math.abs(delta))} a freccia.`,
  ];
  const best = past.reduce((m, p) => (p.avg > m.avg ? p : m), past[0]);
  const record = now.avg > best.avg + 0.005;
  if (record) lines.push(`Record personale a ${kind}: il migliore prima era ${num(best.avg)} (${day(best.startedAt)}), su ${past.length} ${past.length === 1 ? "sessione" : "sessioni"}.`);
  else if (best !== prev) lines.push(`La tua migliore a ${kind} resta ${num(best.avg)} (${day(best.startedAt)}).`);
  return { lines, record, delta };
}

export function sessionShareText(now: RecapNow, recap: { record: boolean }, name: string) {
  const kind = `${now.distanceM} m${now.faceLabel ? `, ${now.faceLabel}` : ""}`;
  const out = [`*Allenamento del ${day(now.startedAt)}*${name ? ` · ${name}` : ""}`, `${kind} · ${now.volume} frecce`];
  if (now.arrows > 0) out.push(`Media ${num(now.avg)} · ${now.points} punti${now.volume > now.arrows ? ` (su ${now.arrows} frecce segnate)` : ""}`);
  if (recap.record && now.arrows >= RECAP_MIN_ARROWS) out.push("Record personale a questa distanza.");
  out.push("", `Arcieri Amiconi: ${APP_URL}`);
  return out.join("\n");
}
