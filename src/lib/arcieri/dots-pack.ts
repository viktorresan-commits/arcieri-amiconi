/**
 * Tiri sul bersaglio da mandare al telefono in forma compatta: coppie [x, y] con tre decimali
 * (un millesimo del raggio, più fine di quanto si veda), invece di oggetti con sedici cifre.
 * Con tutta la compagnia sono decine di migliaia di tiri: così viaggiano in meno della metà.
 */
export type Dot = { nx: number; ny: number };
export type PackedDot = [number, number];
export type SagomaDot = { score: number; nx: number | null; ny: number | null; angle: string; distance: number | null };
export type PackedSagoma = [number, number | null, number | null, string, number | null];

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r3n = (v: number | null) => (v == null || !Number.isFinite(v) ? null : r3(v));

export function packDots(dots: Dot[]): PackedDot[] {
  return dots.map((d) => [r3(d.nx), r3(d.ny)]);
}

/** accetta anche le coppie come arrivano dal server (liste di numeri) */
export function unpackDots(packed: ReadonlyArray<ReadonlyArray<number>>): Dot[] {
  return packed.map((d) => ({ nx: Number(d[0]), ny: Number(d[1]) }));
}

export function packSagoma(dots: SagomaDot[]): PackedSagoma[] {
  return dots.map((d) => [d.score, r3n(d.nx), r3n(d.ny), d.angle, d.distance]);
}

export function unpackSagoma(packed: ReadonlyArray<ReadonlyArray<number | string | null>>): SagomaDot[] {
  const num = (v: number | string | null | undefined) => (v == null ? null : Number(v));
  return packed.map((d) => ({ score: Number(d[0]), nx: num(d[1]), ny: num(d[2]), angle: String(d[3] ?? ""), distance: num(d[4]) }));
}
