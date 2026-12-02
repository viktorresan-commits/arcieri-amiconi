import { romeDayKey } from "./time";

export type RankShot = {
  userId: string;
  sessionId: number;
  startedAt: string;
  maxArrow: number;
  score: number;
  isX: boolean;
  miss: boolean;
};

/** allenamento con le frecce dichiarate senza bersaglio (quante ne ha tirate l'arciere) */
export type DeclaredSession = {
  userId: string;
  sessionId: number;
  startedAt: string;
  arrows: number;
};

export type RankStats = {
  userId: string;
  /** frecce tirate: le segnate più le dichiarate senza bersaglio */
  arrows: number;
  /** frecce segnate sul bersaglio: le sole che contano per punti, media e precisione */
  scored: number;
  points: number;
  sessions: number;
  lanes: number;
  avg: number | null;
  bestAvg: number | null;
  precisePct: number | null;
  days: number;
  consistency: number | null;
  improvement: number | null;
};

function pack(shots: RankShot[], periodDays: number, spanDays: number | null, declared: DeclaredSession[] = []): Map<string, Omit<RankStats, "improvement">> {
  const byUser = new Map<string, RankShot[]>();
  for (const s of shots) {
    const list = byUser.get(s.userId) ?? [];
    list.push(s);
    byUser.set(s.userId, list);
  }
  const declaredOf = new Map<string, DeclaredSession[]>();
  for (const d of declared) {
    if (!(d.arrows > 0)) continue;
    declaredOf.set(d.userId, [...(declaredOf.get(d.userId) ?? []), d]);
    if (!byUser.has(d.userId)) byUser.set(d.userId, []);
  }
  const out = new Map<string, Omit<RankStats, "improvement">>();
  for (const [userId, list] of byUser) {
    const sessions = new Map<number, RankShot[]>();
    for (const s of list) {
      const bucket = sessions.get(s.sessionId) ?? [];
      bucket.push(s);
      sessions.set(s.sessionId, bucket);
    }
    let train = 0;
    let lanes = 0;
    for (const id of sessions.keys()) {
      if (id > 0) train += 1;
      else lanes += 1;
    }
    // frecce dichiarate: per ogni allenamento conta il numero più alto fra segnate e dichiarate
    let extra = 0;
    const dayKeys = new Set(list.map((s) => romeDayKey(s.startedAt)));
    for (const d of declaredOf.get(userId) ?? []) {
      const marked = sessions.get(d.sessionId)?.length ?? 0;
      extra += Math.max(0, d.arrows - marked);
      if (!marked) train += 1;
      dayKeys.add(romeDayKey(d.startedAt));
    }
    const scored = list.length;
    const arrows = scored + extra;
    const points = list.reduce((a, s) => a + s.score, 0);
    const precise = list.filter((s) => !s.miss && (s.isX || s.score >= s.maxArrow - 1)).length;
    let bestAvg: number | null = null;
    for (const bucket of sessions.values()) {
      if (bucket.length < 6) continue;
      const avg = bucket.reduce((a, s) => a + s.score, 0) / bucket.length;
      if (bestAvg == null || avg > bestAvg) bestAvg = avg;
    }
    const days = dayKeys.size;
    const denom = periodDays > 0 ? periodDays : spanDays && spanDays > 0 ? spanDays : 0;
    out.set(userId, {
      userId,
      arrows,
      scored,
      points,
      sessions: train,
      lanes,
      avg: scored ? points / scored : null,
      bestAvg,
      precisePct: scored ? (precise / scored) * 100 : null,
      days,
      consistency: denom > 0 && train + lanes >= 2 ? Math.min(100, (days / denom) * 100) : null,
    });
  }
  return out;
}

export function buildRanks(current: RankShot[], previous: RankShot[], periodDays: number, declared: DeclaredSession[] = []): RankStats[] {
  let span: number | null = null;
  if (periodDays === 0 && (current.length || declared.length)) {
    const times = [...current, ...declared].map((s) => new Date(s.startedAt).getTime());
    span = Math.max(1, Math.round((Math.max(...times) - Math.min(...times)) / 86_400_000) + 1);
  }
  const now = pack(current, periodDays, span, declared);
  const prev = pack(previous, periodDays, span);
  const rows: RankStats[] = [];
  for (const row of now.values()) {
    const before = prev.get(row.userId);
    let improvement: number | null = null;
    if (row.avg != null && before?.avg && row.scored >= 12 && before.scored >= 12 && before.avg > 0) {
      improvement = ((row.avg - before.avg) / before.avg) * 100;
    }
    rows.push({ ...row, improvement });
  }
  return rows;
}

export type RankMetric = "avg" | "best" | "points" | "arrows" | "sessions" | "consistency" | "improvement" | "precision";

export function sortRanks(rows: RankStats[], metric: RankMetric) {
  const value = (r: RankStats) => {
    if (metric === "avg") return r.avg;
    if (metric === "best") return r.bestAvg;
    if (metric === "points") return r.points;
    if (metric === "arrows") return r.arrows;
    if (metric === "sessions") return r.sessions;
    if (metric === "consistency") return r.consistency;
    if (metric === "improvement") return r.improvement;
    return r.precisePct;
  };
  return [...rows].sort((a, b) => {
    const av = value(a);
    const bv = value(b);
    if (av == null && bv == null) return b.arrows - a.arrows;
    if (av == null) return 1;
    if (bv == null) return -1;
    return bv - av;
  });
}
