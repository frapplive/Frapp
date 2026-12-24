import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
  *"policies create"*) for a in "$@"; do case "$a" in --policy-from-file=*) cp "\${a#*=}" "$CALLS.\${a##*/}" ;; esac; done ;;
  *"billing projects describe"*) echo billingAccounts/AAA-BBB ;;
  *"budgets list"*) [ -z "$STUB_LIST_FAILS" ] || exit 1; [ -z "$STUB_EXISTS" ] || echo billingAccounts/AAA-BBB/budgets/1 ;;
  *"containers[0].image"*) echo us-docker.pkg.dev/x/frapp-api:abc ;;
  *"jobs execute"*"ENDING=exit"*) [ -z "$STUB_EXIT_FAILS" ] ;;
  *"jobs execute"*) exit 1 ;;
esac
`;
const BQ = `#!/usr/bin/env bash
printf '%s\\n' "bq $*" >> "$CALLS"
case "$*" in
  *"ls --transfer_config"*) [ -z "$STUB_LIST_FAILS" ] || { echo "backendError"; exit 1; }; [ -z "$STUB_EXISTS" ] && ! grep -q "bq .*mk --transfer_config" "$CALLS" || echo '[{"displayName":"Frapp lake, hourly","name":"${SCHEDULE}"}]' ;;
  *"ls --transfer_run"*) [ -n "$STUB_NO_RUNS" ] || echo '[{"runTime":"2026-01-01","state":"FAILED"},{"runTime":"2026-01-02","state":"SUCCEEDED"}]' ;;
  *"show --dataset"*)
    if [ -z "$STUB_EXISTS" ]; then echo '{"access":[{"role":"READER","specialGroup":"projectReaders"},{"role":"WRITER","specialGroup":"projectWriters"},{"role":"OWNER","specialGroup":"projectOwners"}]}'
    else echo '{"access":[{"role":"OWNER","specialGroup":"projectOwners"}]}'; fi ;;
  *"update --dataset"*) for a in "$@"; do case "$a" in --source=*) echo "access of \${*: -1}: $(cat "\${a#*=}")" >> "$CALLS" ;; esac; done ;;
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
    // Each alert policy it created, by the name of its file.
    const policies = Object.fromEntries(
      readdirSync(dir).filter((file) => file.endsWith(".json")).map((file) => [file.split(".").at(-2), JSON.parse(readFileSync(join(dir, file), "utf8"))]),
    );
    return { status: res.status, stdout: res.stdout, stderr: res.stderr, calls: readFileSync(calls, "utf8"), policies };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Every grant on a dataset the script asked for, to anyone, as `who role dataset`. */
const grants = (calls) =>
  [...calls.matchAll(/GRANT (.+?) ON SCHEMA (\S+) TO (.+?);/g)].map(([, role, dataset, who]) => `${who} ${role} ${dataset}`).sort();

test("lake.sh gives each account only what it needs, and no one but the hourly job a record", () => {
  const r = run("lake.sh");
  assert.equal(r.status, 0, r.stderr);
  assert.equal(grants(r.calls).length, r.calls.match(/GRANT/g).length);
  const console_ = "'serviceAccount:console-runtime@frapp-console.iam.gserviceaccount.com'";
  const deployer = "'serviceAccount:frapp-deployer@prod-123.iam.gserviceaccount.com'";
  const job = "'serviceAccount:lake-job@prod-123.iam.gserviceaccount.com'";
  assert.deepEqual(grants(r.calls), [
    `${console_} \`roles/bigquery.dataViewer\` answers`,
    `${deployer} \`roles/bigquery.dataEditor\` lake_check`,
    `${deployer} \`roles/bigquery.dataEditor\` lake_sql`,
    `${job} \`roles/bigquery.dataEditor\` answers`,
    `${job} \`roles/bigquery.dataEditor\` lake`,
    `${job} \`roles/bigquery.dataViewer\` lake_raw`,
    `${job} \`roles/bigquery.dataViewer\` lake_sql`,
    "'serviceAccount:service-1@gcp-sa-logging.iam.gserviceaccount.com' `roles/bigquery.dataEditor` lake_raw",
  ]);
  // Google's own default, every Viewer of the project, comes off each.
  for (const dataset of ["lake_raw", "lake", "answers"]) {
    assert.ok(r.calls.includes(`access of ${dataset}: {"access": [{"role": "OWNER", "specialGroup": "projectOwners"}]}`), dataset);
  }
  // On the projects themselves, only the right to run a query.
  const onProjects = [...r.calls.matchAll(/add-iam-policy-binding (.+) --condition=None/g)].map((m) => m[1]);
  assert.deepEqual(onProjects.sort(), [
    "frapp-console --member=serviceAccount:console-runtime@frapp-console.iam.gserviceaccount.com --role=roles/bigquery.jobUser",
    "prod-123 --member=serviceAccount:frapp-deployer@prod-123.iam.gserviceaccount.com --role=roles/bigquery.jobUser",
    "prod-123 --member=serviceAccount:lake-job@prod-123.iam.gserviceaccount.com --role=roles/bigquery.jobUser",
  ]);
  assert.equal(r.calls.match(/add-iam-policy-binding/g).length, 3);
  for (const call of r.calls.split("\n").filter((c) => c.startsWith("bq "))) assert.match(call, /--location=US/);
  assert.match(r.calls, /sinks create lake .*jsonPayload\.lake=1 --use-partitioned-tables/);
  assert.match(r.calls, /mk --transfer_config .*--service_account_name=lake-job@prod-123\./);
});

test("lake.sh emails when the API's records or the hourly job stop, and a missing count is a stop", () => {
  const { policies } = run("lake.sh");
  assert.deepEqual(Object.keys(policies).sort(), ["silent", "stuck"]);
  for (const policy of Object.values(policies)) {
    assert.deepEqual(policy.notificationChannels, ["projects/x/notificationChannels/1"]);
    const condition = policy.conditions[0].conditionThreshold;
    assert.equal(condition.comparison, "COMPARISON_LT");
    assert.equal(condition.evaluationMissingData, "EVALUATION_MISSING_DATA_ACTIVE");
    assert.notEqual(condition.duration, "0s", "Google ignores the missing-data rule without a duration");
  }
  // This job's runs and no other's, and only the ones that worked.
  assert.match(policies.stuck.conditions[0].conditionThreshold.filter, /config_id="abc" AND metric\.label\.completion_state=monitoring\.regex\.full_match\("\(\?i\)succeeded"\)$/);
});

test("lake.sh starts the hourly job in a few minutes, and never on the hour", () => {
  const [, start] = run("lake.sh").calls.match(/--schedule_start_time=(\S+)/);
  assert.match(start, /^\d{4}-\d\d-\d\dT\d\d:\d7:00Z$/);
  const minutes = (Date.parse(start) - Date.now()) / 60_000;
  assert.ok(minutes > 1 && minutes <= 12, `${minutes} minutes from now`);
});

test("lake.sh run again updates, and makes no second schedule, sink, alert or budget", () => {
  const r = run("lake.sh", { STUB_EXISTS: "1" });
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.calls, /sinks create|metrics create|policies create|budgets create|mk --transfer_config|service-accounts create|update --dataset/);
  assert.match(r.calls, /sinks update lake /);
});

test("lake.sh stops when it can't read what is there, instead of making a second", () => {
  const r = run("lake.sh", { STUB_EXISTS: "1", STUB_LIST_FAILS: "1" });
  assert.notEqual(r.status, 0);
  assert.doesNotMatch(r.calls, /budgets create|mk --transfer_config/);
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
  for (const ending of ["exit", "crash", "memory"]) assert.match(r.calls, new RegExp(`jobs execute .*ENDING=${ending},RUN=\\d+`));
  for (const revision of ["one", "two"]) assert.match(r.calls, new RegExp(`--revision-suffix=${revision} --set-env-vars=ENDING=stop,RUN=\\d+`));
  assert.doesNotMatch(r.calls, /-secrets|add-iam-policy-binding|run deploy frapp-api/);
  assert.match(r.calls, /run deploy lake-proof [\s\S]*--no-allow-unauthenticated/);
  assert.match(r.stdout, /SUCCEEDED/);
  assert.doesNotMatch(r.stdout, /FAILED/, "the last run is the one that counts");
  const early = run("lake-proof.sh", { STUB_EXISTS: "1", STUB_NO_RUNS: "1" });
  assert.equal(early.status, 0, early.stderr);
  assert.match(early.stdout, /has not run yet/);

  const failed = run("lake-proof.sh", { STUB_EXISTS: "1", STUB_EXIT_FAILS: "1" });
  assert.equal(failed.status, 1);
  for (const { calls } of [r, failed]) {
    assert.match(calls, /run services delete lake-proof/);
    assert.match(calls, /run jobs delete lake-proof/);
    assert.match(calls, /service-accounts delete lake-proof@/);
  }
});

const WRITER = readFileSync(join(GCP, "lake-proof-writer.cjs"), "utf8");
/** The numbered rows a writer left on its output, and the last one, which ends the count. */
function written(stdout) {
  const rows = stdout.trim().split("\n").flatMap((line) => {
    const { lake, rows } = JSON.parse(line);
    assert.equal(lake, 1);
    return JSON.parse(rows);
  });
  assert.ok(rows.every((row) => row.kind === "proof" && row.run === "7"));
  const last = rows.pop();
  assert.deepEqual(rows.map((row) => row.n), Array.from({ length: last.wrote }, (_, i) => i + 1));
  return { rows, last };
}

test("the proof's writer says how many lines it wrote, and a crash is a crash", () => {
  // lake-proof.sh hands it to gcloud as a list split on "@".
  assert.doesNotMatch(WRITER, /@/);
  const write = (ENDING) =>
    spawnSync(process.execPath, ["-e", WRITER], { encoding: "utf8", env: { ...process.env, ENDING, LINES: "50", RUN: "7" } });
  const crash = write("crash");
  assert.notEqual(crash.status, 0);
  for (const { stdout } of [write("exit"), crash]) {
    const { rows, last } = written(stdout);
    assert.equal(last.wrote, 50);
    assert.ok(rows.every((row) => row.wrote === 50), "a lost last line is still counted");
  }
});

test("a copy Cloud Run stops says how many lines it wrote before it ends", async () => {
  const child = spawn(process.execPath, ["-e", WRITER], { env: { ...process.env, ENDING: "stop", RUN: "7", PORT: "0" } });
  let stdout = "";
  child.stdout.on("data", (chunk) => {
    if (!stdout) child.kill("SIGTERM");
    stdout += chunk;
  });
  const [status] = await once(child, "close");
  assert.equal(status, 0);
  const { rows, last } = written(stdout);
  assert.ok(last.wrote > 0);
  assert.ok(rows.every((row) => row.wrote === undefined), "nobody knows how many until it ends");
});
