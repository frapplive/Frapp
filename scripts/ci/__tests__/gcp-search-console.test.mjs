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
 * production Google project (#9329) and makes its account an owner of the
 * Search Console property. It only runs by hand in Cloud Shell. This runs it
 * against a stub `gcloud` and `curl` that record every call, and pins what keeps
 * that sign-in small: its own provider, one account, no role in the project.
 */

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..");
const SCRIPT = join(ROOT, "scripts", "gcp", "search-console.sh");

// `made` answers as a project the script has already run on.
const GCLOUD = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$STUB_DIR/gcloud.log"
case "$*" in
  *"projects describe"*"value(projectNumber)"*) echo 123456789012 ;;
  *"projects describe"*"value(name)"*) echo prod ;;
  *"get-value account"*) echo owner@example.com ;;
  *"print-access-token"*) echo operator-token ;;
  *" describe "*) [[ -n "$STUB_MADE" ]] && echo ACTIVE || exit 1 ;;
esac
exit 0
`;

// Google's three APIs. `sees` is the verification attempt that finds the
// record; `owner` answers as an account that already owns the property.
const CURL = `#!/usr/bin/env bash
token="$(cat)"
printf '%s | %s\\n' "\${token##* }" "$*" >> "$STUB_DIR/curl.log"
refuse() { printf '{"error":{"code":%s,"message":"%s"}}' "$1" "$2"; exit 22; }
case "$*" in
  *:generateAccessToken*) echo '{"accessToken":"account-token"}' ;;
  *siteVerification/v1/token*) echo '{"method":"DNS_TXT","token":"google-site-verification=for-frapp-search"}' ;;
  *siteVerification/v1/webResource*)
    echo x >> "$STUB_DIR/tries"
    [[ "$(wc -l < "$STUB_DIR/tries")" -ge "$STUB_SEES" ]] || refuse 400 "The token could not be found."
    echo '{"id":"dns://frapp.live"}' ;;
  *"-X PUT "*) touch "$STUB_DIR/added" ;;
  *"-X GET "*)
    [[ -n "$STUB_OWNER" || -e "$STUB_DIR/added" ]] || refuse 403 "User does not have sufficient permission for site."
    echo '{"siteUrl":"sc-domain:frapp.live","permissionLevel":"siteOwner"}' ;;
esac
`;

function run(args, { made = "", owner = "", sees = 1 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "gcp-search-console-"));
  try {
    for (const [name, stub] of Object.entries({ gcloud: GCLOUD, curl: CURL, sleep: "#!/usr/bin/env bash\n" })) {
      writeFileSync(join(dir, name), stub);
      chmodSync(join(dir, name), 0o755);
    }
    const logs = ["gcloud.log", "curl.log"].map((name) => join(dir, name));
    for (const log of logs) writeFileSync(log, "");
    const { status, stdout, stderr } = spawnSync("bash", [SCRIPT, ...args], {
      encoding: "utf8",
      input: "\n",
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, STUB_DIR: dir, STUB_MADE: made, STUB_OWNER: owner, STUB_SEES: sees },
    });
    const [calls, asked] = logs.map((log) => readFileSync(log, "utf8").split("\n").filter(Boolean));
    return { status, stdout, stderr, calls, asked };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const args = ["production", "prod-456"];
const ACCOUNT = "frapp-search@prod-456.iam.gserviceaccount.com";
const verifications = (asked) => asked.filter((call) => call.includes("/webResource?"));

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
  const { calls } = run(args);
  assert.ok(calls.some((call) => call.includes("services enable searchconsole.googleapis.com siteverification.googleapis.com")));
  assert.ok(calls.some((call) => call.includes("service-accounts create frapp-search ")));
  const grants = calls.filter((call) => call.includes("add-iam-policy-binding"));
  assert.equal(grants.length, 2);
  assert.ok(grants.every((grant) => grant.includes(`service-accounts add-iam-policy-binding ${ACCOUNT} `)));
  assert.match(grants[0], /attribute\.environment\/automation --role=roles\/iam\.workloadIdentityUser$/);
  assert.match(grants[1], /--member=user:owner@example\.com --role=roles\/iam\.serviceAccountTokenCreator$/);
  assert.ok(!calls.some((call) => call.includes("keys create")));
});

test("the account proves the domain with a DNS record of its own, then takes the property", () => {
  const { status, stdout, stderr, asked } = run(args, { sees: 3 });
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Type: TXT\n {2}Host: @\n {2}Data: google-site-verification=for-frapp-search\n/);
  assert.match(stdout, new RegExp(`Done: ${ACCOUNT.replaceAll(".", "\\.")} is an owner of frapp\\.live`));
  assert.match(stderr, /Google: The token could not be found\./);

  const [signIn, ...rest] = asked;
  assert.match(signIn, new RegExp(`^operator-token \\| .*${ACCOUNT.replaceAll(".", "\\.")}:generateAccessToken$`));
  assert.match(signIn, /siteverification\.verify_only","https:\/\/www\.googleapis\.com\/auth\/webmasters"\]/);
  assert.ok(rest.every((call) => call.startsWith("account-token | ")));
  assert.equal(verifications(asked).length, 3);
  assert.match(verifications(asked)[0], /"type":"INET_DOMAIN","identifier":"frapp\.live".*verificationMethod=DNS_TXT$/);
  const added = rest.findIndex((call) => /-X PUT .*\/sites\/sc-domain%3Afrapp\.live$/.test(call));
  assert.ok(added > rest.indexOf(verifications(asked)[2]));
});

test("a record Google never sees fails, and says how to go on", () => {
  const { status, stdout, stderr, asked } = run(args, { sees: 1000 });
  assert.equal(status, 1);
  assert.match(stderr, /Check the record is saved as shown above, then run this again/);
  assert.doesNotMatch(stdout, /Done:/);
  assert.equal(verifications(asked).length, 40);
});

test("an account that already owns the property is asked for nothing", () => {
  const { status, stdout, stderr, asked } = run(args, { made: "yes", owner: "yes" });
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Done:/);
  assert.doesNotMatch(stdout, /Squarespace/);
  assert.deepEqual(asked.filter((call) => / -X (PUT|POST) /.test(call) && !call.includes(":generateAccessToken")), []);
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
