// Si lancia impacchettata (anatomy-body importa senza estensione): esbuild src/lib/arcieri/arm-roll.test.ts --bundle --platform=node --format=esm --outfile=/tmp/arm-roll.mjs && node --test /tmp/arm-roll.mjs (dalla cartella del progetto)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { bodyMatrices, curlFrame, type BodyMeta } from "./anatomy-body";
type V3 = [number, number, number];
const meta = JSON.parse(fs.readFileSync("public/anatomia/corpo.json", "utf8")) as BodyMeta;
const R = meta.rest as Record<string, V3>;
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
/** braccio dell'arco (sinistro) teso di lato verso il bersaglio, con il rumore tipico dei punti del video */
function pose(noise: number) {
  const J: Record<number, V3> = {};
  for (const k of Object.keys(R)) if (/^\d+$/.test(k)) J[Number(k)] = [...R[k]] as V3;
  const sh = J[11];
  const ua = 0.28, fa = 0.25;
  const n = (): V3 => [rnd() * noise, rnd() * noise, rnd() * noise];
  const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  J[13] = add([sh[0] + ua, sh[1], sh[2]], n());
  J[15] = add([sh[0] + ua + fa, sh[1], sh[2]], n());
  J[19] = add([sh[0] + ua + fa + 0.08, sh[1] + 0.03, sh[2]], n());
  J[17] = add([sh[0] + ua + fa + 0.08, sh[1] - 0.04, sh[2]], n());
  J[21] = add([sh[0] + ua + fa + 0.04, sh[1] + 0.03, sh[2] + 0.02], n());
  return J;
}
/** di quanto gira un segmento attorno al proprio asse rispetto alla posa senza rumore, in gradi */
function rollOf(m: Float32Array, seg: string, ref: Float32Array) {
  const i = meta.segments.indexOf(seg) * 16;
  const col = (a: Float32Array, c: number): V3 => { const v: V3 = [a[i + c * 4], a[i + c * 4 + 1], a[i + c * 4 + 2]]; const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  // R = M * Mref^-1 sulle sole rotazioni (colonne ortonormali)
  const A = [col(m, 0), col(m, 1), col(m, 2)], B = [col(ref, 0), col(ref, 1), col(ref, 2)];
  let tr = 0;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) tr += A[c][r] * B[c][r];
  return (Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2))) * 180) / Math.PI;
}
const grips = { wrap: { side: "L" as const, k: 1, toward: [R["11"][0] + 0.62, R["11"][1], R["11"][2]] as V3, axis: [0, 1, 0] as V3, dir: [1, 0, 0] as V3 } };
test("il braccio dell'arco teso non gira su se stesso per il rumore dei punti", () => {
  const ref = bodyMatrices(meta, pose(0), undefined, grips);
  const worst = { omero_L: 0, avambr_L: 0 };
  for (let f = 0; f < 60; f++) {
    const m = bodyMatrices(meta, pose(0.03), undefined, grips);
    for (const s of ["omero_L", "avambr_L"] as const) worst[s] = Math.max(worst[s], rollOf(m, s, ref));
  }
  console.log("gradi massimi di scarto:", JSON.stringify(worst));
  assert.ok(worst.omero_L < 20, `omero ${worst.omero_L.toFixed(0)}°`);
  assert.ok(worst.avambr_L < 25, `avambraccio ${worst.avambr_L.toFixed(0)}°`);
});
test("un errore di sola profondità non piega il braccio dell'arco e non lo fa girare", () => {
  // nel video spalla, gomito e polso sono in fila; la profondità del polso (sull'arco) e del gomito sbaglia di
  // qualche centimetro a ogni fotogramma: prima il gomito si piegava di 20-33° e l'omero girava fino a 150°
  const mk = (ez: number, wz: number) => {
    const J = pose(0);
    const sh = J[11];
    J[13] = [sh[0] + 0.27, sh[1] - 0.008, sh[2] + ez];
    const w: V3 = [sh[0] + 0.53, sh[1] + 0.02, sh[2] + wz];
    const d: V3 = [w[0] - J[15][0], w[1] - J[15][1], w[2] - J[15][2]];
    for (const k of [15, 17, 19, 21]) J[k] = [J[k][0] + d[0], J[k][1] + d[1], J[k][2] + d[2]];
    return J;
  };
  const g = (wz: number) => ({ wrap: { ...grips.wrap, toward: [R["11"][0] + 0.6, R["11"][1] + 0.02, R["11"][2] + wz] as V3 } });
  const ref = bodyMatrices(meta, mk(0, 0), undefined, g(0));
  let worst = 0;
  for (let f = 0; f < 40; f++) {
    const ez = 0.01 + rnd() * 0.05, wz = -0.1 + rnd() * 0.04;
    worst = Math.max(worst, rollOf(bodyMatrices(meta, mk(ez, wz), undefined, g(wz)), "omero_L", ref));
  }
  console.log("omero, gradi massimi con errore di profondità:", worst.toFixed(0));
  assert.ok(worst < 25, `omero ${worst.toFixed(0)}°`);
});
test("il pollice della mano della corda segue il video anche con la mano in presa", () => {
  // prima in presa il pollice restava incollato alla mano per il 60%: nel video si muoveva di 35°, nel 3D di 14°
  const mk = (ang: number) => {
    const J = pose(0);
    const w = J[16];
    const to = (k: number, f: number): V3 => [w[0] + (J[k][0] - w[0]) * f, w[1] + (J[k][1] - w[1]) * f, w[2] + (J[k][2] - w[2]) * f];
    for (let k = 0; k < 21; k++) J[54 + k] = to(20, 0.6 + (k % 4) * 0.13);
    J[54] = [...w] as V3;
    J[54 + 5] = to(20, 0.6);
    J[54 + 17] = to(18, 0.6);
    J[54 + 9] = [(J[59][0] + J[71][0]) / 2, (J[59][1] + J[71][1]) / 2, (J[59][2] + J[71][2]) / 2];
    J[54 + 2] = to(22, 0.35);
    const t = to(22, 1), b = J[56];
    const v: V3 = [t[0] - b[0], t[1] - b[1], t[2] - b[2]];
    const c = Math.cos(ang), s = Math.sin(ang);
    J[54 + 4] = [b[0] + v[0] * c - v[1] * s, b[1] + v[0] * s + v[1] * c, b[2] + v[2]];
    return J;
  };
  const hook = { hook: { side: "R" as const, k: 1, toward: [R["16"][0], R["16"][1] - 0.09, R["16"][2]] as V3 } };
  const a = bodyMatrices(meta, mk(0), undefined, hook);
  const b = bodyMatrices(meta, mk((35 * Math.PI) / 180), undefined, hook);
  const moved = rollOf(b, "pollice_R", a);
  console.log("pollice, gradi seguiti su 35:", moved.toFixed(0));
  assert.ok(moved > 20, `pollice ${moved.toFixed(0)}°`);
});
test("mano libera con le dita piegate in giù: il palmo guarda dove vanno le dita, non dove dice la profondità delle nocche", () => {
  // dopo il rilascio la mano sta sul collo: polso e nocche in orizzontale, dita che scendono dritte. La fila delle
  // nocche in profondità sbaglia di un paio di centimetri e il palmo usciva girato verso il collo: le dita della
  // mano vera finivano dentro il collo, 8 cm più in là di quelle del video
  const J = pose(0);
  const w: V3 = [R["12"][0] - 0.06, R["12"][1] + 0.1, R["12"][2] + 0.06];
  J[14] = [w[0] - 0.24, w[1] - 0.06, w[2] + 0.1];
  J[16] = w;
  const at = (x: number, y: number, z: number): V3 => [w[0] + x, w[1] + y, w[2] + z];
  for (let k = 0; k < 21; k++) J[54 + k] = at(0.078, -0.025, 0.008);
  J[54] = w;
  // nocche: indice e mignolo, con il mignolo 1,8 cm «più vicino» per errore di profondità
  J[54 + 5] = at(0.081, -0.023, 0.002); J[54 + 9] = at(0.077, -0.025, 0.008); J[54 + 13] = at(0.068, -0.032, 0.014); J[54 + 17] = at(0.059, -0.039, 0.02);
  for (const [m, dx] of [[5, 0.081], [9, 0.077], [13, 0.068], [17, 0.059]] as const) {
    const b = J[54 + m];
    J[54 + m + 1] = [b[0], b[1] - 0.035, b[2] + 0.006];
    J[54 + m + 2] = [b[0], b[1] - 0.06, b[2] + 0.012];
    J[54 + m + 3] = [b[0] + dx * 0, b[1] - 0.09, b[2] + 0.018];
  }
  J[54 + 1] = at(0.02, -0.02, 0.01); J[54 + 2] = at(0.045, -0.035, 0.012); J[54 + 3] = at(0.06, -0.05, 0.014); J[54 + 4] = at(0.07, -0.065, 0.016);
  J[18] = J[54 + 17]; J[20] = J[54 + 5]; J[22] = J[54 + 4];
  const m = bodyMatrices(meta, J);
  const cf = curlFrame(meta, "R")!;
  const i = meta.segments.indexOf("mano_R") * 16;
  // verso delle dita della mano vera (a riposo cf.F), portato nella posa: giù, senza entrare nel collo (-z)
  const F = cf.F;
  const n: V3 = [m[i] * F[0] + m[i + 4] * F[1] + m[i + 8] * F[2], m[i + 1] * F[0] + m[i + 5] * F[1] + m[i + 9] * F[2], m[i + 2] * F[0] + m[i + 6] * F[1] + m[i + 10] * F[2]];
  const l = Math.hypot(...n);
  const d = n.map((x) => x / l);
  console.log("dita della mano libera:", d.map((x) => x.toFixed(2)).join(" "));
  assert.ok(d[1] < -0.3 && d[2] > -0.15, `le dita vanno verso ${d.map((x) => x.toFixed(2)).join(" ")}`);
});
test("con le lunghezze dell'arciere le ossa del braccio non si allungano né si accorciano da un fotogramma all'altro", () => {
  // nei punti risolti l'omero della corda andava da 12 a 31 cm nello stesso video e il disegno lo seguiva (±15%):
  // braccio e avambraccio cambiavano lunghezza del 20-29% durante il tiro
  const pt = (m: Float32Array, seg: string, p: V3): V3 => {
    const i = meta.segments.indexOf(seg) * 16;
    return [m[i] * p[0] + m[i + 4] * p[1] + m[i + 8] * p[2] + m[i + 12], m[i + 1] * p[0] + m[i + 5] * p[1] + m[i + 9] * p[2] + m[i + 13], m[i + 2] * p[0] + m[i + 6] * p[1] + m[i + 10] * p[2] + m[i + 14]];
  };
  const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const ua: number[] = [];
  const fa: number[] = [];
  for (const l of [0.2, 0.24, 0.28, 0.31, 0.34]) {
    const J = pose(0);
    const sh = J[12];
    // gomito piegato: omero «misurato» lungo l, polso davanti al petto
    J[14] = [sh[0] - l * 0.8, sh[1] - l * 0.5, sh[2] + l * 0.33];
    const w: V3 = [sh[0] - 0.12, sh[1] - 0.02, sh[2] + 0.3];
    const d: V3 = [w[0] - J[16][0], w[1] - J[16][1], w[2] - J[16][2]];
    for (const k of [16, 18, 20, 22]) J[k] = [J[k][0] + d[0], J[k][1] + d[1], J[k][2] + d[2]];
    const m = bodyMatrices(meta, J, undefined, undefined, undefined, undefined, undefined, undefined, undefined, { ua: 0.29, fa: 0.255 });
    const S = pt(m, "omero_R", R["12"]), E = pt(m, "avambr_R", R["14"]), W = pt(m, "mano_R", R["16"]);
    ua.push(dist(S, E));
    fa.push(dist(E, W));
  }
  const spread = (v: number[]) => Math.max(...v) - Math.min(...v);
  console.log("omero cm:", ua.map((x) => (x * 100).toFixed(1)).join(" "), "| avambraccio cm:", fa.map((x) => (x * 100).toFixed(1)).join(" "));
  assert.ok(spread(ua) < 0.012, `omero da ${(Math.min(...ua) * 100).toFixed(1)} a ${(Math.max(...ua) * 100).toFixed(1)} cm`);
  assert.ok(spread(fa) < 0.012, `avambraccio da ${(Math.min(...fa) * 100).toFixed(1)} a ${(Math.max(...fa) * 100).toFixed(1)} cm`);
});
