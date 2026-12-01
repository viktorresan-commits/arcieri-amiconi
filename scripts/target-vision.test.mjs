// Lettura del bersaglio da foto: prove su immagini sintetiche (faccia WA a 10 anelli, aste di legno).
// target-vision.ts importa altri moduli senza estensione, quindi lo si impacchetta con esbuild.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { projectRoot } from "./with-app-env.mjs";

let tv;
let scoring;
let dir;

before(async () => {
  dir = mkdtempSync(join(tmpdir(), "tv-"));
  for (const [name, entry] of [["tv", "target-vision.ts"], ["scoring", "scoring.ts"]]) {
    await build({ entryPoints: [join(projectRoot(), "src/lib/arcieri", entry)], bundle: true, format: "esm", platform: "neutral", outfile: join(dir, `${name}.mjs`), logLevel: "error" });
  }
  tv = await import(pathToFileURL(join(dir, "tv.mjs")).href);
  scoring = await import(pathToFileURL(join(dir, "scoring.mjs")).href);
});
after(() => rmSync(dir, { recursive: true, force: true }));

const W = 260;
const H = 560;
const C = { x: 130, y: 300 };
const R = 100;
const GOLD = [245, 210, 20];
const RED = [225, 45, 45];
const BLUE = [40, 150, 225];
const BLACK = [35, 35, 35];
const WHITE = [238, 238, 236];
const FOAM = [70, 70, 72];
const WOOD = [205, 170, 120];

/** Faccia su un paglione scuro, con un foglio di carta un po' più grande della faccia. */
function face() {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
    const r = Math.hypot(x - C.x, y - C.y) / R;
    const paper = Math.abs(x - C.x) < R * 1.2 && Math.abs(y - C.y) < R * 1.2;
    let c = r < 0.2 ? GOLD : r < 0.4 ? RED : r < 0.6 ? BLUE : r < 0.8 ? BLACK : r < 1 ? WHITE : paper ? WHITE : FOAM;
    // righe sottili fra le zone dello stesso colore (chiara sul nero, scura sugli altri) e bordo esterno
    for (const line of [0.1, 0.3, 0.5, 0.7, 0.9, 1]) if (Math.abs(r - line) * R < 0.7) c = line === 0.7 ? WHITE : BLACK;
    const o = (y * W + x) * 4;
    data[o] = c[0];
    data[o + 1] = c[1];
    data[o + 2] = c[2];
    data[o + 3] = 255;
  }
  return { w: W, h: H, data };
}

/** Asta dritta larga `width` pixel dalla punta (in unità faccia) verso `dir`, lunga `len` pixel. */
function shaft(pix, tip, dir, len, width, skip = () => false) {
  const p = { x: C.x + tip.x * R, y: C.y + tip.y * R };
  const n = Math.hypot(dir.x, dir.y);
  const u = { x: dir.x / n, y: dir.y / n };
  for (let t = 0; t < len; t += 0.5) for (let s = -width / 2; s <= width / 2; s += 0.5) {
    const x = Math.round(p.x + u.x * t - u.y * s);
    const y = Math.round(p.y + u.y * t + u.x * s);
    if (x < 0 || y < 0 || x >= W || y >= H || skip(x, y)) continue;
    const o = (y * W + x) * 4;
    pix.data[o] = WOOD[0];
    pix.data[o + 1] = WOOD[1];
    pix.data[o + 2] = WOOD[2];
  }
}

/** Sfocatura 3×3, come in una foto vera. */
function blur(pix) {
  const src = new Uint8ClampedArray(pix.data);
  for (let y = 1; y < H - 1; y += 1) for (let x = 1; x < W - 1; x += 1) for (let k = 0; k < 3; k += 1) {
    let acc = 0;
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) acc += src[((y + dy) * W + x + dx) * 4 + k];
    pix.data[(y * W + x) * 4 + k] = acc / 9;
  }
  return pix;
}

const roughCircle = (scale) => tv.ellipseCalib(C.x, C.y, R * scale, R * scale, 0);
const radiusOf = (calib) => {
  const o = tv.toImage(calib, 0, 0);
  let s = 0;
  for (let a = 0; a < 16; a += 1) {
    const p = tv.toImage(calib, Math.cos((a / 16) * Math.PI * 2), Math.sin((a / 16) * Math.PI * 2));
    s += Math.hypot(p.x - o.x, p.y - o.y) / 16;
  }
  return s;
};

test("una stima iniziale della faccia sbagliata del 14% viene riportata alla misura giusta", () => {
  const pix = face();
  for (const scale of [0.86, 1.14]) {
    const calib = tv.refineCalib(pix, roughCircle(scale), scoring.faceById("wa10"));
    assert.ok(Math.abs(radiusOf(calib) / R - 1) < 0.03, `da ×${scale}: raggio ${radiusOf(calib).toFixed(1)} invece di ${R}`);
  }
});

test("un'asta interrotta sul bordo della carta si legge con la punta dove entra nella faccia", () => {
  const pix = face();
  // asta che entra nel nero (r = 0,7) e sale verso l'obiettivo; sul bordo della carta c'è un nastro
  // chiaro e l'asta non si vede per qualche pixel
  const tip = { x: -0.35, y: -0.6 };
  const tape = (x, y) => Math.hypot(x - C.x, y - C.y) / R > 1.06 && Math.hypot(x - C.x, y - C.y) / R < 1.16;
  shaft(pix, tip, { x: -0.5, y: -1 }, 260, 3, tape);
  const calib = roughCircle(1);
  const found = tv.findShaftLines(pix, calib);
  const near = found.filter((s) => Math.hypot(s.tip.x - tip.x, s.tip.y - tip.y) < 0.06);
  assert.equal(near.length, 1, `aste trovate: ${JSON.stringify(found.map((s) => s.tip))}`);
});

test("un'asta larga in prospettiva conta una freccia sola", () => {
  const pix = face();
  const tip = { x: 0.3, y: 0.15 };
  // si allarga allontanandosi dalla punta (verso l'obiettivo)
  for (let w = 2; w <= 6; w += 1) shaft(pix, tip, { x: 1, y: 0.8 }, 40 * w, w);
  const found = tv.findShaftLines(blur(pix), roughCircle(1));
  const near = found.filter((s) => Math.hypot(s.tip.x - tip.x, s.tip.y - tip.y) < 0.25);
  assert.equal(near.length, 1, `aste trovate: ${JSON.stringify(found.map((s) => s.tip))}`);
  assert.ok(Math.hypot(near[0].tip.x - tip.x, near[0].tip.y - tip.y) < 0.06);
});

test("conta tutte le frecce della foto, senza un numero fisso", () => {
  const pix = face();
  const tips = [{ x: -0.35, y: -0.15 }, { x: 0.1, y: 0.25 }, { x: 0.3, y: -0.4 }, { x: -0.1, y: 0.55 }, { x: 0.55, y: 0.1 }];
  const dirs = [{ x: -1, y: 0.4 }, { x: 0.3, y: 1 }, { x: 0.8, y: -1 }, { x: -0.5, y: 1 }, { x: 1, y: 0.3 }];
  tips.forEach((tip, i) => shaft(pix, tip, dirs[i], 220, 3));
  const found = tv.findShaftLines(blur(pix), roughCircle(1));
  for (const tip of tips) assert.ok(found.some((s) => Math.hypot(s.tip.x - tip.x, s.tip.y - tip.y) < 0.06), `manca la freccia in ${JSON.stringify(tip)}`);
  assert.equal(found.length, tips.length, `aste trovate: ${JSON.stringify(found.map((s) => s.tip))}`);
});
