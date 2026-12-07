import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

/**
 * Pins that `api-docker-build`'s GitHub Actions cache export can't fail the
 * job (#6823). On 2026-12-04 the image built, then "exporting to GitHub
 * Actions Cache" ended in "error writing layer blob: not_found" and dropped
 * #6819 from the merge queue. BuildKit's `ignore-error=true` on `cache-to`
 * makes that a warning; a failed image build still fails the step. Nothing
 * else notices if a later edit (ADR-15's `mode=min` trigger, an action bump)
 * drops it, so this does.
 */

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const CI_YML = join(REPO_ROOT, ".github/workflows/ci.yml");

function jobBody(yaml, jobId) {
  const lines = yaml.split("\n");
  const start = lines.findIndex((line) => line === `  ${jobId}:`);
  assert.notEqual(start, -1, `${jobId} job not found in ci.yml`);
  const body = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^  [A-Za-z0-9_-]+:/.test(lines[i])) break;
    body.push(lines[i]);
  }
  return body.join("\n");
}

test("every api-docker-build cache-to entry ignores export errors — #6823", () => {
  const job = jobBody(readFileSync(CI_YML, "utf8"), "api-docker-build");
  const entries = [...job.matchAll(/^\s+cache-to:\s*(.+)$/gm)].map((m) => m[1].trim());
  assert.ok(entries.length > 0, "api-docker-build has no cache-to line");
  for (const entry of entries) {
    assert.match(
      entry,
      /(^|,)ignore-error=true(,|$)/,
      `cache-to "${entry}" lacks ignore-error=true, so a refused cache write fails the job`,
    );
  }
});
