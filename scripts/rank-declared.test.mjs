// Classifiche: le frecce dichiarate senza bersaglio (allenamento già fatto) contano come frecce tirate,
// uscite e giorni, mai nella media, nei punti o nella precisione.
// rank.ts importa altri moduli senza estensione, quindi lo si impacchetta con esbuild.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { projectRoot } from "./with-app-env.mjs";

let rank;
let dir;

before(async () => {
  dir = mkdtempSync(join(tmpdir(), "rank-"));
  await build({ entryPoints: [join(projectRoot(), "src/lib/arcieri/rank.ts")], bundle: true, format: "esm", platform: "neutral", outfile: join(dir, "rank.mjs"), logLevel: "error" });
  rank = await import(pathToFileURL(join(dir, "rank.mjs")).href);
});
after(() => rmSync(dir, { recursive: true, force: true }));

const shot = (userId, sessionId, day, score) => ({ userId, sessionId, startedAt: `${day}T10:00:00.000Z`, maxArrow: 10, score, isX: false, miss: score <= 0 });
const six = (userId, sessionId, day, score) => Array.from({ length: 6 }, () => shot(userId, sessionId, day, score));

test("le frecce dichiarate si sommano alle frecce, alle uscite e ai giorni, non alla media", () => {
  const rows = rank.buildRanks(six("a", 1, "2026-11-02", 8), [], 30, [{ userId: "a", sessionId: 2, startedAt: "2026-11-05T10:00:00.000Z", arrows: 130 }]);
  const a = rows.find((r) => r.userId === "a");
  assert.equal(a.arrows, 136);
  assert.equal(a.sessions, 2);
  assert.equal(a.days, 2);
  assert.equal(a.points, 48);
  assert.equal(a.avg, 8);
  assert.equal(a.precisePct, 0);
});

test("chi ha solo frecce dichiarate compare in classifica senza media", () => {
  const rows = rank.buildRanks([], [], 30, [{ userId: "b", sessionId: 3, startedAt: "2026-11-05T10:00:00.000Z", arrows: 60 }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].arrows, 60);
  assert.equal(rows[0].sessions, 1);
  assert.equal(rows[0].avg, null);
  assert.equal(rows[0].bestAvg, null);
  assert.equal(rows[0].precisePct, null);
});

test("su un allenamento con frecce segnate conta il numero più alto, non la somma", () => {
  const shots = [shot("c", 4, "2026-11-02", 9), shot("c", 4, "2026-11-02", 9), shot("c", 4, "2026-11-02", 9)];
  const more = rank.buildRanks(shots, [], 30, [{ userId: "c", sessionId: 4, startedAt: "2026-11-02T10:00:00.000Z", arrows: 10 }]);
  assert.equal(more[0].arrows, 10);
  assert.equal(more[0].sessions, 1);
  const fewer = rank.buildRanks(shots, [], 30, [{ userId: "c", sessionId: 4, startedAt: "2026-11-02T10:00:00.000Z", arrows: 2 }]);
  assert.equal(fewer[0].arrows, 3);
});

test("nella classifica delle frecce le dichiarate spostano il posto", () => {
  const current = [...six("a", 1, "2026-11-02", 8), ...six("b", 5, "2026-11-02", 8), ...six("b", 6, "2026-11-03", 8)];
  const rows = rank.sortRanks(rank.buildRanks(current, [], 30, [{ userId: "a", sessionId: 2, startedAt: "2026-11-05T10:00:00.000Z", arrows: 30 }]), "arrows");
  assert.deepEqual(rows.map((r) => [r.userId, r.arrows]), [["a", 36], ["b", 12]]);
});

test("il miglioramento guarda solo le frecce segnate", () => {
  const rows = rank.buildRanks([], six("d", 7, "2026-10-02", 6).concat(six("d", 8, "2026-10-03", 6)), 30, [{ userId: "d", sessionId: 9, startedAt: "2026-11-05T10:00:00.000Z", arrows: 200 }]);
  assert.equal(rows[0].improvement, null);
});
