// Si lancia impacchettata (anatomy-body importa senza estensione), come arm-roll.test.ts:
// esbuild src/lib/arcieri/elbow-keep.test.ts --bundle --platform=node --format=esm --outfile=/tmp/elbow-keep.mjs && node --test /tmp/elbow-keep.mjs (dalla cartella del progetto)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { bodyMatrices, type BodyMeta, type ElbowMemo } from "./anatomy-body";
type V3 = [number, number, number];
const meta = JSON.parse(fs.readFileSync("public/anatomia/corpo.json", "utf8")) as BodyMeta;
const fx = JSON.parse(fs.readFileSync("src/lib/arcieri/fixtures/elbow-keep.json", "utf8"));
const dist = (p: V3, q: V3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
/** il gomito destro (della corda) come viene disegnato */
const elbow = (f: typeof fx.a, prev?: ElbowMemo["next"] | null) => {
  const em: ElbowMemo = { prev, next: {} };
  bodyMatrices(meta, f.J, f.look ?? undefined, f.grips, undefined, undefined, undefined, f.palms, undefined, f.bones, em);
  return em;
};

test("la memoria del fotogramma prima tiene il gomito fermo più di quanto faccia il disegno da solo", () => {
  const senza = dist(elbow(fx.a).next[12].at, elbow(fx.b).next[12].at);
  const a = elbow(fx.a);
  const con = dist(a.next[12].at, elbow(fx.b, a.next).next[12].at);
  assert.ok(con < senza, `con memoria ${con}, senza ${senza}`);
});
test("con la memoria del fotogramma prima il gomito resta dalla sua parte", () => {
  const a = elbow(fx.a);
  const b = elbow(fx.b, a.next);
  // il gomito letto si sposta di 3,6 cm fra i due fotogrammi: il disegnato lo segue, senza cambiare posto (erano 19 cm)
  assert.ok(dist(a.next[12].at, b.next[12].at) < 0.06, `salto di ${dist(a.next[12].at, b.next[12].at)}`);
});
test("ridisegnare lo stesso fotogramma con la stessa memoria dà lo stesso gomito", () => {
  const a = elbow(fx.a);
  assert.deepEqual(elbow(fx.b, a.next).next[12].at, elbow(fx.b, a.next).next[12].at);
});
