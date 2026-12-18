// dump-staging-to-runner.sh: the fresh dump of staging the Move rehearsal and
// the Chapter move's plan both take (#7334). `supabase` and db-backup.sh are
// stubbed; what matters is the order, the refusal, and what a failed dump is
// allowed to print, because the log is public and the data is a real chapter's.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { getEnvironment } from "../lib/environments.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "dump-staging-to-runner.sh");
/** Run the script against a scratch checkout with a stub `supabase` and db-backup.sh. */
function run({ ref = getEnvironment("staging").supabaseProjectRef, authVersion = "v2.200.0", dump = 'echo "dump $*" >> "$CALLS"', outArg = null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "dump-staging-"));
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
        'if [ "$1" = "link" ]; then mkdir -p supabase/.temp; printf "%s" "$AUTH_VERSION" > supabase/.temp/gotrue-version; fi',
        'if [ "$1" = "unlink" ]; then rm -rf supabase/.temp; fi',
        "",
      ].join("\n"),
    );
    chmodSync(join(bin, "supabase"), 0o755);
    const backup = join(dir, "db-backup.sh");
    writeFileSync(backup, `#!/bin/bash\n${dump}\n`);
    const out = join(dir, "out");
    const result = spawnSync("/bin/bash", [SCRIPT, outArg ?? out], {
      encoding: "utf8",
      cwd: dir,
      env: {
        PATH: `${bin}:${process.env.PATH}`,
        CALLS: calls,
        AUTH_VERSION: authVersion,
        DB_BACKUP_SH: backup,
        LINK_ROOT: checkout,
        // No offsite destination: the dump stays on the runner.
        SUPABASE_PROJECT_REF: ref,
      },
    });
    return {
      code: result.status,
      out: `${result.stdout}${result.stderr}`,
      calls: existsSync(calls) ? readFileSync(calls, "utf8").trim().split("\n") : [],
      authVersion: existsSync(join(out, "auth-version")) ? readFileSync(join(out, "auth-version"), "utf8") : null,
      linked: existsSync(join(checkout, "supabase", ".temp")),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("dump-staging-to-runner.sh", () => {
  it("links staging, dumps it, records its auth version and leaves the checkout unlinked", () => {
    const { code, calls, authVersion, linked, out } = run();
    assert.equal(code, 0, out);
    assert.equal(calls.length, 3);
    assert.equal(calls[0], `supabase link --project-ref ${getEnvironment("staging").supabaseProjectRef}`);
    assert.match(calls[1], /^dump --linked --out-dir \S+\/out --label staging$/);
    assert.equal(calls[2], "supabase unlink");
    assert.equal(authVersion, "v2.200.0");
    assert.equal(linked, false);
  });

  it("puts a relative out-dir where it was asked for, never inside the checkout", () => {
    const { code, calls, authVersion, out } = run({ outArg: "out" });
    assert.equal(code, 0, out);
    // The dump is told an absolute path under the caller's directory, and the
    // auth version is read back from that same place.
    assert.match(calls[1], /^dump --linked --out-dir \/\S+\/out --label staging$/);
    assert.doesNotMatch(calls[1], /checkout/);
    assert.equal(authVersion, "v2.200.0");
  });

  it("leaves an empty auth-version file when the link wrote none", () => {
    const { code, authVersion, out } = run({ authVersion: "" });
    assert.equal(code, 0, out);
    assert.equal(authVersion, "");
    assert.match(out, /wrote no auth service version/);
  });

  it("refuses, before anything links, a project ref that is not staging's", () => {
    const { code, calls, out } = run({ ref: getEnvironment("production").supabaseProjectRef });
    assert.equal(code, 1);
    assert.deepEqual(calls, []);
    assert.match(out, /is not the staging project/);
  });

  it("shows a failed dump's own lines and holds back the ones that quote a row", () => {
    const { code, out, authVersion } = run({
      dump: [
        'echo "pg_dump: error: query failed"',
        'echo "ERROR:  something went wrong" >&2',
        'echo "DETAIL:  Failing row contains (a real member, their email)." >&2',
        'echo "CONTEXT:  COPY users, line 3: a real member" >&2',
        "exit 1",
      ].join("\n"),
    });
    assert.equal(code, 1);
    assert.match(out, /pg_dump: error: query failed/);
    assert.match(out, /ERROR: {2}something went wrong/);
    assert.doesNotMatch(out, /a real member/);
    assert.equal(authVersion, null);
  });

  it("says how to call it when no directory is given", () => {
    const result = spawnSync("/bin/bash", [SCRIPT], { encoding: "utf8" });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /Usage:/);
  });
});
