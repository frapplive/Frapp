// chapter-move-stage.sh: the move's one step with staging's secrets (#7334).
// The dump script is stubbed; what matters is that the offsite destination
// survives for the later steps, private and sourceable, and nothing else does.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "chapter-move-stage.sh");
const DESTINATION = {
  BACKUP_S3_ENDPOINT: "https://example.r2.test",
  BACKUP_S3_BUCKET: "frapp-backups",
  BACKUP_S3_ACCESS_KEY_ID: "key id",
  BACKUP_S3_SECRET_ACCESS_KEY: "s3cr3t'$quote\"",
};

function run({ env = DESTINATION, dump = 'echo "dump $1" >> "$CALLS"', dumpArg = null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "chapter-move-stage-"));
  try {
    const calls = join(dir, "calls.log");
    const stub = join(dir, "dump.sh");
    writeFileSync(stub, `#!/bin/bash\n${dump}\n`);
    const file = join(dir, "destination.env");
    const result = spawnSync("/bin/bash", [SCRIPT, dumpArg ?? join(dir, "dump"), file], {
      encoding: "utf8",
      env: { PATH: process.env.PATH, CALLS: calls, DUMP_STAGING: stub, SUPABASE_PROJECT_REF: "staging-ref", ...env },
    });
    const sourced = existsSync(file)
      ? spawnSync("/bin/bash", ["-c", `set -a; . "${file}"; set +a; env | grep ^BACKUP_S3_ | sort`], { encoding: "utf8", env: { PATH: process.env.PATH } }).stdout
      : null;
    return {
      code: result.status,
      out: `${result.stdout}${result.stderr}`,
      calls: existsSync(calls) ? readFileSync(calls, "utf8").trim().split("\n") : [],
      text: existsSync(file) ? readFileSync(file, "utf8") : null,
      mode: existsSync(file) ? statSync(file).mode & 0o777 : null,
      sourced,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("chapter-move-stage.sh", () => {
  it("dumps staging, then keeps the four destination names in a private file a shell can source", () => {
    const r = run();
    assert.equal(r.code, 0, r.out);
    assert.equal(r.calls.length, 1);
    assert.match(r.calls[0], /^dump .*\/dump$/);
    assert.equal(r.mode, 0o600);
    const expected = Object.entries(DESTINATION).map(([k, v]) => `${k}=${v}`).sort().join("\n") + "\n";
    assert.equal(r.sourced, expected);
    assert.doesNotMatch(r.text, /SUPABASE_/, "only the destination is kept");
    assert.doesNotMatch(r.out, /s3cr3t/, "never printed");
  });

  it("names a missing destination value and dumps nothing", () => {
    const r = run({ env: { ...DESTINATION, BACKUP_S3_BUCKET: "" } });
    assert.equal(r.code, 1);
    assert.match(r.out, /Not set: BACKUP_S3_BUCKET/);
    assert.deepEqual(r.calls, []);
    assert.equal(r.text, null);
  });

  it("with -, takes no dump and still keeps the destination", () => {
    const r = run({ dumpArg: "-" });
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(r.calls, []);
    assert.match(r.text, /^BACKUP_S3_BUCKET=/m);
  });

  it("keeps nothing when the dump fails", () => {
    const r = run({ dump: "exit 4" });
    assert.notEqual(r.code, 0);
    assert.equal(r.text, null);
  });
});
