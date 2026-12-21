// `_deploy.yml`'s rehearsal boots and pre-migration backup (#7639), held in
// place. The scripts' verdicts are tested beside each script; this file pins
// where the workflow runs them, on what, and what stops the apply, and runs
// the steps' own shell with `node`, `docker` and the backup script stubbed.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { workflowJobs, workflowSteps } from "./helpers/workflow-yaml.mjs";

const SHARED = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", ".github", "workflows", "_deploy.yml");
const deploySteps = () => workflowSteps(SHARED).filter((s) => s.jobId === "deploy");
const step = (name) => {
  const found = deploySteps().filter((s) => s.name === name);
  assert.equal(found.length, 1, `the deploy job has ${found.length} steps named "${name}"`);
  return found[0];
};
const at = (name) => deploySteps().findIndex((s) => s.name === name);

const PENDING = "steps.pending.outputs.count != '0'";
const LIST = "List the pending migrations";
const READ_DESTINATION = "Read the offsite backup destination from Infisical staging (production)";
const KEEP_DESTINATION = "Keep only the offsite backup destination (production)";
const BOOT_NEW = "Boot the new API on the rehearsed database";
const BOOT_PREVIOUS = "Boot the build serving today on the rehearsed database";
const BACKUP = "Back up before a migration that removes data";
const MIRROR_STEP = "Send this job's Docker Hub pulls through mirror.gcr.io";
const BUILD_API_IMAGE = "Build the API image";
const NEW_SHA = "1111111111111111111111111111111111111111";
const OLD_SHA = "2222222222222222222222222222222222222222";

/** A step's `run: |` script, as bash would get it. */
function scriptOf(name) {
  const lines = step(name).body.split("\n");
  const runAt = lines.findIndex((l) => /^\s*run: \|\s*$/.test(l));
  assert.notEqual(runAt, -1, `"${name}" has no run: | block`);
  const indent = lines[runAt].match(/^\s*/)[0].length + 2;
  return lines.slice(runAt + 1).map((l) => l.slice(indent)).join("\n");
}

/**
 * Run a step's script in a scratch directory with `stubs` (name → bash body)
 * first on PATH. Every stub appends `<name> <args>` and its env's interesting
 * names to calls.log. Returns the exit code, output, calls and the directory.
 */
function runStep(name, env, stubs = {}, setup = () => {}) {
  const dir = mkdtempSync(join(tmpdir(), "rehearsal-step-"));
  const bin = join(dir, "bin");
  mkdirSync(bin);
  setup(dir);
  const log = join(dir, "calls.log");
  for (const [cmd, body] of Object.entries({ node: "", docker: "", ...stubs })) {
    const file = join(bin, cmd);
    writeFileSync(
      file,
      `#!/bin/bash\necho "${cmd} $* | IMAGE=\${IMAGE:-} BOOT_LABEL=\${BOOT_LABEL:-} EXPECTED_COMMIT=\${EXPECTED_COMMIT:-} REVISION=\${REVISION:-}" >> "${log}"\n${body}\n`,
    );
    chmodSync(file, 0o755);
  }
  const summary = join(dir, "summary.md");
  writeFileSync(summary, "");
  // By path: a `bash` stub on PATH stands in for the step's own `bash` calls.
  const result = spawnSync("/bin/bash", ["-c", scriptOf(name)], {
    encoding: "utf8",
    cwd: dir,
    env: { PATH: `${bin}:${process.env.PATH}`, GITHUB_STEP_SUMMARY: summary, GITHUB_WORKSPACE: dir, RUNNER_TEMP: dir, ...env },
  });
  const calls = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean) : [];
  return { code: result.status, out: `${result.stdout}${result.stderr}`, calls, dir, summary: readFileSync(summary, "utf8") };
}

describe("where the deploy job rehearses, boots and backs up", () => {
  it("lists, rehearses, builds, boots both builds, and backs up right before the apply", () => {
    const order = [
      "Checkout the commit to deploy",
      MIRROR_STEP,
      "Inject staging secrets from Infisical",
      "Inject production secrets from Infisical",
      LIST,
      READ_DESTINATION,
      KEEP_DESTINATION,
      "Check out the commit being deployed",
      "Start disposable Supabase stack",
      "Rehearse the migration against the environment's applied state",
      "Fence — the working tree must be intact before anything is applied",
      BUILD_API_IMAGE,
      BOOT_NEW,
      BOOT_PREVIOUS,
      "Stop the disposable Supabase stack",
      "Run migrations (dry-run)",
      "Stop here (dry run only)",
      BACKUP,
      "Run migrations (apply)",
    ];
    const indexes = order.map((name) => {
      assert.ok(at(name) >= 0, `no step "${name}"`);
      return at(name);
    });
    for (let k = 1; k < order.length; k += 1) assert.ok(indexes[k - 1] < indexes[k], `"${order[k - 1]}" must run before "${order[k]}"`);
  });

  it("has no job but deploy: the backup is inside it, after the approval and the lock", () => {
    assert.deepEqual(workflowJobs(SHARED).map((j) => j.jobId), ["deploy"]);
  });

  it("lists the pending migrations from the deployed commit's objects, with the trusted copy, on every run", () => {
    const list = step(LIST);
    assert.equal(list.if ?? null, null);
    assert.equal(list.env.get("MIGRATIONS_REF"), "${{ inputs.sha }}");
    assert.match(list.body, /run: node "\$TRUSTED_CI\/classify-migration-risk\.mjs"/);
  });

  it("boots whenever something is pending, both environments, dry runs included", () => {
    for (const name of [BOOT_NEW, BOOT_PREVIOUS]) assert.equal(step(name).if, PENDING, name);
    assert.equal(step("Start disposable Supabase stack").if, `inputs.environment == 'production' || ${PENDING}`);
  });

  it("hands the boots no secret by name", () => {
    for (const name of [BOOT_NEW, BOOT_PREVIOUS]) {
      assert.doesNotMatch(step(name).body, /secrets\./, name);
      for (const [key] of step(name).env) assert.doesNotMatch(key, /KEY|SECRET|TOKEN|PASSWORD/, `${name} passes ${key}`);
    }
  });

  it("rehearses staging against staging's own applied state", () => {
    const replay = step("Rehearse the migration against the environment's applied state");
    assert.equal(replay.env.get("TARGET_ENVIRONMENT"), "${{ inputs.environment }}");
    assert.match(replay.body, /check-migration-replay\.mjs --label "\$TARGET_ENVIRONMENT"/);
  });

  it("reads production's destination into a file, never the job env, only when something removes data", () => {
    const read = step(READ_DESTINATION);
    const cond = "inputs.environment == 'production' && steps.pending.outputs.removes_data == 'true'";
    assert.equal(read.if, cond);
    assert.equal(step(KEEP_DESTINATION).if, cond);
    assert.match(read.body, /uses: \.\/\.github\/actions\/infisical-secrets/);
    assert.match(read.body, /env-slug: "staging"/);
    assert.match(read.body, /export-file: "\/\.offsite-backup-destination\.env"/);
  });

  it("backs up on every real run with a migration that removes data, never on a dry run", () => {
    const backup = step(BACKUP);
    assert.equal(backup.if, "${{ !inputs.dry_run && steps.pending.outputs.removes_data == 'true' }}");
    assert.match(backup.body, /bash "\$TRUSTED_CI\/db-offsite-backup\.sh" dump "\$TARGET_ENVIRONMENT" "\$LABEL"/);
  });
});

describe("the boot steps, run", () => {
  const base = { TARGET_ENVIRONMENT: "staging", DEPLOY_SHA: NEW_SHA, PENDING_FILES: "a.sql", TRUSTED_SHA: NEW_SHA, TRUSTED_CI: "/trusted" };

  it("the new build: boots the image this run built", () => {
    const run = runStep(BOOT_NEW, { ...base, API_IMAGE_BUILT: "true", CLOUD_RUN_IMAGE: "reg/api" });
    assert.equal(run.code, 0, run.out);
    assert.deepEqual(run.calls, [`node /trusted/boot-api-on-rehearsal.mjs | IMAGE=reg/api:${NEW_SHA} BOOT_LABEL=new EXPECTED_COMMIT=${NEW_SHA} REVISION=`]);
  });

  it("the new build: says not applicable, and boots nothing, when the run built no image", () => {
    const run = runStep(BOOT_NEW, { ...base, API_IMAGE_BUILT: "false", CLOUD_RUN_IMAGE: "reg/api" });
    assert.equal(run.code, 0, run.out);
    assert.deepEqual(run.calls, []);
    assert.match(run.summary, /Not applicable: this run ships no new API build/);
  });

  it("the new build: fails when the boot fails", () => {
    const run = runStep(BOOT_NEW, { ...base, API_IMAGE_BUILT: "true", CLOUD_RUN_IMAGE: "reg/api" }, { node: "exit 1" });
    assert.equal(run.code, 1);
  });

  /** `node` stubbed per script: the serving list, the token, and the boot. */
  const servingNode = (serving) =>
    [
      'case "$1" in',
      `  */live-api-image.mjs) printf '%b' "${serving}" > "$SERVING_FILE" ;;`,
      '  */gcp-access-token.mjs) echo tok > "$TOKEN_FILE" ;;',
      "esac",
    ].join("\n");
  const previousEnv = { ...base, CLOUD_RUN_IMAGE: "reg/api" };

  it("the serving build: pulls each serving image by digest and boots it with its own commit", () => {
    const run = runStep(BOOT_PREVIOUS, { ...previousEnv, API_IMAGE_BUILT: "true" }, { node: servingNode(`rev-a reg/api@sha256:aa ${OLD_SHA} 100\\n`) });
    assert.equal(run.code, 0, run.out);
    const boots = run.calls.filter((c) => c.startsWith("node /trusted/boot-api-on-rehearsal.mjs"));
    assert.deepEqual(boots, [`node /trusted/boot-api-on-rehearsal.mjs | IMAGE=reg/api@sha256:aa BOOT_LABEL=previous EXPECTED_COMMIT=${OLD_SHA} REVISION=rev-a`]);
    assert.ok(run.calls.some((c) => c.startsWith("docker pull --quiet reg/api@sha256:aa")));
    assert.ok(run.calls.some((c) => c.startsWith("docker login --username oauth2accesstoken --password-stdin reg")));
  });

  it("the serving build: skips a revision on this run's commit only when the new build was booted", () => {
    const serving = `rev-a reg/api@sha256:aa ${NEW_SHA} 100\\n`;
    const skipped = runStep(BOOT_PREVIOUS, { ...previousEnv, API_IMAGE_BUILT: "true" }, { node: servingNode(serving) });
    assert.equal(skipped.code, 0, skipped.out);
    assert.equal(skipped.calls.filter((c) => c.includes("boot-api-on-rehearsal")).length, 0);
    const booted = runStep(BOOT_PREVIOUS, { ...previousEnv, API_IMAGE_BUILT: "false" }, { node: servingNode(serving) });
    assert.equal(booted.code, 0, booted.out);
    assert.equal(booted.calls.filter((c) => c.includes("boot-api-on-rehearsal")).length, 1, "nothing else booted it");
  });

  it("the serving build: fails when the serving list can't be read", () => {
    const run = runStep(BOOT_PREVIOUS, { ...previousEnv, API_IMAGE_BUILT: "true" }, { node: 'case "$1" in */live-api-image.mjs) exit 1 ;; esac' });
    assert.equal(run.code, 1);
    assert.equal(run.calls.filter((c) => c.includes("boot-api-on-rehearsal")).length, 0);
  });
});

describe("production's offsite destination, run", () => {
  it("keeps the four names, masks them, and deletes staging's file", () => {
    const dir = mkdtempSync(join(tmpdir(), "destination-"));
    try {
      const source = join(dir, ".offsite-backup-destination.env");
      writeFileSync(
        source,
        ["SUPABASE_URL='https://staging.example'", "BACKUP_S3_ENDPOINT='https://r2.example'", "BACKUP_S3_BUCKET='frapp-backups'", "BACKUP_S3_ACCESS_KEY_ID='key id'", "BACKUP_S3_SECRET_ACCESS_KEY='s3cr3t'"].join("\n"),
      );
      const destination = join(dir, "kept.env");
      const result = spawnSync("bash", ["-c", scriptOf(KEEP_DESTINATION)], {
        encoding: "utf8",
        env: { PATH: process.env.PATH, GITHUB_WORKSPACE: dir, DESTINATION_FILE: destination },
      });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(existsSync(source), false, "staging's file is deleted");
      assert.equal(statSync(destination).mode & 0o077, 0, "only the runner's user can read it");
      const kept = spawnSync("bash", ["-c", `set -a; . "${destination}"; env`], { encoding: "utf8" }).stdout;
      assert.match(kept, /^BACKUP_S3_ACCESS_KEY_ID=key id$/m);
      assert.match(kept, /^BACKUP_S3_SECRET_ACCESS_KEY=s3cr3t$/m);
      assert.doesNotMatch(readFileSync(destination, "utf8"), /SUPABASE_URL/);
      assert.match(result.stdout, /^::add-mask::s3cr3t$/m);
      assert.doesNotMatch(result.stdout.replace(/^::add-mask::.*$/gm, ""), /s3cr3t/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the backup before the apply, run", () => {
  const backupStub = 'echo "BUCKET=${BACKUP_S3_BUCKET:-} DB_BACKUP_SH=${DB_BACKUP_SH:-} ENVIRONMENTS_JSON=${ENVIRONMENTS_JSON:-}" >> "$RUNNER_TEMP/backup.env.log"';

  it("staging dumps from its own environment, named by the time, and links the dump in the summary", () => {
    const run = runStep(BACKUP, { TARGET_ENVIRONMENT: "staging", TRUSTED_CI: "/trusted", BACKUP_S3_BUCKET: "b" }, { bash: backupStub });
    assert.equal(run.code, 0, run.out);
    const [call] = run.calls;
    assert.match(call, /^bash \/trusted\/db-offsite-backup\.sh dump staging \d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z /);
    assert.match(readFileSync(join(run.dir, "backup.env.log"), "utf8"), /BUCKET=b DB_BACKUP_SH=\/trusted\/db-backup\.sh ENVIRONMENTS_JSON=\/trusted\/environments\.json/);
    assert.match(run.summary, /`staging\/\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z\/` in the offsite bucket/);
  });

  it("production reads the kept destination, then deletes it", () => {
    const dir = mkdtempSync(join(tmpdir(), "backup-prod-"));
    try {
      const destination = join(dir, "kept.env");
      writeFileSync(destination, "BACKUP_S3_BUCKET=prod-bucket\n");
      const run = runStep(BACKUP, { TARGET_ENVIRONMENT: "production", TRUSTED_CI: "/trusted", DESTINATION_FILE: destination }, { bash: backupStub });
      assert.equal(run.code, 0, run.out);
      assert.match(readFileSync(join(run.dir, "backup.env.log"), "utf8"), /BUCKET=prod-bucket/);
      assert.equal(existsSync(destination), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("stops the run when the dump fails", () => {
    const run = runStep(BACKUP, { TARGET_ENVIRONMENT: "staging", TRUSTED_CI: "/trusted" }, { bash: "exit 1" });
    assert.equal(run.code, 1);
    assert.equal(run.summary, "");
  });
});

describe("the Docker daemon mirror and API image build step", () => {
  it("configures the daemon mirror inline with no uses: and no script from the checkout", () => {
    const mirror = step(MIRROR_STEP);
    assert.doesNotMatch(mirror.body, /^\s*uses:/m, "mirror step must not use an action");
    const script = scriptOf(MIRROR_STEP);
    assert.doesNotMatch(script, /(?:^|\s)(?:\.\/|scripts\/|node\s|bash\s)/m, "mirror step must not invoke checkout scripts");
    assert.match(script, /\/etc\/docker\/daemon\.json/);
    assert.match(script, /https:\/\/mirror\.gcr\.io/);
  });

  it("Build the API image removes docker tag and explicit mirror.gcr.io/library/ pulls", () => {
    const build = step(BUILD_API_IMAGE);
    assert.doesNotMatch(build.body, /\bdocker tag\b/);
    assert.doesNotMatch(build.body, /mirror\.gcr\.io\/library\//);
  });

  const buildEnv = {
    DEPLOY_ENVIRONMENT: "staging",
    DRY_RUN: "true",
    DEPLOY_SHA: NEW_SHA,
    CLOUD_RUN_IMAGE: "us-central1-docker.pkg.dev/frapp/frapp/api",
    GITHUB_SERVER_URL: "https://github.com",
    GITHUB_REPOSITORY: "frapplive/Frapp",
  };

  for (const [label, fromRef] of [
    ["digest-pinned FROM", `node:24-alpine@sha256:${"a".repeat(64)}`],
    ["tag-only rollback FROM", "node:24-alpine"],
  ]) {
    it(`Build the API image pulls $BASE as written and reaches docker build for a ${label}`, () => {
      const run = runStep(
        BUILD_API_IMAGE,
        buildEnv,
        { sleep: "" },
        (dir) => {
          mkdirSync(join(dir, "apps", "api"), { recursive: true });
          writeFileSync(join(dir, "apps", "api", "Dockerfile"), `FROM ${fromRef} AS deps\n`);
        },
      );
      try {
        assert.equal(run.code, 0, run.out);
        assert.ok(
          run.calls.some((c) => c.startsWith(`docker pull --quiet ${fromRef} |`)),
          `expected docker pull --quiet ${fromRef}, got: ${JSON.stringify(run.calls)}`,
        );
        assert.ok(
          run.calls.every((c) => !c.startsWith("docker tag ")),
          `unexpected docker tag call: ${JSON.stringify(run.calls)}`,
        );
        assert.ok(
          run.calls.some((c) => c.startsWith("docker build --file apps/api/Dockerfile ")),
          `expected docker build call, got: ${JSON.stringify(run.calls)}`,
        );
      } finally {
        rmSync(run.dir, { recursive: true, force: true });
      }
    });
  }

  it("Build the API image fails after four failed pulls without reaching docker build", () => {
    const fromRef = `node:24-alpine@sha256:${"a".repeat(64)}`;
    const run = runStep(
      BUILD_API_IMAGE,
      buildEnv,
      {
        sleep: "",
        docker: 'if [ "$1" = "pull" ]; then exit 1; fi',
      },
      (dir) => {
        mkdirSync(join(dir, "apps", "api"), { recursive: true });
        writeFileSync(join(dir, "apps", "api", "Dockerfile"), `FROM ${fromRef} AS deps\n`);
      },
    );
    try {
      assert.equal(run.code, 1);
      assert.equal(run.calls.filter((c) => c.startsWith(`docker pull --quiet ${fromRef} |`)).length, 4);
      assert.equal(run.calls.filter((c) => c.startsWith("docker build ")).length, 0);
      assert.match(run.out, /::error::/);
    } finally {
      rmSync(run.dir, { recursive: true, force: true });
    }
  });
});
