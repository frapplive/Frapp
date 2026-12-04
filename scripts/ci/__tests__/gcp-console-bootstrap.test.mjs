import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * `scripts/gcp/console-bootstrap.sh` makes the developer console's own Google
 * Cloud project and its one machine (#6610), and it only runs by hand in Cloud
 * Shell, so CI would otherwise only parse it. These run it against a stub
 * `gcloud` that records every call, and pin what keeps the console apart from
 * member data and closed to the internet: the folder guard, the two ways in,
 * the one-machine public address rule, who may deploy, and the check that no
 * console account holds a role in the staging or production project.
 */

const repoRoot = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..");
const SCRIPT = join(repoRoot, "scripts", "gcp", "console-bootstrap.sh");
const COMMON_FOLDER = "575917033023";

// A fresh organization: the project doesn't exist until it is created, and a
// describe of anything else the script creates fails. `org-policies
// set-policy` copies its file aside, because the script deletes it.
const STUB = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$GCLOUD_LOG"
args="$*"
case "$args" in
  "projects create "*) touch "$STUB_DIR/project-created" ;;
  "projects describe "*"value(parent.id)"*) echo "$STUB_PARENT" ;;
  "projects describe "*"value(projectNumber)"*) echo 123456789012 ;;
  "projects describe "*) [[ -n "$STUB_PROJECT_EXISTS" || -e "$STUB_DIR/project-created" ]] || exit 1 ;;
  "billing projects describe "*) echo "$STUB_BILLING" ;;
  "org-policies set-policy "*) cp "$3" "$STUB_DIR/policy.yaml" ;;
  *"storage buckets update "*"--lifecycle-file="*) for a in "$@"; do case "$a" in --lifecycle-file=*) cp "\${a#--lifecycle-file=}" "$STUB_DIR/lifecycle.json" ;; esac; done ;;
  *"compute addresses describe"*"value(address)"*) echo 203.0.113.7 ;;
  "projects get-iam-policy "*) printf '%s' "$STUB_API_GRANTS" ;;
  *" describe "*) exit 1 ;;
esac
exit 0
`;

function run(args = [], { parent = COMMON_FOLDER, exists = false, billing = "False", apiGrants = "" } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "gcp-console-bootstrap-"));
  try {
    const log = join(dir, "calls.log");
    writeFileSync(log, "");
    writeFileSync(join(dir, "gcloud"), STUB);
    chmodSync(join(dir, "gcloud"), 0o755);
    const res = spawnSync("bash", [SCRIPT, ...args], {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        GCLOUD_LOG: log,
        STUB_DIR: dir,
        STUB_PARENT: parent,
        STUB_PROJECT_EXISTS: exists ? "1" : "",
        STUB_BILLING: billing,
        STUB_API_GRANTS: apiGrants,
      },
    });
    const read = (name) => {
      try {
        return readFileSync(join(dir, name), "utf8");
      } catch {
        return "";
      }
    };
    return {
      status: res.status,
      stderr: res.stderr,
      stdout: res.stdout,
      calls: readFileSync(log, "utf8").split("\n"),
      policy: read("policy.yaml"),
      lifecycle: read("lifecycle.json"),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const call = (calls, ...parts) => calls.find((c) => parts.every((p) => c.includes(p))) ?? "";

test("a fresh run makes the project in the Common folder and links billing", () => {
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  assert.match(call(r.calls, "projects create"), /^projects create frapp-console --folder=575917033023 /);
  assert.match(call(r.calls, "billing projects link"), /^billing projects link frapp-console --billing-account=/);
  assert.match(r.stdout, /gcpProjectId:\s+frapp-console/);
  assert.match(r.stdout, /publicAddress:\s+203\.0\.113\.7/);
});

test("a second run creates no second project and doesn't relink billing", () => {
  const r = run([], { exists: true, billing: "True" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(call(r.calls, "projects create"), "");
  assert.equal(call(r.calls, "billing projects link"), "");
});

test("a project outside the Common folder is refused before any change", () => {
  const r = run(["--project-id", "cs-project-nonprod"], { exists: true, parent: "59613721753" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /not the Common folder/);
  assert.ok(!r.calls.some((c) => c.includes(" create ") || c.includes("services enable") || c.includes("set-policy")));
});

test("the only ways in are HTTPS from anywhere and SSH from Identity-Aware Proxy", () => {
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  const rules = r.calls.filter((c) => c.includes("firewall-rules create"));
  assert.equal(rules.length, 2);
  const https = call(rules, "console-allow-https");
  assert.match(https, /--rules=tcp:443 /);
  assert.match(https, /--source-ranges=0\.0\.0\.0\/0 /);
  const ssh = call(rules, "console-allow-iap-ssh");
  assert.match(ssh, /--rules=tcp:22 /);
  assert.match(ssh, /--source-ranges=35\.235\.240\.0\/20 /);
  for (const rule of rules) {
    assert.match(rule, /--direction=INGRESS --action=ALLOW/);
    assert.match(rule, /--network=console /);
    assert.match(rule, /--target-tags=console /);
  }
  // Its own network, with no automatic subnets and so none of the default
  // network's open rules.
  assert.match(call(r.calls, "compute networks create"), /--subnet-mode=custom/);
});

test("one machine, and only that machine, may have a public address", () => {
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.policy, /^name: projects\/frapp-console\/policies\/compute\.vmExternalIpAccess$/m);
  const allowed = r.policy.split("\n").filter((line) => line.trim().startsWith("- projects/"));
  assert.deepEqual(allowed.map((line) => line.trim()), ["- projects/frapp-console/zones/us-east1-b/instances/console"]);
  // A policy that inherited the organization's would merge lists; this one replaces it.
  assert.doesNotMatch(r.policy, /inheritFromParent/);
  assert.match(call(r.calls, "org-policies set-policy"), /--billing-project=frapp-console/);
});

test("the machine signs in through OS Login only, runs as console-runtime and takes the reserved address", () => {
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  const vm = call(r.calls, "compute instances create");
  assert.match(vm, /--project=frapp-console /);
  assert.match(vm, /instances create console --zone=us-east1-b --machine-type=e2-medium /);
  assert.match(vm, /--image-family=ubuntu-2404-lts-amd64 --image-project=ubuntu-os-cloud /);
  assert.match(vm, /--address=203\.0\.113\.7 /);
  assert.match(vm, /--service-account=console-runtime@frapp-console\.iam\.gserviceaccount\.com /);
  assert.match(vm, /--metadata=enable-oslogin=TRUE,block-project-ssh-keys=TRUE /);
  assert.match(vm, /--shielded-secure-boot /);
  assert.ok(!r.calls.some((c) => c.includes("keys create")));
});

test("both buckets are private, and backups are kept 30 days", () => {
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  const buckets = r.calls.filter((c) => c.includes("storage buckets create"));
  assert.equal(buckets.length, 2);
  for (const bucket of buckets) {
    assert.match(bucket, /--uniform-bucket-level-access --public-access-prevention/);
    assert.match(bucket, /--location=us-east1 /);
  }
  assert.deepEqual(JSON.parse(r.lifecycle), { rule: [{ action: { type: "Delete" }, condition: { age: 30 } }] });
  assert.match(call(r.calls, "storage buckets update"), /gs:\/\/frapp-console-backups /);
});

test("a deploy may write releases and nothing else, only from the console GitHub environment", () => {
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  const deployer = "serviceAccount:console-deployer@frapp-console.iam.gserviceaccount.com";
  const grants = r.calls.filter((c) => c.includes(`--member=${deployer}`));
  assert.equal(grants.length, 1);
  assert.match(grants[0], /storage buckets add-iam-policy-binding gs:\/\/frapp-console-releases /);
  const condition = call(r.calls, "providers create-oidc");
  assert.match(condition, /assertion\.repository_id == '1157424895'/);
  assert.match(condition, /assertion\.repository_owner_id == '356693519'/);
  assert.match(condition, /assertion\.environment == 'console'/);
  assert.match(
    call(r.calls, "roles/iam.workloadIdentityUser"),
    /service-accounts add-iam-policy-binding console-deployer@frapp-console\.iam\.gserviceaccount\.com .*attribute\.environment\/console /,
  );
});

test("the machine's identity holds project roles in the console project only", () => {
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  const projectGrants = r.calls.filter((c) => c.includes("projects add-iam-policy-binding"));
  assert.equal(projectGrants.length, 3);
  for (const grant of projectGrants) {
    assert.match(grant, /projects add-iam-policy-binding frapp-console /);
    assert.match(grant, /--member=serviceAccount:console-runtime@frapp-console\.iam\.gserviceaccount\.com/);
  }
  // Every other call that changes something names the console project.
  const elsewhere = r.calls.filter((c) => c.includes("--project=") && !c.includes("--project=frapp-console "));
  assert.deepEqual(elsewhere, []);
});

test("the staging and production projects are checked for console accounts, and a clean result passes", () => {
  const r = run([], { apiGrants: "roles/run.admin\tserviceAccount:frapp-deployer@cs-project-6vw9f5xp.iam.gserviceaccount.com\n" });
  assert.equal(r.status, 0, r.stderr);
  const checks = r.calls.filter((c) => c.startsWith("projects get-iam-policy "));
  const { environments } = JSON.parse(readFileSync(join(repoRoot, ".github", "environments.json"), "utf8"));
  assert.deepEqual(
    checks.map((c) => c.split(" ")[2]).sort(),
    Object.values(environments).map((e) => e.cloudRun.projectId).sort(),
  );
  assert.match(r.stdout, /cs-project-6vw9f5xp: none/);
});

test("a console account with a role in an API project stops the script", () => {
  const r = run([], {
    apiGrants: "roles/secretmanager.secretAccessor\tserviceAccount:console-runtime@frapp-console.iam.gserviceaccount.com\n",
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /holds a role outside the console project/);
  assert.match(r.stderr, /roles\/secretmanager\.secretAccessor/);
  assert.doesNotMatch(r.stdout, /Paste this block/);
});

test("--project-id names every resource after the given id", () => {
  const r = run(["--project-id", "frapp-console-x7"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(call(r.calls, "projects create"), /^projects create frapp-console-x7 /);
  assert.match(r.policy, /projects\/frapp-console-x7\/zones\/us-east1-b\/instances\/console/);
  assert.match(r.stdout, /releasesBucket:\s+gs:\/\/frapp-console-x7-releases/);
});

test("a flag with no value prints usage instead of exiting silently", () => {
  const r = run(["--project-id"]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /usage:/);
  assert.deepEqual(r.calls, [""]);
});
