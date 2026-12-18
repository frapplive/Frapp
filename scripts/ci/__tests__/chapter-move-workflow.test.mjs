// chapter-move.yml (#7334): `plan` writes nothing, and `move` runs only on
// three yeses, in the order that leaves a way back. These pin the shape a
// careless edit would break, since the workflow runs once and for real.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { stepRunScript, workflowJobs, workflowSteps } from "./helpers/workflow-yaml.mjs";

const WORKFLOW = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", ".github", "workflows", "chapter-move.yml");
const job = (id) => workflowJobs(WORKFLOW).find((j) => j.jobId === id);
const steps = (id) => workflowSteps(WORKFLOW).filter((s) => s.jobId === id);
const scripts = (id) => steps(id).filter((s) => /\n\s+run: \|/.test(s.body)).map((s) => [s.name, stepRunScript(s)]);

describe("chapter-move.yml", () => {
  it("has the two jobs, each in production with no deployment record", () => {
    assert.deepEqual(workflowJobs(WORKFLOW).map((j) => j.jobId), ["plan", "move"]);
    for (const id of ["plan", "move"]) {
      const env = job(id).keys.get("environment");
      assert.equal(env.get("name"), "production", id);
      assert.equal(env.get("deployment"), "false", id);
    }
  });

  it("runs plan by default, move only from main, chosen and typed, and files from main", () => {
    assert.equal(job("plan").if, "github.ref == 'refs/heads/main' && inputs.action == 'plan'");
    assert.equal(
      job("move").if,
      "github.ref == 'refs/heads/main' && ((inputs.action == 'move' && inputs.confirm == 'move staging into production') || inputs.action == 'files')",
    );
  });

  it("files never dumps, backs up or loads: only move does", () => {
    for (const name of ["Back up production", "Plan, then load staging's data into production"]) {
      assert.equal(steps("move").find((s) => s.name === name).if, "${{ inputs.action == 'move' }}", name);
    }
    const stage = steps("move").find((s) => s.name === "Dump staging, and keep the offsite destination");
    assert.equal(stage.env.get("DUMP_DIR"), "${{ inputs.action == 'move' && format('{0}/dump', runner.temp) || '-' }}");
  });

  it("gives the files step's aws CLI the offsite keys", () => {
    const files = stepRunScript(steps("move").find((s) => s.name === "Copy the files from staging's offsite mirror"));
    for (const line of [
      'export AWS_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY_ID"',
      'export AWS_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_ACCESS_KEY"',
      'export AWS_DEFAULT_REGION="${BACKUP_S3_REGION:-auto}"',
    ]) {
      assert.ok(files.indexOf(line) >= 0 && files.indexOf(line) < files.indexOf("storage-backup-run.mjs"), line);
    }
  });

  it("plan holds nothing that writes", () => {
    const text = scripts("plan").map(([, s]) => s).join("\n");
    assert.doesNotMatch(text, /--force|DB_RESTORE_ALLOW_PRODUCTION|STORAGE_MOVE_ALLOW_PRODUCTION|chapter-move-run\.mjs move|app-review-seed/);
  });

  it("move backs production up, plans, loads, copies the files, then swaps the App Review login, in that order", () => {
    const names = steps("move").map((s) => s.name);
    const order = [
      "Dump staging, and keep the offsite destination",
      "Inject production secrets from Infisical",
      "Back up production",
      "Plan, then load staging's data into production",
      "Copy the files from staging's offsite mirror",
      "Remove staging's App Review login, then seed production's",
      "Remove the dump and the destination file",
    ];
    const at = order.map((n) => names.indexOf(n));
    assert.ok(at.every((i) => i >= 0), `missing: ${order.filter((_, k) => at[k] < 0)}`);
    assert.deepEqual([...at].sort((a, b) => a - b), at, "steps out of order");
    const load = stepRunScript(steps("move").find((s) => s.name === order[3]));
    const planAt = load.indexOf("chapter-move-run.mjs plan");
    const moveAt = load.indexOf("chapter-move-run.mjs move");
    assert.ok(planAt >= 0 && moveAt > planAt, "the plan runs, and can refuse, before the load");
    assert.match(load, /DB_RESTORE_ALLOW_PRODUCTION=true \\\n\s+node scripts\/chapter-move-run\.mjs move .*--force --private-data/);
    assert.match(load, /link-db-url\.sh production\)/);
    assert.match(stepRunScript(steps("move").find((s) => s.name === order[4])), /STORAGE_MOVE_ALLOW_PRODUCTION=true node scripts\/storage-backup-run\.mjs move --from-prefix storage$/m);
    assert.match(stepRunScript(steps("move").find((s) => s.name === order[2])), /db-offsite-backup\.sh dump production "\$LABEL"/);
    assert.equal(steps("move").find((s) => s.name === order[6]).if, "always()");
    // The owner chose (2026-12-18) to remove the login the load copies from staging.
    assert.match(stepRunScript(steps("move").find((s) => s.name === order[5])), /app-review-seed\.sh --remove-copied-login$/m);
  });
});
