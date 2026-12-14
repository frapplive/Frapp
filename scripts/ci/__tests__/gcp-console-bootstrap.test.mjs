import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { consoleIds, providerIdsFor } from "../lib/environments.mjs";

/**
 * `scripts/gcp/console-bootstrap.sh` makes the developer console's own Google
 * Cloud project and its one machine (#6610), and it only runs by hand in Cloud
 * Shell, so CI would otherwise only parse it. These run it against a stub
 * `gcloud` that records every call, and pin what keeps the console apart from
 * member data and closed to the internet: the folder and name guards, the two
 * ways in, the one-machine public address rule, who may deploy, and the check
 * for a console identity among the project, folder and organization grants
 * that apply to the staging and production projects.
 */

const repoRoot = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..");
const SCRIPT = join(repoRoot, "scripts", "gcp", "console-bootstrap.sh");
const COMMON_FOLDER = "575917033023";

// A fresh organization: the project doesn't exist until it is created, and a
// describe of anything else the script creates fails, unless STUB_ALL_EXIST
// says a run already made everything. `org-policies set-policy` copies its
// file aside under the policy's name, because the script deletes it.
const STUB = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$GCLOUD_LOG"
args="$*"
case "$args" in
  "projects create "*) touch "$STUB_DIR/project-created" ;;
  "projects describe "*"value(parent.id)"*) echo "$STUB_PARENT" ;;
  "projects describe "*"value(projectNumber)"*) echo 123456789012 ;;
  "projects describe "*"value(name)"*) echo "$STUB_PROJECT_NAME" ;;
  "projects describe "*) [[ -n "$STUB_PROJECT_EXISTS" || -e "$STUB_DIR/project-created" ]] || exit 1 ;;
  "billing projects describe "*) echo "$STUB_BILLING" ;;
  "org-policies set-policy "*) cp "$3" "$STUB_DIR/policy-$(sed -n 's|^name: .*/policies/||p' "$3").yaml" ;;
  *"storage buckets update "*"--lifecycle-file="*) for a in "$@"; do case "$a" in --lifecycle-file=*) cp "\${a#--lifecycle-file=}" "$STUB_DIR/lifecycle.json" ;; esac; done ;;
  *"compute addresses describe"*"value(address)"*) echo 203.0.113.7 ;;
  "projects get-ancestors-iam-policy "*) printf '%s' "$STUB_API_GRANTS" ;;
  *"monitoring channels list"*) [[ -z "$STUB_ALERTS_EXIST" ]] || echo projects/frapp-console/notificationChannels/111 ;;
  *"monitoring channels create"*) echo projects/frapp-console/notificationChannels/111 ;;
  *"uptime list-configs"*) [[ -z "$STUB_ALERTS_EXIST" ]] || echo projects/frapp-console/uptimeCheckConfigs/console-check ;;
  *"uptime describe"*) echo "$STUB_UPTIME_HOST" ;;
  *"uptime create"*) echo projects/frapp-console/uptimeCheckConfigs/console-check ;;
  *"policies list"*) [[ -z "$STUB_ALERTS_EXIST" ]] || echo projects/frapp-console/alertPolicies/9 ;;
  *"policies create"*|*"policies update"*) for a in "$@"; do case "$a" in --policy-from-file=*) cp "\${a#--policy-from-file=}" "$STUB_DIR/alert-policy.json" ;; esac; done ;;
  *" describe "*"value(state)"*) [[ -n "$STUB_ALL_EXIST" ]] || exit 1; echo ACTIVE ;;
  *" describe "*) [[ -n "$STUB_ALL_EXIST" ]] || exit 1 ;;
esac
exit 0
`;

// What `get-ancestors-iam-policy` prints for an API project that grants the
// console nothing: its own policy and its folder's, one member per line.
const policies = (...members) =>
  JSON.stringify(
    [
      { id: "cs-project-x", type: "project", policy: { bindings: [{ role: "roles/run.admin", members: ["serviceAccount:frapp-deployer@cs-project-x.iam.gserviceaccount.com"] }] } },
      { id: "59613721753", type: "folder", policy: { bindings: [{ role: "roles/viewer", members: ["group:gcp-developers@frapp.live", ...members] }] } },
    ],
    null,
    2,
  );

function run(
  args = [],
  {
    parent = COMMON_FOLDER,
    exists = false,
    allExist = false,
    name = "console",
    billing = "False",
    apiGrants = policies(),
    alertsExist = false,
    uptimeHost = "console.frapp.live",
  } = {},
) {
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
        STUB_PROJECT_EXISTS: exists || allExist ? "1" : "",
        STUB_ALL_EXIST: allExist ? "1" : "",
        STUB_PROJECT_NAME: name,
        STUB_BILLING: billing,
        STUB_API_GRANTS: apiGrants,
        STUB_ALERTS_EXIST: alertsExist ? "1" : "",
        STUB_UPTIME_HOST: uptimeHost,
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
      policy: read("policy-compute.vmExternalIpAccess.yaml"),
      sharingPolicy: read("policy-iam.allowedPolicyMemberDomains.yaml"),
      lifecycle: read("lifecycle.json"),
      alertPolicy: read("alert-policy.json"),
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

test("a second run creates nothing twice", () => {
  const r = run([], { allExist: true, billing: "True" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(call(r.calls, "billing projects link"), "");
  // Project, network, subnet, firewall rules, address, accounts, machine,
  // buckets, pool and provider: each is looked up and left alone.
  const created = r.calls.filter((c) => /(^| )(create|create-oidc)( |$)/.test(c));
  assert.deepEqual(created, []);
  // The provider is brought up to date in place, which is what keeps a
  // change to the sign-in condition from needing a delete.
  assert.match(call(r.calls, "providers update-oidc"), /assertion\.ref == 'refs\/heads\/main'/);
});

test("an existing project in the Common folder that is not named for the console is refused", () => {
  // The Common folder also holds the sign-in, Firebase and logging projects.
  const r = run(["--project-id", "frapp-67722"], { exists: true, name: "Frapp" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /named "Frapp", not "console"/);
  assert.ok(!r.calls.some((c) => c.includes(" create ") || c.includes("services enable") || c.includes("set-policy")));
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
  const update = call(r.calls, "storage buckets update");
  assert.match(update, /gs:\/\/frapp-console-backups /);
  // A deleted backup stays recoverable for a stated week, not for whatever
  // Google's default happens to be.
  assert.match(update, /--soft-delete-duration=7d/);
});

test("a deploy may write releases and nothing else, only from the console GitHub environment on main", () => {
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
  // GitHub makes a missing environment with no branch rule, so the ref is
  // checked by Google too: a job on any other branch cannot sign in.
  assert.match(condition, /&& assertion\.ref == 'refs\/heads\/main'/);
  assert.match(
    call(r.calls, "roles/iam.workloadIdentityUser"),
    /service-accounts add-iam-policy-binding console-deployer@frapp-console\.iam\.gserviceaccount\.com .*attribute\.environment\/console /,
  );
});

test("the machine's identity holds project roles in the console project only", () => {
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  const projectGrants = r.calls.filter((c) => c.includes("projects add-iam-policy-binding"));
  // Read secrets, write logs and metrics, and read the metrics scope that holds the API projects' Cloud Run metrics (#7513).
  assert.deepEqual(
    projectGrants.map((c) => /--role=(\S+)/.exec(c)?.[1]).sort(),
    ["roles/logging.logWriter", "roles/monitoring.metricWriter", "roles/monitoring.viewer", "roles/secretmanager.secretAccessor"],
  );
  for (const grant of projectGrants) {
    assert.match(grant, /projects add-iam-policy-binding frapp-console /);
    assert.match(grant, /--member=serviceAccount:console-runtime@frapp-console\.iam\.gserviceaccount\.com/);
  }
  // Every other call that changes something names the console project.
  const elsewhere = r.calls.filter((c) => c.includes("--project=") && !c.includes("--project=frapp-console "));
  assert.deepEqual(elsewhere, []);
});

test("the grants that apply to the staging and production projects are read, and a clean result passes", () => {
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  const checks = r.calls.filter((c) => c.startsWith("projects get-ancestors-iam-policy "));
  assert.deepEqual(
    checks.map((c) => c.split(" ")[2]).sort(),
    [providerIdsFor("staging").gcpProjectId, providerIdsFor("production").gcpProjectId].sort(),
  );
  assert.match(r.stdout, /cs-project-6vw9f5xp: none at project, folder or organization level/);
});

for (const [what, member] of [
  ["a console service account", "serviceAccount:console-runtime@frapp-console.iam.gserviceaccount.com"],
  ["the console's GitHub pool", "principalSet://iam.googleapis.com/projects/123456789012/locations/global/workloadIdentityPools/github/attribute.environment/console"],
  ["the console project's default Compute Engine account", "serviceAccount:123456789012-compute@developer.gserviceaccount.com"],
]) {
  test(`${what} granted something on an API project's folder stops the script`, () => {
    const r = run([], { apiGrants: policies(member) });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /A console identity is granted something/);
    assert.ok(r.stderr.includes(member));
    assert.doesNotMatch(r.stdout, /Paste this block/);
  });
}

test("another project's accounts, and a longer project number, are not mistaken for the console's", () => {
  const r = run([], {
    apiGrants: policies(
      "serviceAccount:console-runtime@frapp-console-2.iam.gserviceaccount.com",
      "serviceAccount:1234567890123-compute@developer.gserviceaccount.com",
    ),
  });
  assert.equal(r.status, 0, r.stderr);
});

test("a read that returns no grants stops the script instead of passing as clean", () => {
  const r = run([], { apiGrants: "[]" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /the check could not run/);
  assert.doesNotMatch(r.stdout, /Paste this block/);
});

test("the pool and provider names match the ones a deploy signs in with", () => {
  const lib = readFileSync(join(repoRoot, "scripts", "gcp", "lib.sh"), "utf8");
  const pool = lib.match(/^GITHUB_POOL_ID="([^"]+)"$/m)?.[1];
  const provider = lib.match(/^GITHUB_PROVIDER_ID="([^"]+)"$/m)?.[1];
  assert.ok(pool && provider);
  assert.ok(providerIdsFor("staging").cloudRunProvider.endsWith(`/workloadIdentityPools/${pool}/providers/${provider}`));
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

test("without --infisical-org-id nothing of Infisical's is made and the sharing rule is untouched", () => {
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.sharingPolicy, "");
  assert.equal(call(r.calls, "infisical"), "");
  assert.match(r.stdout, /infisicalAccount:\s+not set up/);
});

test("--infisical-org-id admits Infisical in this project only, then lets it act as the sync account", () => {
  const r = run(["--infisical-org-id", "df92581a-0fe9-42b5-b526-0a1e88ec8085"]);
  assert.equal(r.status, 0, r.stderr);
  // The project adds Infisical's customer to what it inherits; it never replaces the organization's rule.
  assert.match(r.sharingPolicy, /^name: projects\/frapp-console\/policies\/iam\.allowedPolicyMemberDomains$/m);
  assert.match(r.sharingPolicy, /inheritFromParent: true/);
  assert.deepEqual(r.sharingPolicy.match(/- is:.*/g), ["- is:C03rsjmyl"]);
  assert.ok(call(r.calls, "--project=frapp-console", "service-accounts create infisical-df92581a-0fe9"));
  const grant = call(r.calls, "roles/iam.serviceAccountTokenCreator");
  assert.match(grant, /infisical-df92581a-0fe9@frapp-console\.iam\.gserviceaccount\.com/);
  assert.match(grant, /--member=serviceAccount:infisical-us@infisical-us\.iam\.gserviceaccount\.com/);
  // The policy is set before the grant that needs it.
  assert.ok(
    r.calls.findIndex((c) => c.startsWith("org-policies set-policy") && c.includes("--billing-project=frapp-console")) >= 0,
  );
  const policyCalls = r.calls.map((c, i) => (c.startsWith("org-policies set-policy") ? i : -1)).filter((i) => i >= 0);
  assert.ok(policyCalls.at(-1) < r.calls.indexOf(grant));
  // Its roles are in the console project and nowhere else.
  const roles = r.calls.filter((c) => c.includes("infisical-df92581a-0fe9@") && c.includes("add-iam-policy-binding"));
  assert.ok(roles.length >= 3);
  assert.ok(roles.every((c) => c.includes("--project=frapp-console")));
  assert.match(r.stdout, /infisicalAccount:\s+infisical-df92581a-0fe9@frapp-console\.iam\.gserviceaccount\.com/);
});

test("an --infisical-org-id that is not a UUID stops before anything is created", () => {
  const r = run(["--infisical-org-id", "frapp"]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /must be the organization's UUID/);
  assert.equal(call(r.calls, "projects create"), "");
});

test("without --alert-email no channel, check or policy is made", () => {
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  for (const made of ["monitoring channels", "monitoring uptime", "monitoring policies"]) assert.equal(call(r.calls, made), "", made);
  assert.match(r.stdout, /alerts:\s+not set up \(pass --alert-email\)/);
});

test("--alert-email watches the console's own host and emails one channel when it stops answering", () => {
  const r = run(["--alert-email", "owner@example.com"]);
  assert.equal(r.status, 0, r.stderr);

  const channel = call(r.calls, "--project=frapp-console", "monitoring channels create");
  assert.match(channel, /--type=email/);
  assert.match(channel, /--channel-labels=email_address=owner@example\.com/);

  const host = consoleIds().consoleHost;
  const check = call(r.calls, "--project=frapp-console", "monitoring uptime create");
  assert.ok(check.includes(`--resource-labels=host=${host},project_id=frapp-console`), check);
  assert.match(check, /--protocol=https --port=443 --path=\/healthz/);
  assert.match(check, /--validate-ssl=true --status-classes=2xx --period=1 /);

  const policy = JSON.parse(r.alertPolicy);
  assert.equal(policy.displayName, "Frapp console: not answering");
  assert.deepEqual(policy.notificationChannels, ["projects/frapp-console/notificationChannels/111"]);
  assert.match(policy.conditions[0].conditionThreshold.filter, /check_id="console-check"/);
  assert.match(policy.documentation.content, /developer-console\.md#when-the-console-is-down/);
  assert.ok(call(r.calls, "monitoring policies create"));

  // The block people paste back never carries the address.
  assert.match(r.stdout, /alerts:\s+an email when "Frapp console \/healthz" fails/);
  assert.doesNotMatch(r.stdout.slice(r.stdout.indexOf("Paste this block")), /owner@example\.com/);
});

test("a second run with --alert-email updates the channel, check and policy and makes no second of any", () => {
  const r = run(["--alert-email", "new@example.com"], { allExist: true, alertsExist: true });
  assert.equal(r.status, 0, r.stderr);
  for (const made of ["monitoring channels create", "monitoring uptime create", "monitoring policies create", "monitoring uptime delete"]) {
    assert.equal(call(r.calls, made), "", made);
  }
  assert.match(call(r.calls, "monitoring channels update"), /--update-channel-labels=email_address=new@example\.com/);
  assert.match(call(r.calls, "monitoring uptime update"), /--path=\/healthz/);
  assert.ok(call(r.calls, "monitoring policies update projects/frapp-console/alertPolicies/9"));
});

test("a check left watching another host is replaced, since a check's host cannot be changed", () => {
  const r = run(["--alert-email", "owner@example.com"], { allExist: true, alertsExist: true, uptimeHost: "old.frapp.live" });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(call(r.calls, "monitoring uptime delete console-check"));
  assert.ok(call(r.calls, "monitoring uptime create"));
});

test("an --alert-email that is not an address stops before anything is created", () => {
  const r = run(["--alert-email", "owner-at-example"]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /doesn't look like an email address/);
  assert.equal(call(r.calls, "projects create"), "");
});
