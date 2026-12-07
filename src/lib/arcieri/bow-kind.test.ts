import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// anatomy-model importa senza estensione: qui si prova solo la regola, letta dal file
const src = fs.readFileSync(new URL("./anatomy-model.ts", import.meta.url), "utf8");
const body = /export function isStickBow\(kind[^)]*\) \{\n([^}]*)\}/.exec(src)?.[1] ?? "";
const isStickBow = new Function("kind", body) as (k: string | null) => boolean;

test("longbow, storico, flatbow e asiatico sono archi a bastone", () => {
  for (const k of ["longbow", "storico", "flatbow", "asiatico"]) assert.equal(isStickBow(k), true, k);
});
test("ricurvo, olimpico, nudo e compound no", () => {
  for (const k of ["ricurvo", "olimpico", "nudo", "compound", "", null]) assert.equal(isStickBow(k as string), false, String(k));
});
