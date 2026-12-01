/**
 * La serie di tiro misurata in settimane (lunedì-domenica): una settimana vale se si è tirato in almeno
 * due giorni diversi. Chi tira due o tre volte a settimana la tiene; un giorno di riposo non la spezza.
 * I giorni arrivano già come chiavi YYYY-MM-DD dell'ora di Roma. Senza import: lo usano server, telefono e test.
 */

export const WEEK_DAYS_NEEDED = 2;

export type WeekStreak = {
  /** settimane valide di fila fino a oggi (quella in corso conta solo quando è già valida) */
  weeks: number;
  /** giorni di tiro nella settimana in corso */
  thisWeekDays: number;
  /** la serie più lunga di sempre */
  best: number;
  need: number;
};

const DAY_MS = 86_400_000;

function utcOf(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function keyOf(ms: number) {
  return new Date(ms).toISOString().slice(0, 10);
}

/** il lunedì (YYYY-MM-DD) della settimana di un giorno YYYY-MM-DD */
export function mondayOf(day: string): string {
  const ms = utcOf(day);
  const back = (new Date(ms).getUTCDay() + 6) % 7;
  return keyOf(ms - back * DAY_MS);
}

export function weekStreak(days: Iterable<string>, today: string, need = WEEK_DAYS_NEEDED): WeekStreak {
  const perWeek = new Map<string, number>();
  for (const day of new Set(days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today) continue;
    const w = mondayOf(day);
    perWeek.set(w, (perWeek.get(w) ?? 0) + 1);
  }
  const valid = (w: string) => (perWeek.get(w) ?? 0) >= need;
  const prev = (w: string) => keyOf(utcOf(w) - 7 * DAY_MS);
  const current = mondayOf(today);

  let weeks = 0;
  let w = valid(current) ? current : prev(current);
  while (valid(w)) {
    weeks += 1;
    w = prev(w);
  }

  let best = 0;
  let run = 0;
  let last = "";
  for (const week of [...perWeek.keys()].filter(valid).sort()) {
    run = last && prev(week) === last ? run + 1 : 1;
    best = Math.max(best, run);
    last = week;
  }

  return { weeks, thisWeekDays: perWeek.get(current) ?? 0, best, need };
}
