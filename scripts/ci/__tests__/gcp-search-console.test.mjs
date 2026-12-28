import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { providerIdsFor } from "../lib/environments.mjs";

/**
 * `scripts/gcp/search-console.sh` lets a scheduled GitHub job sign in to the
 * production Google project (#9329), and only runs by hand in Cloud Shell. This
 * runs it against a stub `gcloud` that records every call, and pins what keeps
 * that sign-in small: its own provider, one account, no role in the project.
 */

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..");
const SCRIPT = join(ROOT, "scripts", "gcp", "search-console.sh");

// `made` answers as a project the script has already run on.
const STUB = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$GCLOUD_LOG"
case "$*" in
  *"projects describe"*"value(projectNumber)"*) echo 123456789012 ;;
  *"projects describe"*"value(name)"*) echo prod ;;
  *" describe "*) [[ -n "$STUB_MADE" ]] && echo ACTIVE || exit 1 ;;
esac
exit 0
`;

function run(args, { made = "" } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "gcp-search-console-"));
  try {
    const log = join(dir, "calls.log");
    writeFileSync(log, "");
    writeFileSync(join(dir, "gcloud"), STUB);
    chmodSync(join(dir, "gcloud"), 0o755);
    const { status, stdout, stderr } = spawnSync("bash", [SCRIPT, ...args], {
      encoding: "utf8",
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, GCLOUD_LOG: log, STUB_MADE: made },
    });
    return { status, stdout, stderr, calls: readFileSync(log, "utf8").split("\n").filter(Boolean) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const args = ["production", "prod-456"];
const ACCOUNT = "frapp-search@prod-456.iam.gserviceaccount.com";

test("the sign-in admits the automation environment alone, through a provider of its own", () => {
  const { status, stderr, calls } = run(args);
  assert.equal(status, 0, stderr);
  const [provider, ...others] = calls.filter((call) => call.includes("providers create-oidc"));
  assert.deepEqual(others, []);
  assert.match(provider, /create-oidc frapplive-frapp-automation /);
  assert.match(provider, /assertion\.repository_id == '1157424895' && assertion\.repository_owner_id == '356693519'/);
  assert.match(provider, /assertion\.environment == 'automation'$/);
});

test("a job may act as frapp-search and nothing else, which holds no role and no key", () => {
  const { calls, stdout } = run(args);
  assert.ok(calls.some((call) => call.includes("services enable searchconsole.googleapis.com")));
  assert.ok(calls.some((call) => call.includes("service-accounts create frapp-search ")));
  const grants = calls.filter((call) => call.includes("add-iam-policy-binding"));
  assert.equal(grants.length, 1);
  assert.ok(grants[0].includes(`service-accounts add-iam-policy-binding ${ACCOUNT} `));
  assert.match(grants[0], /attribute\.environment\/automation --role=roles\/iam\.workloadIdentityUser$/);
  assert.ok(!calls.some((call) => call.includes("keys create")));
  assert.match(stdout, new RegExp(`Email address: ${ACCOUNT.replaceAll(".", "\\.")}`));
});

test("a second run makes nothing again, and never touches the deploy's provider", () => {
  const { status, stderr, calls } = run(args, { made: "yes" });
  assert.equal(status, 0, stderr);
  assert.ok(!calls.some((call) => / create(-oidc)? /.test(call)));
  const updated = calls.filter((call) => call.includes("providers update-oidc"));
  assert.equal(updated.length, 1);
  assert.match(updated[0], /update-oidc frapplive-frapp-automation /);
});

test("the wrong environment, or none, is refused before anything is called", () => {
  for (const wrong of [[], ["production"], ["staging", "prod-456"]]) {
    const { status, stderr, calls } = run(wrong);
    assert.equal(status, 2);
    assert.match(stderr, /usage:/);
    assert.deepEqual(calls, []);
  }
});

test("the names match the ones the check signs in with", () => {
  const { searchAccount, automationProvider, gcpProjectId } = providerIdsFor("production");
  const { stdout, calls } = run(args);
  assert.equal(searchAccount.replace(gcpProjectId, "prod-456"), ACCOUNT);
  assert.ok(stdout.includes(ACCOUNT));
  const made = calls.find((call) => call.includes("providers create-oidc"));
  const [, provider] = made.match(/create-oidc (\S+)/);
  const [, pool] = made.match(/--workload-identity-pool=(\S+)/);
  assert.ok(automationProvider.endsWith(`/workloadIdentityPools/${pool}/providers/${provider}`));
});
