import assert from "node:assert/strict";
import test from "node:test";
import { isOfflineError } from "./net-error.ts";

test("riconosce la rete che manca, nei modi in cui la dicono i telefoni", () => {
  assert.equal(isOfflineError(new TypeError("Failed to fetch")), true);
  assert.equal(isOfflineError(new TypeError("NetworkError when attempting to fetch resource.")), true);
  assert.equal(isOfflineError(new TypeError("Load failed")), true);
  assert.equal(isOfflineError(new Error("Network request failed")), true);
});

test("senza rete conta anche quando il telefono dice di essere offline", () => {
  assert.equal(isOfflineError(new Error("qualunque"), false), true);
});

test("un errore del server non è la rete che manca", () => {
  assert.equal(isOfflineError(new Error("Numero di frecce non valido."), true), false);
  assert.equal(isOfflineError(new Error("Unauthorized"), true), false);
  assert.equal(isOfflineError("Failed to fetch", true), false);
});
