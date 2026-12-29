import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * `scripts/gcp/office-converter.sh` makes the Office converter's account and
 * sealed network (#3889). It only runs by hand in Cloud Shell, so these run it
 * against a stub `gcloud` and pin what a mistake would cost: a network with a
 * way out, an account with a role, and a rerun that makes a second of anything.
 */

const SCRIPT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "gcp", "office-converter.sh");
const GCLOUD = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$LOG"
case "$*" in
  *"projects describe"*) echo "$STUB_PROJECT_NAME" ;;
  *"describe frapp-deployer@"*) [ "$STUB_BOOTSTRAPPED" = 1 ] || exit 1 ;;
  *" describe "*"--format="*) echo described ;;
  *" describe "*) [ "$STUB_EXISTS" = 1 ] || exit 1 ;;
esac
`;

function run({ projectName = "prod", exists = false, bootstrapped = true, args = ["production", "cs-project-test"] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "office-converter-"));
  try {
    writeFileSync(join(dir, "gcloud"), GCLOUD);
    chmodSync(join(dir, "gcloud"), 0o755);
    const log = join(dir, "log");
    const { status, stderr, stdout } = spawnSync("bash", [SCRIPT, ...args], {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        LOG: log,
        STUB_PROJECT_NAME: projectName,
        STUB_EXISTS: exists ? "1" : "0",
        STUB_BOOTSTRAPPED: bootstrapped ? "1" : "0",
      },
    });
    const calls = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
    return { status, stderr, stdout, calls, creates: calls.filter((call) => / create /.test(call)) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("makes the network, its subnet, the rule and the zone that shut it, and the account", () => {
  const { status, stderr, creates } = run();
  assert.equal(status, 0, stderr);
  assert.equal(creates.length, 5, creates.join("\n"));
  assert.match(creates[0], /compute networks create frapp-office --subnet-mode=custom/);
  assert.match(creates[1], /subnets create frapp-office --network=frapp-office --region=us-east5 --range=\S+\/26$/);
  assert.match(creates[2], /--network=frapp-office --direction=EGRESS --action=DENY --rules=all --destination-ranges=0\.0\.0\.0\/0 --priority=1$/);
  assert.match(creates[3], /dns managed-zones create frapp-office-no-names --dns-name=\. --visibility=private --networks=frapp-office /);
  assert.match(creates[4], /service-accounts create frapp-office /);
});

test("gives the network no way out and the account no role", () => {
  const { calls } = run();
  assert.ok(!calls.some((call) => /nats|routers|private-ip-google-access|add-iam-policy-binding cs-project/.test(call)), calls.join("\n"));
  const grants = calls.filter((call) => call.includes("add-iam-policy-binding"));
  assert.equal(grants.length, 1);
  assert.match(grants[0], /binding frapp-office@\S+ --member=serviceAccount:frapp-deployer@\S+ --role=roles\/iam\.serviceAccountUser$/);
});

test("lets the deployer run it only once everything else is there, since that is what a deploy looks for", () => {
  const { calls, creates } = run();
  const grant = calls.findIndex((call) => call.includes("add-iam-policy-binding"));
  assert.ok(creates.every((create) => calls.indexOf(create) < grant));
});

test("a rerun makes nothing", () => {
  const { status, creates } = run({ exists: true });
  assert.equal(status, 0);
  assert.deepEqual(creates, []);
});

test("refuses a project that isn't prod, and one with no deployer yet", () => {
  for (const options of [{ projectName: "nonprod" }, { bootstrapped: false }, { args: ["staging", "x"] }]) {
    const { status, creates } = run(options);
    assert.notEqual(status, 0);
    assert.deepEqual(creates, []);
  }
});
