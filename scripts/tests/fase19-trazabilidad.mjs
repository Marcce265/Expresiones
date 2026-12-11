import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { basename } from "node:path";

const root = new URL("../../", import.meta.url);
const baseline = JSON.parse(
  readFileSync(
    new URL("docs/migracion/fixtures/fase-19/trazabilidad-flutter.json", root),
    "utf8",
  ),
);
const folders = {
  browser: "apps/web/tests/browser/",
  unit: "apps/web/tests/unit/",
  sql: "supabase/tests/",
  staging: "apps/web/tests/staging/",
};
const tools = new Map([
  [
    "catalog_seed_publico.test.mjs",
    "scripts/tests/catalog_seed_publico.test.mjs",
  ],
  [
    "fase2-storage-manifest.test.mjs",
    "scripts/supabase/fase2-storage-manifest.test.mjs",
  ],
]);

const lineLog = readFileSync(process.argv[2], "utf8");
const events = lineLog
  .split("\n")
  .filter((line) => line.startsWith("{"))
  .map((line) => JSON.parse(line));
const suites = new Map();
const tests = new Map();
const completed = new Map();
assert.equal(events.at(-1)?.type, "done");
assert.equal(events.at(-1)?.success, true);
for (const event of events) {
  if (event.type === "suite" && event.suite.path)
    suites.set(event.suite.id, basename(event.suite.path));
  if (event.type === "testStart") tests.set(event.test.id, event.test);
  if (event.type !== "testDone" || event.hidden) continue;
  const test = tests.get(event.testID);
  const suite = suites.get(test.suiteID);
  assert.equal(event.result, "success", test.name);
  assert.equal(event.skipped, false, test.name);
  assert.ok(suite, test.name);
  const records = completed.get(suite) ?? [];
  records.push(test.name);
  completed.set(suite, records);
}

assert.deepEqual([...completed.keys()].sort(), Object.keys(baseline).sort());
let count = 0;
const counts = { web: 0, contrato: 0, retiro: 0 };
for (const [suite, record] of Object.entries(baseline)) {
  assert.deepEqual(
    completed.get(suite).sort(),
    [...record.casos].sort(),
    suite,
  );
  assert.ok(
    Object.hasOwn(counts, record.criterio) && record.evidencia.length,
    suite,
  );
  for (const evidence of record.evidencia) {
    const [group, file] = evidence.split("/");
    const path = group === "tool" ? tools.get(file) : folders[group] + file;
    assert.ok(path && existsSync(new URL(path, root)), evidence);
  }
  count += record.casos.length;
  counts[record.criterio] += record.casos.length;
}
assert.equal(count, 171);
console.log(
  JSON.stringify({
    suites: completed.size,
    pruebas: count,
    omitidas: 0,
    ...counts,
  }),
);
