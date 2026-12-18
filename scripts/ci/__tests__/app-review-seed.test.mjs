// app-review-seed.sh: the App Review chapter re-seed on production (#8243).
// `supabase`, `psql` and seed-demo.mjs are stubbed; what matters is the order
// of the seven steps, the refusals, and what a failed step may print, because
// this repository's logs are public.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { getEnvironment } from "../lib/environments.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "app-review-seed.sh");
const PROD = getEnvironment("production").supabaseProjectRef;

function run({ ref = PROD, env = {}, psql = 'exit 0', seed = "", args = [] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "app-review-seed-"));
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
        'if [ "$1" = "link" ]; then mkdir -p supabase/.temp; printf "postgresql://postgres.%s@aws-0-us-east-1.pooler.supabase.com:6543/postgres" "$LINKED_REF" > supabase/.temp/pooler-url; fi',
        'if [ "$1" = "unlink" ]; then rm -rf supabase/.temp; fi',
        "",
      ].join("\n"),
    );
    writeFileSync(
      join(bin, "psql"),
      [
        "#!/bin/bash",
        // The file psql is given: what it would run.
        'f=""; while [ $# -gt 0 ]; do [ "$1" = "-f" ] && f="$2"; [ "$1" = "-d" ] && d="$2"; shift; done',
        'echo "psql $d $(tr "\\n" " " < "$f")pw=${PGPASSWORD:+set}" >> "$CALLS"',
        psql,
        "",
      ].join("\n"),
    );
    chmodSync(join(bin, "supabase"), 0o755);
    chmodSync(join(bin, "psql"), 0o755);
    const stub = join(dir, "seed-demo.mjs");
    writeFileSync(
      stub,
      [
        'import { appendFileSync } from "node:fs";',
        'const args = process.argv.slice(2);',
        'appendFileSync(process.env.CALLS, `seed ${args.join(" ")} allow=${process.env.DEMO_ALLOW_PRODUCTION}\\n`);',
        'if (args[0] === "sql") process.stdout.write(`-- sql ${args.slice(3).join(" ")}\\nBEGIN;\\nSELECT 1;\\nCOMMIT;\\n`);',
        seed,
        "",
      ].join("\n"),
    );
    const result = spawnSync("/bin/bash", [SCRIPT, ...args], {
      encoding: "utf8",
      cwd: dir,
      env: {
        PATH: `${bin}:${process.env.PATH}`,
        CALLS: calls,
        LINKED_REF: ref,
        LINK_ROOT: checkout,
        SEED_DEMO: stub,
        SUPABASE_PROJECT_REF: ref,
        SUPABASE_ACCESS_TOKEN: "token",
        SUPABASE_DB_PASSWORD: "db-password",
        SUPABASE_URL: `https://${ref}.supabase.co`,
        SUPABASE_SERVICE_ROLE_KEY: "service",
        SUPABASE_ANON_KEY: "anon",
        DEMO_EMAIL: "reviewer@example.test",
        DEMO_PASSWORD: "a-long-enough-password",
        ...env,
      },
    });
    return {
      code: result.status,
      out: `${result.stdout}${result.stderr}`,
      calls: existsSync(calls) ? readFileSync(calls, "utf8").trim().split("\n") : [],
      linked: existsSync(join(checkout, "supabase", ".temp")),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("app-review-seed.sh", () => {
  it("runs the seven steps in order against production's pooler, then leaves the checkout unlinked", () => {
    const { code, out, calls, linked } = run();
    assert.equal(code, 0, out);
    const url = `postgresql://postgres.${PROD}@aws-0-us-east-1.pooler.supabase.com:5432/postgres`;
    assert.deepEqual(calls, [
      `supabase link --project-ref ${PROD}`,
      "supabase unlink",
      "seed auth --namespace a9900000 allow=true",
      "seed sql --namespace a9900000 --remove allow=true",
      "seed sql --namespace a9900000 --reviewer allow=true",
      // The dry run: one transaction, rolled back.
      `psql ${url} -- sql --remove BEGIN; SELECT 1; -- sql --reviewer SELECT 1; ROLLBACK; pw=set`,
      "seed sql --namespace a9900000 --remove allow=true",
      `psql ${url} -- sql --remove BEGIN; SELECT 1; COMMIT; pw=set`,
      "seed storage --namespace a9900000 --remove allow=true",
      "seed sql --namespace a9900000 --reviewer allow=true",
      `psql ${url} -- sql --reviewer BEGIN; SELECT 1; COMMIT; pw=set`,
      "seed storage --namespace a9900000 allow=true",
      "seed verify --namespace a9900000 --reviewer --api-url https://api.frapp.live allow=true",
    ]);
    assert.equal(linked, false);
    assert.match(out, /7\/7 Signing in as the reviewer/);
  });

  it("with --remove-copied-login, removes the copied login first, then runs the seven steps", () => {
    const { code, out, calls } = run({ args: ["--remove-copied-login"] });
    assert.equal(code, 0, out);
    const url = `postgresql://postgres.${PROD}@aws-0-us-east-1.pooler.supabase.com:5432/postgres`;
    assert.deepEqual(calls.slice(2, 5), [
      "seed sql --namespace a9900000 --copied-login allow=true",
      `psql ${url} -- sql --copied-login BEGIN; SELECT 1; COMMIT; pw=set`,
      "seed auth --namespace a9900000 allow=true",
    ]);
    assert.match(out, /0\/7 Removing a copied App Review login/);
    assert.match(out, /7\/7 Signing in as the reviewer/);
  });

  it("stops at a refused removal of the copied login before the seed", () => {
    const refused = run({
      args: ["--remove-copied-login"],
      psql: 'case "$(cat "$f")" in *copied-login*) echo "ERROR:  the copied App Review login is a member of a chapter not named App Review" >&2; exit 3;; esac',
    });
    assert.notEqual(refused.code, 0);
    assert.match(refused.out, /not named App Review/);
    assert.ok(!refused.calls.some((c) => c.startsWith("seed auth")), refused.calls.join("\n"));
  });

  it("refuses an unknown argument before anything", () => {
    const { code, out, calls } = run({ args: ["--bogus"] });
    assert.notEqual(code, 0);
    assert.match(out, /usage: app-review-seed\.sh/);
    assert.deepEqual(calls, []);
  });

  it("stops at a login it didn't make before touching the database", () => {
    const { code, out, calls } = run({ seed: 'if (process.argv[2] === "auth") { console.error("an auth user with that email already exists and this script did not create it"); process.exit(1); }' });
    assert.equal(code, 1);
    assert.match(out, /did not create it/);
    assert.equal(calls.some((c) => c.startsWith("psql ") || c.startsWith("seed storage")), false);
  });

  it("stops at a failed dry run before removing anything", () => {
    const { code, calls } = run({ psql: 'grep -q ROLLBACK "$f" && exit 3; exit 0' });
    assert.notEqual(code, 0);
    assert.equal(calls.filter((c) => c.startsWith("psql ")).length, 1, "only the dry run reached the database");
    assert.equal(calls.some((c) => c.startsWith("seed storage")), false);
  });

  it("refuses a seed that isn't one transaction, so the dry run can't commit", () => {
    const { code, out, calls } = run({ seed: 'if (args[0] === "sql" && args.includes("--reviewer")) { process.stdout.write("COMMIT;\\n"); }' });
    assert.notEqual(code, 0);
    assert.match(out, /The seed isn't one BEGIN; \.\.\. COMMIT; transaction/);
    assert.equal(calls.some((c) => c.startsWith("psql ")), false);
  });

  it("refuses a project that isn't production's before it links anything", () => {
    const { code, calls } = run({ ref: getEnvironment("staging").supabaseProjectRef });
    assert.notEqual(code, 0);
    assert.deepEqual(calls, []);
  });

  it("names every missing value and does nothing", () => {
    const { code, out, calls } = run({ env: { DEMO_PASSWORD: "", SUPABASE_ANON_KEY: "" } });
    assert.equal(code, 1);
    assert.match(out, /Not set: SUPABASE_ANON_KEY DEMO_PASSWORD\./);
    assert.match(out, /APP_REVIEW_PASSWORD are secrets of the GitHub `production` environment/);
    assert.deepEqual(calls, []);
  });

  it("stops at a refused dry run, and holds back the lines where Postgres quotes a row", () => {
    const { code, out, calls } = run({
      psql: [
        'echo "ERROR:  a demo account is still referenced from public.events.created_by" >&2',
        'echo "DETAIL:  Key (id)=(someone@example.test) is still referenced" >&2',
        'echo "CONTEXT:  PL/pgSQL function inline_code_block line 9" >&2',
        "exit 3",
      ].join("\n"),
    });
    assert.notEqual(code, 0);
    assert.match(out, /still referenced from public\.events\.created_by/);
    assert.doesNotMatch(out, /someone@example\.test|PL\/pgSQL/);
    assert.equal(calls.filter((c) => c.startsWith("psql ")).length, 1, "nothing after the dry run ran");
    assert.equal(calls.some((c) => c.startsWith("seed storage")), false);
  });

  it("stops when verify fails, with its line", () => {
    const { code, out } = run({ seed: 'if (process.argv[2] === "verify") { console.error("verify: Chapter Meeting has started; re-seed"); process.exit(1); }' });
    assert.equal(code, 1);
    assert.match(out, /verify: Chapter Meeting has started/);
  });
});
