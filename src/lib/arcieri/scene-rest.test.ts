// Un riquadro animato che esce dallo schermo si ferma, e riparte quando torna.
import assert from "node:assert/strict";
import { test } from "node:test";
import { restScene } from "./scene-rest.ts";

function box(svgs: { calls: string[]; broken?: boolean }[]) {
  const attrs = new Set<string>();
  return {
    attrs,
    toggleAttribute: (name: string, on: boolean) => (on ? attrs.add(name) : attrs.delete(name), on),
    querySelectorAll: (sel: string) =>
      sel === "svg"
        ? svgs.map((s) => ({
            pauseAnimations: () => {
              if (s.broken) throw new Error("non supportato");
              s.calls.push("pausa");
            },
            unpauseAnimations: () => void s.calls.push("via"),
          }))
        : [],
  };
}

test("fuori dallo schermo: il segno sul riquadro e le animazioni dei disegni in pausa", () => {
  const svgs = [{ calls: [] as string[] }, { calls: [] as string[] }];
  const el = box(svgs);
  restScene(el, true);
  assert.equal(el.attrs.has("data-away"), true);
  assert.deepEqual(svgs.map((s) => s.calls), [["pausa"], ["pausa"]]);
});

test("di nuovo a schermo: via il segno e i disegni ripartono", () => {
  const svgs = [{ calls: [] as string[] }];
  const el = box(svgs);
  restScene(el, true);
  restScene(el, false);
  assert.equal(el.attrs.has("data-away"), false);
  assert.deepEqual(svgs[0].calls, ["pausa", "via"]);
});

test("un disegno che non sa mettersi in pausa non ferma gli altri", () => {
  const svgs = [{ calls: [] as string[], broken: true }, { calls: [] as string[] }];
  const el = box(svgs);
  restScene(el, true);
  assert.equal(el.attrs.has("data-away"), true);
  assert.deepEqual(svgs[1].calls, ["pausa"]);
});
