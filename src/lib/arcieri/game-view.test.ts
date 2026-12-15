import { test } from "node:test";
import assert from "node:assert/strict";
import { aimGain, baseRadius, impactOffset, pickScopeSpot, scopeView, spreadOf, targetRadius, viewScale } from "./game-view.ts";

const DISTS = [18, 25, 30, 40, 50, 60, 70, 90];

test("il bersaglio è più grande di prima a ogni distanza, e da lontano resta più piccolo che da vicino", () => {
  for (const d of DISTS) assert.ok(targetRadius(d) > baseRadius(d) * 1.15, `a ${d} m`);
  for (let i = 1; i < DISTS.length; i++) assert.ok(targetRadius(DISTS[i]) < targetRadius(DISTS[i - 1]));
  // a 70 m cresce di più che a 18 m: è da lontano che non si vedeva
  assert.ok(viewScale(70) > viewScale(18));
  // a 18 m il paglione (1,18 raggi) sta ancora dentro il campo largo 300, con il centro a 232
  assert.ok(232 + targetRadius(18) * 1.18 < 296);
});

test("vento, caduta e dispersione crescono quanto il bersaglio: una freccia vale gli stessi punti di prima", () => {
  for (const d of DISTS) {
    const z = viewScale(d);
    // deriva di prima: vento × (distanza / 18) × 1,4
    assert.ok(Math.abs(impactOffset(2, d, 1).dx - 2 * (d / 18) * 1.4 * z) < 1e-9);
    // in anelli (frazione del raggio) è la stessa di prima
    assert.ok(Math.abs(impactOffset(2, d, 1).dx / targetRadius(d) - (2 * (d / 18) * 1.4) / baseRadius(d)) < 1e-9);
    assert.ok(Math.abs(spreadOf(d) / targetRadius(d) - (0.6 + d / 60) / baseRadius(d)) < 1e-9);
  }
});

test("a trazione piena la freccia non cade; a metà trazione cade, e il vento contrario la sposta dall'altra parte", () => {
  assert.equal(impactOffset(0, 30, 1).dy, 0);
  assert.equal(impactOffset(0, 30, 1.4).dy, 0);
  assert.ok(impactOffset(0, 30, 0.5).dy > 10);
  assert.ok(impactOffset(-2, 30, 1).dx < 0 && impactOffset(2, 30, 1).dx > 0);
});

test("mira: il dito lento sposta poco (regolazione fine), il dito veloce sposta molto, sempre entro i limiti", () => {
  assert.ok(aimGain(0) < 0.25);
  assert.ok(aimGain(15) < 0.3);
  // prima era 0,45 fisso: piano è più fine, veloce è più ampio
  assert.ok(aimGain(15) < 0.45 && aimGain(400) > 0.45);
  assert.equal(aimGain(260), aimGain(5000));
  assert.equal(aimGain(-3), aimGain(0));
  for (let s = 0; s < 400; s += 20) assert.ok(aimGain(s + 20) >= aimGain(s));
});

const target = { left: 182, right: 282, top: 186, bottom: 302 };
const overlaps = (s: { x: number; y: number; r: number }, t: typeof target) => s.x + s.r > t.left && s.x - s.r < t.right && s.y + s.r > t.top && s.y - s.r < t.bottom;

test("cannocchiale: con il dito in basso a destra si apre in alto, sopra il bersaglio e sotto l'intestazione", () => {
  const s = pickScopeSpot({ finger: { x: 240, y: 340 }, target, visibleTop: 0 });
  assert.ok(s);
  assert.ok(s.y + s.r <= target.top - 4, "non tocca il bersaglio");
  assert.ok(s.y - s.r >= 80, "lascia libera l'intestazione");
  assert.ok(Math.hypot(s.x - 240, s.y - 340) > 150, "lontano dal dito");
});

test("cannocchiale: con il dito in alto si apre in basso; non sta mai sul bersaglio né fuori dal campo", () => {
  for (const finger of [{ x: 200, y: 110 }, { x: 60, y: 120 }, { x: 150, y: 200 }, { x: 240, y: 340 }, { x: 40, y: 360 }]) {
    for (const visibleTop of [0, 30, 70, 136]) {
      const s = pickScopeSpot({ finger, target, visibleTop });
      assert.ok(s, `${JSON.stringify(finger)} ${visibleTop}`);
      assert.ok(!overlaps(s, target), `sul bersaglio: ${JSON.stringify({ finger, visibleTop, s })}`);
      assert.ok(s.x - s.r >= 0 && s.x + s.r <= 300 && s.y + s.r <= 400 && s.y - s.r >= visibleTop, `fuori: ${JSON.stringify({ finger, visibleTop, s })}`);
      assert.ok(s.r >= 36, "abbastanza grande da leggere gli anelli");
      assert.ok(Math.hypot(s.x - finger.x, s.y - finger.y) > s.r + 20, `sotto il dito: ${JSON.stringify({ finger, visibleTop, s })}`);
    }
  }
  const up = pickScopeSpot({ finger: { x: 200, y: 110 }, target, visibleTop: 0 });
  assert.ok(up && up.y > 300);
});

test("cannocchiale su schermo basso (cielo accorciato): non potendo stare sopra il bersaglio va di lato o sotto", () => {
  const s = pickScopeSpot({ finger: { x: 240, y: 340 }, target, visibleTop: 136 });
  assert.ok(s && s.y - s.r >= 136 && !overlaps(s, target));
});

test("cannocchiale: mentre miri inquadra il bersaglio, fermo", () => {
  const v = scopeView({ goal: { x: 232, y: 236 }, half: 55 });
  assert.deepEqual(v, { cx: 232, cy: 236, half: 55 });
  assert.deepEqual(scopeView({ goal: { x: 232, y: 236 }, half: 55, arrow: { x: 142, y: 200 }, u: 0 }), v);
});

test("cannocchiale: in volo si allarga quanto basta per tenere dentro freccia e bersaglio, poi stringe sull'impatto", () => {
  const goal = { x: 232, y: 236 };
  const from = { x: 142, y: 205 };
  const hit = { x: 236, y: 240 };
  let widest = 0;
  for (let i = 1; i <= 20; i++) {
    const u = i / 20;
    const arrow = { x: from.x + (hit.x - from.x) * u, y: from.y + (hit.y - from.y) * u - 18 * 4 * u * (1 - u) };
    const v = scopeView({ goal, half: 55, arrow, u });
    widest = Math.max(widest, v.half);
    assert.ok(v.half >= 55 - 1e-9);
    // il centro del bersaglio resta sempre inquadrato
    assert.ok(Math.abs(goal.x - v.cx) < v.half && Math.abs(goal.y - v.cy) < v.half);
    // dopo il primo quinto del volo la freccia è dentro l'inquadratura
    if (u >= 0.2) assert.ok(Math.abs(arrow.x - v.cx) < v.half && Math.abs(arrow.y - v.cy) < v.half, `freccia fuori a u=${u}`);
  }
  assert.ok(widest > 60, "si allarga per prendere la freccia");
  const end = scopeView({ goal, half: 55, arrow: hit, u: 1 });
  assert.ok(end.half < 58 && Math.hypot(end.cx - goal.x, end.cy - goal.y) < 4, "all'impatto è di nuovo stretto sul bersaglio");
});
