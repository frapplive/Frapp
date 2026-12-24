import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * `scripts/gcp/lake.sh` and `lake-proof.sh` (#8969) only run by hand in Cloud
 * Shell, so these run them against a stub `gcloud` and `bq` that record every
 * call, and pin what a mistake would cost: who may read a record, that a
 * refused grant stops the script, that a rerun doubles nothing, and that the
 * proof always removes what it started.
 */

const GCP = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "gcp");
const SCHEDULE = "projects/1/locations/us/transferConfigs/abc";

const GCLOUD = `#!/usr/bin/env bash
printf '%s\\n' "gcloud $*" >> "$CALLS"
case "$*" in
  *"projects describe"*"value(name)"*) echo prod ;;
  *"channels list"*) echo "$STUB_CHANNEL" ;;
  *"sinks describe"*"writerIdentity"*) echo "serviceAccount:service-1@gcp-sa-logging.iam.gserviceaccount.com" ;;
  *"sinks describe"*|*"metrics describe"*|*"service-accounts describe"*) [ -n "$STUB_EXISTS" ] ;;
  *"policies list"*) [ -z "$STUB_EXISTS" ] || echo projects/x/alertPolicies/9 ;;
  *"policies create"*) for a in "$@"; do case "$a" in --policy-from-file=*) cp "\${a#*=}" "$CALLS.policy" ;; esac; done ;;
  *"billing projects describe"*) echo billingAccounts/AAA-BBB ;;
  *"budgets list"*) [ -z "$STUB_EXISTS" ] || echo billingAccounts/AAA-BBB/budgets/1 ;;
  *"containers[0].image"*) echo us-docker.pkg.dev/x/frapp-api:abc ;;
  *"jobs execute"*"ENDING=exit"*) [ -z "$STUB_EXIT_FAILS" ] ;;
  *"jobs execute"*) exit 1 ;;
esac
`;
const BQ = `#!/usr/bin/env bash
printf '%s\\n' "bq $*" >> "$CALLS"
case "$*" in
  *"ls --transfer_config"*) [ -z "$STUB_EXISTS" ] || echo '[{"displayName":"Frapp lake, hourly","name":"${SCHEDULE}"}]' ;;
  *"ls --transfer_run"*) echo '[{"state":"SUCCEEDED"}]' ;;
  *"ON SCHEMA lake_raw TO 'serviceAccount:service-1"*)
    [ -z "$STUB_REFUSE" ] || { echo "Policy constraints/iam.allowedPolicyMemberDomains violated"; exit 1; } ;;
esac
`;

function run(script, { args = ["production", "prod-123"], ...stub } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "gcp-lake-"));
  try {
    const calls = join(dir, "calls");
    writeFileSync(calls, "");
    for (const [name, text] of [["gcloud", GCLOUD], ["bq", BQ], ["sleep", "#!/usr/bin/env bash\n"]]) {
      writeFileSync(join(dir, name), text);
      chmodSync(join(dir, name), 0o755);
    }
    const env = { ...process.env, PATH: `${dir}:${process.env.PATH}`, CALLS: calls, STUB_CHANNEL: "projects/x/notificationChannels/1", ...stub };
    const res = spawnSync("bash", [join(GCP, script), ...args], { encoding: "utf8", env });
    let policy = null;
    try {
      policy = JSON.parse(readFileSync(`${calls}.policy`, "utf8"));
    } catch {
      // The run made none.
    }
    return { status: res.status, stdout: res.stdout, stderr: res.stderr, calls: readFileSync(calls, "utf8"), policy };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Every dataset grant the script asked for, as `account role dataset`. */
const grants = (calls) =>
  [...calls.matchAll(/GRANT `roles\/bigquery\.(\w+)` ON SCHEMA (\w+) TO 'serviceAccount:([^@]+)@/g)]
    .map(([, role, dataset, account]) => `${account} ${role} ${dataset}`)
    .sort();

test("lake.sh gives each account only what it needs, and no one but the hourly job a record", () => {
  const r = run("lake.sh");
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(grants(r.calls), [
    "console-runtime dataViewer answers",
    "frapp-deployer dataEditor lake_check",
    "frapp-deployer dataEditor lake_sql",
    "lake-job dataEditor answers",
    "lake-job dataEditor lake",
    "lake-job dataViewer lake_raw",
    "lake-job dataViewer lake_sql",
    "service-1 dataEditor lake_raw",
  ]);
  // On the projects themselves, only the right to run a query.
  const onProjects = [...r.calls.matchAll(/add-iam-policy-binding (\S+) --member=serviceAccount:([^@]+)@\S+ --role=(\S+)/g)];
  assert.deepEqual(onProjects.map((m) => m.slice(1).join(" ")).sort(), [
    "frapp-console console-runtime roles/bigquery.jobUser",
    "prod-123 frapp-deployer roles/bigquery.jobUser",
    "prod-123 lake-job roles/bigquery.jobUser",
  ]);
  for (const call of r.calls.split("\n").filter((c) => c.startsWith("bq "))) assert.match(call, /--location=US/);
  assert.match(r.calls, /sinks create lake .*jsonPayload\.lake=1 --use-partitioned-tables/);
  assert.match(r.calls, /mk --transfer_config .*--service_account_name=lake-job@prod-123\./);
});

test("lake.sh emails when the API's records stop, and a missing count is a stop", () => {
  const { policy } = run("lake.sh");
  assert.deepEqual(policy.notificationChannels, ["projects/x/notificationChannels/1"]);
  const condition = policy.conditions[0].conditionThreshold;
  assert.equal(condition.comparison, "COMPARISON_LT");
  assert.equal(condition.evaluationMissingData, "EVALUATION_MISSING_DATA_ACTIVE");
  assert.notEqual(condition.duration, "0s", "Google ignores the missing-data rule without a duration");
});

test("lake.sh run again updates, and makes no second schedule, sink, alert or budget", () => {
  const r = run("lake.sh", { STUB_EXISTS: "1" });
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.calls, /sinks create|metrics create|policies create|budgets create|mk --transfer_config|service-accounts create/);
  assert.match(r.calls, /sinks update lake /);
});

test("lake.sh stops at a refused sink grant, before anything else is set up", () => {
  const r = run("lake.sh", { STUB_REFUSE: "1" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /iam\.allowedPolicyMemberDomains/);
  assert.doesNotMatch(r.calls, /lake-job@|budgets create/);
});

test("both refuse staging, and lake.sh needs the alert channel first", () => {
  for (const script of ["lake.sh", "lake-proof.sh"]) assert.equal(run(script, { args: ["staging", "x"] }).status, 2);
  const r = run("lake.sh", { STUB_CHANNEL: "" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /observability\.sh/);
});

test("lake-proof.sh runs every ending without roles or secrets, and removes what it started", () => {
  const r = run("lake-proof.sh", { STUB_EXISTS: "1" });
  assert.equal(r.status, 0, r.stderr);
  for (const ending of ["exit", "crash", "memory", "stop"]) assert.match(r.calls, new RegExp(`ENDING=${ending}`));
  assert.doesNotMatch(r.calls, /-secrets|add-iam-policy-binding|run deploy frapp-api/);
  assert.match(r.calls, /run deploy lake-proof [\s\S]*--no-allow-unauthenticated/);
  assert.match(r.stdout, /SUCCEEDED/);

  const failed = run("lake-proof.sh", { STUB_EXISTS: "1", STUB_EXIT_FAILS: "1" });
  assert.equal(failed.status, 1);
  for (const { calls } of [r, failed]) {
    assert.match(calls, /run services delete lake-proof/);
    assert.match(calls, /run jobs delete lake-proof/);
    assert.match(calls, /service-accounts delete lake-proof@/);
  }
});

test("the proof's writer says how many lines it wrote, and a crash is a crash", () => {
  const writer = (ENDING) =>
    spawnSync(process.execPath, ["-e", readFileSync(join(GCP, "lake-proof-writer.cjs"), "utf8")], {
      encoding: "utf8",
      env: { ...process.env, ENDING, LINES: "50" },
    });
  // lake-proof.sh hands it to gcloud as a list split on "@".
  assert.doesNotMatch(readFileSync(join(GCP, "lake-proof-writer.cjs"), "utf8"), /@/);
  const crash = writer("crash");
  assert.notEqual(crash.status, 0);
  for (const { stdout } of [writer("exit"), crash]) {
    const rows = stdout.trim().split("\n").flatMap((line) => {
      const { lake, rows } = JSON.parse(line);
      assert.equal(lake, 1);
      return JSON.parse(rows);
    });
    assert.equal(rows.at(-1).wrote, 50);
    assert.deepEqual(rows.slice(0, -1).map((row) => row.n), Array.from({ length: 50 }, (_, i) => i + 1));
  }
});
