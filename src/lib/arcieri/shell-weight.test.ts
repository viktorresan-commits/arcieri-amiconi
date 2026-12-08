// Il guscio dell'app (menu, intestazione) e i pezzi base (kit) si caricano in ogni pagina: non devono tirarsi
// dietro, con import fissi, il disegno dell'arciere (3.600 righe, il pezzo di codice più grosso dell'app).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve("src");
function resolve(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? path.join(root, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
  if (!base) return null;
  for (const ext of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) if (fs.existsSync(base + ext) && fs.statSync(base + ext).isFile()) return base + ext;
  return null;
}
/** import fissi (non «import type», non import() a richiesta) */
function deps(file: string): string[] {
  const src = fs.readFileSync(file, "utf8");
  const out: string[] = [];
  for (const m of src.matchAll(/^\s*(?:import|export)\s+(type\s+)?[^;]*?from\s+"([^"]+)"/gm)) {
    if (m[1]) continue;
    const r = resolve(file, m[2]);
    if (r) out.push(r);
  }
  return out;
}
function pathTo(from: string, target: string): string[] | null {
  const prev = new Map<string, string | null>([[from, null]]);
  const queue = [from];
  while (queue.length) {
    const x = queue.shift()!;
    if (x === target) {
      const p: string[] = [];
      for (let c: string | null = x; c; c = prev.get(c) ?? null) p.unshift(path.relative(root, c));
      return p;
    }
    for (const d of deps(x)) if (!prev.has(d)) { prev.set(d, x); queue.push(d); }
  }
  return null;
}
const heavy = path.join(root, "components/archer-avatar.tsx");
for (const entry of ["routes/__root.tsx", "routes/_app.tsx", "components/shell.tsx", "components/kit.tsx"]) {
  test(`${entry} non carica subito il disegno dell'arciere`, () => {
    const p = pathTo(path.join(root, entry), heavy);
    assert.equal(p, null, p ? p.join(" → ") : "");
  });
}
