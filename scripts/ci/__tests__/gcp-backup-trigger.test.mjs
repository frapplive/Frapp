import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { MONITORS } from "../sentry-cron-checkin.mjs";

/**
 * `scripts/gcp/backup-trigger.sh` makes the Cloud Scheduler job that starts
 * Nightly Backup at 06:30 UTC (FRAPP-API-6, 2026-11-30). It only runs by hand
 * in Cloud Shell, so these run it against a stub `gcloud` and `curl` and pin
 * what a mistake would cost: the job's schedule drifting from the workflow's
 * and the Sentry monitor's, the token reaching a command line, a project that
 * isn't production's, a token that can't read the workflow, and a rerun duplicating.
 */

const repoRoot = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..");
const SCRIPT = join(repoRoot, "scripts", "gcp", "backup-trigger.sh");
const TOKEN = "github_pat_TESTONLY_never_on_argv";

const GCLOUD = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$LOG"
for a in "$@"; do case "$a" in --flags-file=*) cp "\${a#--flags-file=}" "$LOG.flags" ;; --message-body-from-file=*) cp "\${a#--message-body-from-file=}" "$LOG.body" ;; esac; done
case "$*" in
  *"projects describe"*) echo "$STUB_PROJECT_NAME" ;;
  *"scheduler jobs describe"*) [ "$STUB_EXISTS" = 1 ] || exit 1 ;;
  *"scheduler jobs create"*|*"scheduler jobs update"*)
    echo "file-logging-disabled=$CLOUDSDK_CORE_DISABLE_FILE_LOGGING" >> "$LOG"
    # Real gcloud prints the job it made, headers included, unless told not to.
    case " $* " in *" --format=none "*) ;; *) cat "$LOG.flags" ;; esac ;;
esac
`;
// Reads its stdin, as real curl does for `-H @-`: an exit before the script has
// written the header breaks the pipe, and `pipefail` reads that as no answer.
const CURL = `#!/usr/bin/env bash
cat >/dev/null
printf '%s\\n' "$*" >> "$LOG.curl"
[ "$STUB_HTTP" = fail ] && { echo "curl: (6) Could not resolve host: api.github.com" >&2; exit 6; }
printf '%s' "$STUB_HTTP"
`;

function run({ projectName = "prod", exists = false, http = "422", token = TOKEN } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "backup-trigger-"));
  try {
    for (const [name, body] of [["gcloud", GCLOUD], ["curl", CURL]]) {
      writeFileSync(join(dir, name), body);
      chmodSync(join(dir, name), 0o755);
    }
    const log = join(dir, "log");
    const result = spawnSync("bash", [SCRIPT, "cs-project-test"], {
      input: `${token}\n`,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        LOG: log,
        STUB_PROJECT_NAME: projectName,
        STUB_EXISTS: exists ? "1" : "0",
        STUB_HTTP: http,
      },
    });
    const read = (path) => (existsSync(path) ? readFileSync(path, "utf8") : "");
    return {
      status: result.status,
      stderr: result.stderr,
      stdout: result.stdout,
      gcloud: read(log),
      curl: read(`${log}.curl`),
      flags: read(`${log}.flags`),
      body: read(`${log}.body`),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("creates the job on the workflow's and the Sentry monitor's schedule, dispatching main", () => {
  const out = run();
  assert.equal(out.status, 0, out.stderr);
  const create = out.gcloud.split("\n").find((line) => line.includes("scheduler jobs create http nightly-backup-dispatch"));
  assert.ok(create, out.gcloud);
  const workflow = readFileSync(join(repoRoot, ".github", "workflows", "db-backup.yml"), "utf8");
  const cron = workflow.match(/^\s*- cron: "([^"]+)"/m)[1];
  assert.equal(MONITORS["production-db-backup"].schedule, cron);
  assert.ok(create.includes(`--schedule=${cron}`), create);
  assert.ok(create.includes("--time-zone=Etc/UTC"), create);
  assert.ok(create.includes("--uri=https://api.github.com/repos/frapplive/Frapp/actions/workflows/db-backup.yml/dispatches"), create);
  assert.ok(create.includes("--http-method=POST"), create);
  assert.deepEqual(JSON.parse(out.body), { ref: "main" });
  assert.match(out.flags, /^--headers:$/m);
  assert.match(out.flags, /Content-Type: application\/json/);
});

test("the token never reaches a command line or the output", () => {
  const out = run();
  assert.equal(out.status, 0, out.stderr);
  assert.ok(!out.gcloud.includes(TOKEN), "token on a gcloud command line");
  assert.ok(!out.curl.includes(TOKEN), "token on a curl command line");
  assert.ok(out.curl.includes("-H @-"), out.curl);
  assert.match(out.gcloud, /--format=none/);
  assert.match(out.gcloud, /file-logging-disabled=1/);
  assert.ok(!out.stdout.includes(TOKEN) && !out.stderr.includes(TOKEN), "token printed");
  assert.match(out.flags, new RegExp(`Authorization: Bearer ${TOKEN}`));
});

test("a rerun updates the existing job's headers instead of creating a second", () => {
  const out = run({ exists: true });
  assert.equal(out.status, 0, out.stderr);
  assert.ok(out.gcloud.includes("scheduler jobs update http nightly-backup-dispatch"), out.gcloud);
  assert.ok(!out.gcloud.includes("scheduler jobs create"), out.gcloud);
  assert.match(out.flags, /^--update-headers:$/m);
});

test("refuses a project that isn't prod", () => {
  const out = run({ projectName: "nonprod" });
  assert.notEqual(out.status, 0);
  assert.ok(!out.gcloud.includes("scheduler jobs"), out.gcloud);
});

test("probes dispatch rights with a dispatch on a branch that doesn't exist, so no run starts", () => {
  const out = run();
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.curl, /-X POST/);
  assert.match(out.curl, /refs\/heads\/backup-trigger-probe-no-such-branch/);
  assert.match(out.curl, /db-backup\.yml\/dispatches/);
});

for (const http of ["200", "403", "404"]) {
  test(`refuses a token GitHub answers ${http} to, before touching Cloud Scheduler`, () => {
    const out = run({ http });
    assert.notEqual(out.status, 0);
    assert.match(out.stderr, new RegExp(`HTTP ${http}`));
    assert.ok(!out.gcloud.includes("scheduler jobs"), out.gcloud);
  });
}

test("says so when GitHub can't be reached, instead of exiting silently", () => {
  const out = run({ http: "fail" });
  assert.notEqual(out.status, 0);
  assert.match(out.stderr, /Couldn't reach api\.github\.com/);
  assert.ok(!out.gcloud.includes("scheduler jobs"), out.gcloud);
});

test("refuses an empty token", () => {
  const out = run({ token: "" });
  assert.match(out.stderr, /No token given/);
  assert.notEqual(out.status, 0);
  assert.ok(!out.gcloud.includes("scheduler jobs"), out.gcloud);
});
