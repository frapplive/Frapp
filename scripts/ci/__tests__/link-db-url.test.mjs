// link-db-url.sh: the one way a CI job gets a hosted project's psql address
// (the chapter move and the App Review seed). `supabase` is stubbed; what
// matters is the refusals, the order, and that the checkout ends unlinked.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { getEnvironment } from "../lib/environments.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "link-db-url.sh");
const PROD = getEnvironment("production").supabaseProjectRef;
const STAGING = getEnvironment("staging").supabaseProjectRef;

function run({ args = ["production"], injected = PROD, linked = injected, authVersion = "v2.200.0", linkFails = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "link-db-url-"));
  try {
    const bin = join(dir, "bin");
    const checkout = join(dir, "checkout");
    mkdirSync(bin);
    mkdirSync(checkout);
    const calls = join(dir, "calls.log");
    writeFileSync(
      join(bin, "supabase"),
      [
        "#!/bin/bash",
        'echo "supabase $*" >> "$CALLS"',
        linkFails ? 'if [ "$1" = "link" ]; then echo "link: unauthorized"; exit 1; fi' : "",
        'if [ "$1" = "link" ]; then mkdir -p supabase/.temp; printf "postgresql://postgres.%s@aws-0-us-east-1.pooler.supabase.com:6543/postgres" "$LINKED_REF" > supabase/.temp/pooler-url; [ -n "$AUTH_VERSION" ] && printf "%s" "$AUTH_VERSION" > supabase/.temp/gotrue-version; fi',
        'if [ "$1" = "unlink" ]; then rm -rf supabase/.temp; fi',
        "",
      ].join("\n"),
    );
    chmodSync(join(bin, "supabase"), 0o755);
    const versionFile = join(dir, "auth-version");
    const result = spawnSync("/bin/bash", [SCRIPT, ...args.map((a) => (a === "<file>" ? versionFile : a))], {
      encoding: "utf8",
      cwd: dir,
      env: { PATH: `${bin}:${process.env.PATH}`, CALLS: calls, LINK_ROOT: checkout, SUPABASE_PROJECT_REF: injected, LINKED_REF: linked, AUTH_VERSION: authVersion },
    });
    return {
      code: result.status,
      stdout: result.stdout,
      out: `${result.stdout}${result.stderr}`,
      calls: existsSync(calls) ? readFileSync(calls, "utf8").trim().split("\n") : [],
      linked: existsSync(join(checkout, "supabase", ".temp")),
      version: existsSync(versionFile) ? readFileSync(versionFile, "utf8") : null,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("link-db-url.sh", () => {
  it("prints only the session pooler address, and leaves the checkout unlinked", () => {
    const r = run();
    assert.equal(r.code, 0, r.out);
    assert.equal(r.stdout, `postgresql://postgres.${PROD}@aws-0-us-east-1.pooler.supabase.com:5432/postgres\n`);
    assert.deepEqual(r.calls, [`supabase link --project-ref ${PROD}`, "supabase unlink"]);
    assert.equal(r.linked, false);
  });

  it("keeps the auth service version when asked, or an empty file when link wrote none", () => {
    assert.equal(run({ args: ["production", "--auth-version-file", "<file>"] }).version, "v2.200.0");
    assert.equal(run({ args: ["production", "--auth-version-file", "<file>"], authVersion: "" }).version, "");
  });

  it("refuses an injected ref that isn't the named environment's before linking", () => {
    const r = run({ injected: STAGING });
    assert.notEqual(r.code, 0);
    assert.deepEqual(r.calls, []);
    assert.equal(r.stdout, "");
  });

  it("refuses a linked project that isn't the named environment's, and prints no address", () => {
    const r = run({ linked: STAGING });
    assert.notEqual(r.code, 0);
    assert.equal(r.stdout, "");
  });

  it("shows link's output only when it fails", () => {
    const r = run({ linkFails: true });
    assert.equal(r.code, 1);
    assert.match(r.out, /link: unauthorized/);
    assert.equal(r.stdout.includes("unauthorized"), false, "on stderr, never where the caller reads the address");
  });

  it("takes only staging or production", () => {
    assert.equal(run({ args: ["dev"] }).code, 2);
    assert.equal(run({ args: ["production", "--other"] }).code, 2);
  });
});
