// app-review-seed.sh: the App Review chapter re-seed on production (#8243).
// `supabase`, `psql` and seed-demo.mjs are stubbed; what matters is the order
// of the six steps, the refusals, and what a failed step may print, because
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

function run({ ref = PROD, env = {}, psql = 'exit 0', seed = "" } = {}) {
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
        'echo "psql $d $(head -c 40 "$f" | tr -d "\\n") pw=${PGPASSWORD:+set}" >> "$CALLS"',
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
        'if (args[0] === "sql") process.stdout.write(`-- sql ${args.slice(3).join(" ") || "seed"}\\nSELECT 1;\\n`);',
        seed,
        "",
      ].join("\n"),
    );
    const result = spawnSync("/bin/bash", [SCRIPT], {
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
  it("runs the six steps in order against production's pooler, then leaves the checkout unlinked", () => {
    const { code, out, calls, linked } = run();
    assert.equal(code, 0, out);
    const url = `postgresql://postgres.${PROD}@aws-0-us-east-1.pooler.supabase.com:5432/postgres`;
    assert.deepEqual(calls, [
      `supabase link --project-ref ${PROD}`,
      "supabase unlink",
      "seed sql --namespace a9900000 --remove allow=true",
      `psql ${url} -- sql --removeSELECT 1; pw=set`,
      "seed storage --namespace a9900000 --remove allow=true",
      "seed auth --namespace a9900000 allow=true",
      "seed sql --namespace a9900000 --reviewer allow=true",
      `psql ${url} -- sql --reviewerSELECT 1; pw=set`,
      "seed storage --namespace a9900000 allow=true",
      "seed verify --namespace a9900000 --reviewer --api-url https://api.frapp.live allow=true",
    ]);
    assert.equal(linked, false);
    assert.match(out, /6\/6 Signing in as the reviewer/);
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

  it("stops at a refused removal, and holds back the lines where Postgres quotes a row", () => {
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
    assert.equal(calls.filter((c) => c.startsWith("seed ")).length, 1, "nothing after the removal ran");
  });

  it("stops when verify fails, with its line", () => {
    const { code, out } = run({ seed: 'if (process.argv[2] === "verify") { console.error("verify: Chapter Meeting has started; re-seed"); process.exit(1); }' });
    assert.equal(code, 1);
    assert.match(out, /verify: Chapter Meeting has started/);
  });
});
