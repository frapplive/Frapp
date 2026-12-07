// The developer console's ids: `.github/environments.json`'s `console` block
// (lib/environments.mjs), what a build ships from it (apps/console/scripts/build.mjs),
// and the defaults the two setup scripts carry, which must say the same thing.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

import { buildConfig, webManifest } from "../../../apps/console/scripts/build.mjs";
import { CONSOLE_GITHUB_ENVIRONMENT, consoleIds, loadEnvironments, parseConsoleIds, providerIdsFor } from "../lib/environments.mjs";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const committed = () => JSON.parse(read(".github/environments.json"));
const withConsole = (change) => {
  const config = committed();
  config.console = { ...config.console, ...change };
  return JSON.stringify(config);
};
/** A bash script's `NAME="value"` default. */
const bashDefault = (script, name) => {
  const match = new RegExp(`^${name}="([^"$]*)"$`, "m").exec(script);
  assert.ok(match, `${name} has a literal default`);
  return match[1];
};

describe("the console block", () => {
  it("resolves, and derives the names the setup script creates", () => {
    const ids = consoleIds();
    assert.equal(ids.consoleSupabaseUrl, `https://${ids.consoleSupabaseProjectRef}.supabase.co`);
    assert.equal(ids.consoleDeployer, `console-deployer@${ids.consoleProjectId}.iam.gserviceaccount.com`);
    assert.equal(ids.consoleReleasesBucket, `${ids.consoleProjectId}-releases`);
    assert.match(ids.consoleProvider, new RegExp(`^projects/${ids.consoleProjectNumber}/locations/global/workloadIdentityPools/[a-z-]+/providers/[a-z-]+$`));
  });

  it("is never a project the member app uses", () => {
    const ids = consoleIds();
    const environments = loadEnvironments();
    for (const name of ["staging", "production"]) {
      assert.notEqual(ids.consoleProjectId, providerIdsFor(name).gcpProjectId, name);
      assert.notEqual(ids.consoleSupabaseProjectRef, environments[name].supabaseProjectRef, name);
    }
  });

  it("is refused when it names staging's or production's Google Cloud or Supabase project", () => {
    const environments = loadEnvironments();
    for (const name of ["staging", "production"]) {
      assert.throws(
        () => parseConsoleIds(withConsole({ projectId: providerIdsFor(name).gcpProjectId })),
        new RegExp(`console\\.projectId is "${name}"'s Google Cloud project`),
      );
      assert.throws(
        () => parseConsoleIds(withConsole({ supabaseProjectRef: environments[name].supabaseProjectRef })),
        new RegExp(`console\\.supabaseProjectRef is "${name}"'s Supabase project`),
      );
    }
  });

  it("is refused when a value is missing or misshapen, naming the field", () => {
    assert.throws(() => parseConsoleIds(withConsole({ projectId: "Frapp Console" })), /console\.projectId must match/);
    assert.throws(() => parseConsoleIds(withConsole({ projectNumber: "abc" })), /console\.projectNumber must match/);
    assert.throws(() => parseConsoleIds(withConsole({ host: "https://console.frapp.live/" })), /console\.host must match/);
    assert.throws(() => parseConsoleIds(withConsole({ supabaseProjectRef: undefined })), /console\.supabaseProjectRef must match/);
    const none = committed();
    delete none.console;
    assert.throws(() => parseConsoleIds(JSON.stringify(none)), /has no "console" object/);
  });

  it("holds no address: the machine's public address stays out of the repository", () => {
    assert.doesNotMatch(JSON.stringify(committed().console), /\b\d{1,3}(\.\d{1,3}){3}\b/);
  });
});

describe("what a build ships", () => {
  const ids = consoleIds();
  const allowlist = JSON.parse(read("apps/console/allowlist.json"));

  it("is the console's own host and projects, the allowlist, and the commit", () => {
    const release = "a".repeat(40);
    assert.deepEqual(buildConfig({ ids, allowlist, release }), {
      publicUrl: `https://${ids.consoleHost}`,
      supabaseUrl: ids.consoleSupabaseUrl,
      gcpProjectId: ids.consoleProjectId,
      backupsBucket: `${ids.consoleProjectId}-backups`,
      allowlist: allowlist.accounts.map(({ id, login, name }) => ({ id, login, ...(name ? { name } : {}) })),
      release,
    });
  });

  it("ships an account's name where the allowlist gives one, and nothing else about it", () => {
    const accounts = [
      { id: 1, login: "named", name: "Sam", note: "not shipped" },
      { id: 2, login: "plain" },
    ];
    assert.deepEqual(buildConfig({ ids, allowlist: { accounts }, release: "dev" }).allowlist, [
      { id: 1, login: "named", name: "Sam" },
      { id: 2, login: "plain" },
    ]);
  });

  it("names the pages' script and stylesheet for the server, and refuses a bundle that is not one of each", () => {
    const outputs = { "dist/assets/app-F63Z76PM.js": {}, "dist/assets/app-WH2HCWC6.css": {} };
    assert.deepEqual(webManifest(outputs), { script: "app-F63Z76PM.js", style: "app-WH2HCWC6.css" });
    assert.throws(() => webManifest({ "dist/assets/app-F63Z76PM.js": {} }), /one script and one stylesheet/);
    assert.throws(() => webManifest({}), /got nothing/);
  });

  it("sends backups to the bucket the setup script makes for them", () => {
    // console-bootstrap.sh names the bucket; the server only learns the name from its build.
    assert.match(read("scripts/gcp/console-bootstrap.sh"), /^BACKUPS_BUCKET="gs:\/\/\$PROJECT_ID-backups"$/m);
    assert.equal(buildConfig({ ids, allowlist, release: "b".repeat(40) }).backupsBucket, `${ids.consoleProjectId}-backups`);
  });

  it("gives a developer's build no bucket, so a local run keeps no backups and never calls Google", () => {
    assert.equal(buildConfig({ ids, allowlist, release: "dev" }).backupsBucket, null);
  });

  it("refuses an empty allowlist and a release that is not a commit", () => {
    assert.throws(() => buildConfig({ ids, allowlist: { accounts: [] }, release: "dev" }), /at least one account/);
    assert.throws(() => buildConfig({ ids, allowlist, release: "main" }), /full commit SHA/);
    assert.equal(buildConfig({ ids, allowlist, release: "dev" }).release, "dev");
  });

  it("the committed allowlist names accounts by numeric id", () => {
    assert.ok(allowlist.accounts.length >= 1);
    for (const account of allowlist.accounts) {
      assert.ok(Number.isSafeInteger(account.id) && account.id > 0, JSON.stringify(account));
      assert.match(account.login, /^[A-Za-z0-9-]+$/);
    }
  });
});

describe("the setup scripts' defaults", () => {
  const ids = consoleIds();

  it("console-bootstrap.sh creates the project, deployer and GitHub environment the config names", () => {
    const script = read("scripts/gcp/console-bootstrap.sh");
    assert.equal(bashDefault(script, "PROJECT_ID"), ids.consoleProjectId);
    assert.equal(`${bashDefault(script, "DEPLOYER_SA_NAME")}@${ids.consoleProjectId}.iam.gserviceaccount.com`, ids.consoleDeployer);
    assert.equal(bashDefault(script, "GITHUB_ENVIRONMENT"), CONSOLE_GITHUB_ENVIRONMENT);
    assert.ok(script.includes('RELEASES_BUCKET="gs://$PROJECT_ID-releases"'));
  });

  it("console-machine.sh serves the host and reads the bucket the config names", () => {
    const script = read("scripts/gcp/console-machine.sh");
    assert.equal(bashDefault(script, "HOST"), ids.consoleHost);
    assert.equal(bashDefault(script, "BUCKET"), ids.consoleReleasesBucket);
  });

  it("the deploy workflow runs in the GitHub environment Google accepts", () => {
    assert.match(read(".github/workflows/console-deploy.yml"), new RegExp(`^    environment: ${CONSOLE_GITHUB_ENVIRONMENT}$`, "m"));
  });
});
