import { test } from "node:test";
import assert from "node:assert/strict";
import { askBeforeDownload } from "./model-download.ts";

test("sulla rete del telefono chiede prima di scaricare un modello non ancora in memoria", () => {
  assert.equal(askBeforeDownload({ type: "cellular" }, false), true);
});
test("con il risparmio dati attivo chiede anche in Wi-Fi", () => {
  assert.equal(askBeforeDownload({ type: "wifi", saveData: true }, false), true);
});
test("in Wi-Fi non chiede", () => {
  assert.equal(askBeforeDownload({ type: "wifi" }, false), false);
});
test("se il modello è già sul telefono non chiede mai", () => {
  assert.equal(askBeforeDownload({ type: "cellular", saveData: true }, true), false);
});
test("se il browser non dice che rete è, non chiede", () => {
  assert.equal(askBeforeDownload(undefined, false), false);
  assert.equal(askBeforeDownload({ effectiveType: "4g" }, false), false);
});

import { prefetchInBackground } from "./model-download.ts";
test("in Wi-Fi il modello si scarica da solo in sottofondo, se non è già sul telefono", () => {
  assert.equal(prefetchInBackground({ type: "wifi" }, false), true);
  assert.equal(prefetchInBackground({ type: "ethernet" }, false), true);
  assert.equal(prefetchInBackground({ type: "wifi" }, true), false);
});
test("in sottofondo mai sulla rete del telefono, con il risparmio dati o senza sapere che rete è", () => {
  assert.equal(prefetchInBackground({ type: "cellular" }, false), false);
  assert.equal(prefetchInBackground({ type: "wifi", saveData: true }, false), false);
  assert.equal(prefetchInBackground(undefined, false), false);
  assert.equal(prefetchInBackground({ effectiveType: "4g" }, false), false);
});
