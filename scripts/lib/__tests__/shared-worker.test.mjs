// Spec files that share a process can't reach each other (#8796):
// `scripts/vitest/shared-worker-runner.mjs`, run for real on two small suites.
//
// Not under `scripts/ci/__tests__/`, because that suite runs with no `npm ci`.
import { it } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const root = join(import.meta.dirname, "shared-worker");
const vitest = join(
  dirname(createRequire(import.meta.url).resolve("vitest/package.json")),
  "vitest.mjs",
);

const run = (suite, maxWorkers) =>
  new Promise((resolve) => {
    execFile(
      process.execPath,
      [
        ...[vitest, "run", suite, "--root", root, "--reporter=json"],
        `--maxWorkers=${maxWorkers}`,
      ],
      { env: { ...process.env, CI: "true" } },
      (_, stdout, stderr) => {
        const json = stdout.slice(stdout.indexOf('{"'));
        assert.ok(json, `vitest printed no report:\n${stdout}\n${stderr}`);
        resolve(JSON.parse(json).testResults);
      },
    );
  });

for (const [processes, handedOver] of [
  [1, "all at once"],
  // Vitest does more between these, such as loading the runner again.
  [2, "one at a time"],
])
  it(`starts each file as if it had the process to itself, ${handedOver}`, async () => {
    const files = await run("leaks", processes);
    assert.equal(files.length, 3);
    for (const { name, assertionResults } of files) {
      assert.equal(assertionResults.length, 4, name);
      for (const { title, status, failureMessages } of assertionResults)
        assert.equal(status, "passed", `${name} ${title}\n${failureMessages}`);
    }
    const used = files.map(({ assertionResults: [first] }) => first.title);
    assert.equal(new Set(used).size, processes, used);
  });

it("names the file that left React waiting, in every file after it", async () => {
  const files = await run("stuck", 1);
  assert.equal(files.length, 2);
  const after = files.find(({ message }) => message.startsWith("Not run"));
  const culprit = files.find((file) => file !== after);
  assert.equal(culprit.assertionResults[0].status, "failed");
  const named = /^Not run: a test in (\S+) never finished its act\(\)/.exec(
    after.message,
  )[1];
  assert.ok(culprit.name.endsWith(named), `${named} is not ${culprit.name}`);
});
