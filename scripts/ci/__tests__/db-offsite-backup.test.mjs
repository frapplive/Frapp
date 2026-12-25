// db-offsite-backup.sh: the dump-upload-read-back sequence the nightly backup
// action and the deploy's pre-migration backup (#7639) both run. `aws` and
// db-backup.sh are stubbed; the refusals are what matter here.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "db-offsite-backup.sh");
const DESTINATION = {
  BACKUP_S3_ENDPOINT: "https://r2.example",
  BACKUP_S3_BUCKET: "frapp-backups",
  BACKUP_S3_ACCESS_KEY_ID: "id",
  BACKUP_S3_SECRET_ACCESS_KEY: "secret",
};

/** Run the script in a scratch dir with a stub environments.json, aws and db-backup.sh. */
function run(args, env = {}, { objects = 4 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "offsite-backup-"));
  try {
    const bin = join(dir, "bin");
    mkdirSync(bin);
    const log = join(dir, "calls.log");
    writeFileSync(join(bin, "aws"), `#!/bin/bash\necho "aws $*" >> "${log}"\n[ "$2" != cp ] || cp "$AWS_CONFIG_FILE" "${join(dir, "aws.config")}"\nif [ "$2" = "ls" ]; then for i in $(seq 1 ${objects}); do echo "obj$i"; done; fi\n`);
    chmodSync(join(bin, "aws"), 0o755);
    const dump = join(dir, "db-backup.sh");
    writeFileSync(dump, `#!/bin/bash\necho "dump $*" >> "${log}"\n`);
    const environments = join(dir, "environments.json");
    writeFileSync(environments, readFileSync(join(dirname(SCRIPT), "..", "..", ".github", "environments.json"), "utf8"));
    const summary = join(dir, "summary.md");
    writeFileSync(summary, "");
    const result = spawnSync("/bin/bash", [SCRIPT, ...args], {
      encoding: "utf8",
      env: {
        PATH: `${bin}:${process.env.PATH}`,
        RUNNER_TEMP: dir,
        GITHUB_STEP_SUMMARY: summary,
        DB_BACKUP_SH: dump,
        ENVIRONMENTS_JSON: environments,
        ...env,
      },
    });
    let calls = [];
    try {
      calls = readFileSync(log, "utf8").trim().split("\n");
    } catch {
      /* nothing ran */
    }
    let awsConfig = "";
    try {
      awsConfig = readFileSync(join(dir, "aws.config"), "utf8");
    } catch {
      /* nothing was uploaded */
    }
    return { code: result.status, out: `${result.stdout}${result.stderr}`, calls, awsConfig, summary: readFileSync(summary, "utf8") };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The real project refs, so the assertion is tested against what the repo names. */
const refs = JSON.parse(readFileSync(join(dirname(SCRIPT), "..", "..", ".github", "environments.json"), "utf8"));
/** Another project's ref: right shape, wrong project. */
const OTHER = "abcdefghijklmnopqrst";
const refOf = (name) => refs[name]?.supabaseProjectRef ?? refs.environments?.[name]?.supabaseProjectRef;

describe("db-offsite-backup.sh", () => {
  it("reads the real ref it is tested against", () => {
    assert.match(refOf("production") ?? "", /^[a-z]{20}$/);
  });

  it("refuses an unconfigured destination before anything else, and says so in the summary", () => {
    const { code, out, calls, summary } = run(["preflight", "production"], { SUPABASE_PROJECT_REF: refOf("production") });
    assert.equal(code, 1);
    assert.match(out, /Offsite backup secrets missing from the job env \(missing: BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET/);
    assert.match(summary, /did not run/);
    assert.deepEqual(calls, []);
  });

  it("ref checks the project alone: no destination needed, a wrong project still refused", () => {
    const ok = run(["ref", "production"], { SUPABASE_PROJECT_REF: refOf("production") });
    assert.equal(ok.code, 0, ok.out);
    assert.match(ok.out, /Project ref matches/);
    assert.deepEqual(ok.calls, []);
    const wrong = run(["ref", "production"], { SUPABASE_PROJECT_REF: OTHER });
    assert.equal(wrong.code, 1);
    assert.match(wrong.out, /is not the production project/);
    assert.equal(run(["ref", "production"]).code, 1);
  });

  it("refuses a project ref that isn't the environment's", () => {
    const { code, out } = run(["preflight", "production"], { ...DESTINATION, SUPABASE_PROJECT_REF: OTHER });
    assert.equal(code, 1);
    assert.match(out, /is not the production project/);
  });

  it("passes the preflight for the environment's own ref", () => {
    const { code, out } = run(["preflight", "production"], { ...DESTINATION, SUPABASE_PROJECT_REF: refOf("production") });
    assert.equal(code, 0, out);
  });

  it("dumps, uploads under <environment>/<label>/ and reads back", () => {
    const label = "2026-12-11T08-00-00Z";
    const { code, out, calls } = run(["dump", "production", label], { ...DESTINATION, SUPABASE_PROJECT_REF: refOf("production") });
    assert.equal(code, 0, out);
    assert.match(calls[0], new RegExp(`^dump --linked --out-dir .*/backups --label ${label}$`));
    assert.match(calls[1], new RegExp(`^aws s3 cp .*/backups/${label}/ s3://frapp-backups/production/${label}/ --endpoint-url https://r2.example`));
    assert.match(calls[2], new RegExp(`^aws s3 ls s3://frapp-backups/production/${label}/`));
    assert.match(out, new RegExp(`label=${label}\\n?$`));
  });

  it("sends each file in one request, because R2 loses parts (#8891)", () => {
    const { code, out, awsConfig } = run(["dump", "production", "2026-12-11T08-00-00Z"], {
      ...DESTINATION,
      SUPABASE_PROJECT_REF: refOf("production"),
    });
    assert.equal(code, 0, out);
    assert.equal(awsConfig, "[default]\ns3 =\n  multipart_threshold = 4GB\n");
  });

  it("fails when the read-back finds fewer than four objects", () => {
    const { code, out } = run(
      ["dump", "production", "2026-12-11T08-00-00Z"],
      { ...DESTINATION, SUPABASE_PROJECT_REF: refOf("production") },
      { objects: 3 },
    );
    assert.equal(code, 1);
    assert.match(out, /Read-back found 3 objects/);
  });

  it("refuses a label that isn't a UTC time, which the prune and the restore read", () => {
    const { code, calls } = run(["dump", "production", "pre-deploy"], { ...DESTINATION, SUPABASE_PROJECT_REF: refOf("production") });
    assert.equal(code, 2);
    assert.deepEqual(calls, []);
  });

  it("refuses an unknown environment or mode", () => {
    assert.equal(run(["preflight", "dev"]).code, 2);
    assert.equal(run(["restore", "production"]).code, 2);
  });
});
