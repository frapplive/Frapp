// `_deploy.yml`'s rehearsal boots and pre-migration backup (#7639), held in
// place. The scripts' verdicts are tested beside each script; this file pins
// where the workflow runs them, on what, and what stops the apply.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { workflowJobs, workflowSteps } from "./helpers/workflow-yaml.mjs";

const SHARED = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", ".github", "workflows", "_deploy.yml");
const text = readFileSync(SHARED, "utf8");
const stepsOf = (jobId) => workflowSteps(SHARED).filter((s) => s.jobId === jobId);
const deploySteps = () => stepsOf("deploy");
const step = (name, jobId = "deploy") => {
  const found = stepsOf(jobId).filter((s) => s.name === name);
  assert.equal(found.length, 1, `${jobId} has ${found.length} steps named "${name}"`);
  return found[0];
};
const at = (name) => deploySteps().findIndex((s) => s.name === name);
const job = (id) => workflowJobs(SHARED).find((j) => j.jobId === id);

const PENDING = "steps.pending.outputs.count != '0'";
const BOOT_NEW = "Boot the new API on the rehearsed database";
const BOOT_PREVIOUS = "Boot the build serving today on the rehearsed database";
const CHECK_BACKUP = "Check a backup precedes a migration that removes data";

describe("the rehearsal boots", () => {
  it("boot both builds after the stack holds the pending migrations and the image is built, and before the stack stops", () => {
    const order = [
      "List the pending migrations",
      "Start disposable Supabase stack",
      "Rehearse the migration against the environment's applied state",
      "Fence — the working tree must be intact before anything is applied",
      "Build the API image",
      BOOT_NEW,
      BOOT_PREVIOUS,
      "Stop the disposable Supabase stack",
      "Run migrations (dry-run)",
      CHECK_BACKUP,
      "Run migrations (apply)",
    ];
    const indexes = order.map((name) => {
      assert.ok(at(name) >= 0, `no step "${name}"`);
      return at(name);
    });
    for (let k = 1; k < order.length; k += 1) assert.ok(indexes[k - 1] < indexes[k], `"${order[k - 1]}" must run before "${order[k]}"`);
  });

  it("run whenever something is pending, in both environments, dry runs included", () => {
    for (const name of [BOOT_NEW, BOOT_PREVIOUS]) assert.equal(step(name).if, PENDING, name);
    assert.equal(step("Start disposable Supabase stack").if, `inputs.environment == 'production' || ${PENDING}`);
  });

  it("run the trusted copy of their scripts, never the deployed tree's", () => {
    for (const name of [BOOT_NEW, BOOT_PREVIOUS, "List the pending migrations"]) {
      const s = step(name);
      assert.equal(s.env.get("TRUSTED_CI"), "${{ runner.temp }}/trusted-ci", name);
      assert.doesNotMatch(s.body, /node scripts\/ci\//, `${name} runs the deployed tree's copy`);
    }
    assert.match(step(BOOT_NEW).body, /node "\$TRUSTED_CI\/boot-api-on-rehearsal\.mjs"/);
    assert.match(step(BOOT_PREVIOUS).body, /node "\$TRUSTED_CI\/live-api-image\.mjs"/);
    assert.match(step(BOOT_PREVIOUS).body, /node "\$TRUSTED_CI\/boot-api-on-rehearsal\.mjs"/);
  });

  it("boot the image this run built, and each image that serves today by its digest and commit", () => {
    assert.match(step(BOOT_NEW).body, /IMAGE="\$CLOUD_RUN_IMAGE:\$DEPLOY_SHA" BOOT_LABEL=new EXPECTED_COMMIT="\$DEPLOY_SHA"/);
    assert.equal(step(BOOT_NEW).env.get("API_IMAGE_BUILT"), "${{ steps.api-image.outcome == 'success' }}");
    const previous = step(BOOT_PREVIOUS).body;
    assert.match(previous, /while read -r REVISION IMAGE COMMIT PERCENT; do/);
    assert.match(previous, /docker pull --quiet "\$IMAGE"/);
    assert.match(previous, /BOOT_LABEL=previous EXPECTED_COMMIT="\$COMMIT"/);
  });

  it("hand the boot no secret by name: the container gets the stack's values only", () => {
    for (const name of [BOOT_NEW, BOOT_PREVIOUS]) {
      assert.doesNotMatch(step(name).body, /secrets\./, name);
      for (const [key] of step(name).env) assert.doesNotMatch(key, /KEY|SECRET|TOKEN|PASSWORD/, `${name} passes ${key}`);
    }
  });

  it("rehearse staging against staging's own applied state", () => {
    const replay = step("Rehearse the migration against the environment's applied state");
    assert.equal(replay.env.get("TARGET_ENVIRONMENT"), "${{ inputs.environment }}");
    assert.match(replay.body, /check-migration-replay\.mjs --label "\$TARGET_ENVIRONMENT"/);
  });
});

describe("the backup before a migration that removes data", () => {
  it("is one job per environment, under the environment db-backup.yml uses, and the deploy waits for it", () => {
    assert.equal(job("backup-staging").keys.get("environment"), "staging");
    assert.equal(job("backup-staging").keys.get("if"), "inputs.environment == 'staging'");
    assert.equal(job("backup-production").keys.get("environment"), "production-backup");
    assert.equal(job("backup-production").keys.get("if"), "inputs.environment == 'production'");
    const deploy = job("deploy");
    assert.match(text, /^ {4}needs: \[backup-staging, backup-production\]$/m);
    assert.equal(
      deploy.keys.get("if"),
      "${{ !cancelled() && (needs.backup-staging.result == 'success' || needs.backup-production.result == 'success') }}",
    );
  });

  it("injects as db-backup.yml does: staging alone, or staging then prod with the bucket preserved", () => {
    const injects = (id) => stepsOf(id).filter((s) => /infisical-secrets/.test(s.body)).map((s) => s.body.match(/env-slug: "(\w+)"/)[1]);
    assert.deepEqual(injects("backup-staging"), ["staging"]);
    assert.deepEqual(injects("backup-production"), ["staging", "prod"]);
    assert.match(step("Inject production secrets from Infisical", "backup-production").body, /preserve-nonempty: "BACKUP_S3_ENDPOINT,BACKUP_S3_BUCKET,BACKUP_S3_ACCESS_KEY_ID,BACKUP_S3_SECRET_ACCESS_KEY"/);
  });

  it("runs nothing from the deployed commit: it reads that commit's migrations from git's object store", () => {
    for (const id of ["backup-staging", "backup-production"]) {
      const checkout = step("Check out the trusted ref", id);
      assert.doesNotMatch(checkout.body, /ref:/, `${id} checks out something other than the trusted ref`);
      assert.match(step("Fetch the commit being deployed", id).body, /git fetch --no-tags --depth=1 origin "\$DEPLOY_SHA"/);
      const list = step("List the pending migrations", id);
      assert.equal(list.env.get("MIGRATIONS_REF"), "${{ inputs.sha }}");
      assert.doesNotMatch(stepsOf(id).map((s) => s.body).join("\n"), /git checkout/);
    }
  });

  it("dumps only when something removes data, and never on a dry run", () => {
    assert.equal(step("Dump, upload, verify and prune", "backup-staging").if, "steps.pending.outputs.removes_data == 'true'");
    assert.equal(step("Dump, upload, verify and prune", "backup-production").if, "${{ steps.pending.outputs.removes_data == 'true' && !inputs.dry_run }}");
    for (const id of ["backup-staging", "backup-production"]) {
      assert.match(step("Dump, upload, verify and prune", id).body, /uses: \.\/\.github\/actions\/db-offsite-backup/);
      assert.equal(job(id).keys.get("outputs").get("label"), "${{ steps.backup.outputs.label }}");
    }
  });

  it("is checked again before the apply, on every real run", () => {
    const check = step(CHECK_BACKUP);
    assert.equal(check.if, "${{ !inputs.dry_run }}");
    assert.equal(check.env.get("REMOVES_DATA"), "${{ steps.pending.outputs.removes_data }}");
    assert.equal(check.env.get("BACKUP_LABEL"), "${{ needs.backup-staging.outputs.label }}${{ needs.backup-production.outputs.label }}");
  });
});

/** The pre-apply check's `run: |` script, run as bash with `env`. */
function runCheck(env) {
  const body = step(CHECK_BACKUP).body;
  const lines = body.split("\n");
  const runAt = lines.findIndex((l) => /^\s*run: \|\s*$/.test(l));
  const indent = lines[runAt].match(/^\s*/)[0].length + 2;
  const script = lines.slice(runAt + 1).map((l) => l.slice(indent)).join("\n");
  const dir = mkdtempSync(join(tmpdir(), "backup-check-"));
  try {
    const summary = join(dir, "summary.md");
    writeFileSync(summary, "");
    const result = spawnSync("bash", ["-c", script], {
      encoding: "utf8",
      env: { PATH: process.env.PATH, GITHUB_STEP_SUMMARY: summary, TARGET_ENVIRONMENT: "production", ...env },
    });
    return { code: result.status, out: `${result.stdout}${result.stderr}`, summary: readFileSync(summary, "utf8") };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("the pre-apply backup check, run", () => {
  it("passes when nothing removes data", () => {
    const { code, out } = runCheck({ REMOVES_DATA: "false", BACKUP_LABEL: "" });
    assert.equal(code, 0, out);
  });

  it("stops the apply when something removes data and no backup was taken", () => {
    const { code, out } = runCheck({ REMOVES_DATA: "true", BACKUP_LABEL: "" });
    assert.equal(code, 1);
    assert.match(out, /::error::A pending migration removes data .* took no backup/);
  });

  it("links the backup in the summary when one was taken", () => {
    const { code, summary } = runCheck({ REMOVES_DATA: "true", BACKUP_LABEL: "2026-12-11T08-00-00Z" });
    assert.equal(code, 0);
    assert.match(summary, /`production\/2026-12-11T08-00-00Z\/` in the offsite bucket/);
  });
});
