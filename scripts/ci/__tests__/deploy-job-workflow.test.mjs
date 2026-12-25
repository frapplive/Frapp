// Pins `_deploy.yml` (#2804), the job `deploy-production.yml` calls: its
// interface, the order of its steps, and what it may write. Production's own
// layers are pinned in `deploy-production-fence.test.mjs`.
//
// No PR check runs the job, so none would notice any of these going wrong: a
// frontend going live before the migration or the API it calls, or a step that
// carries on past a failure.
//
// Parsed by hand (`helpers/workflow-yaml.mjs`), not with a YAML library:
// `yaml` is present here only as a transitive override, not a declared
// dependency.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { workflowFiles, workflowJobs, workflowKeys, workflowSteps } from "./helpers/workflow-yaml.mjs";

const WORKFLOW_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", ".github", "workflows");
const CALLER = join(WORKFLOW_DIR, "deploy-production.yml");
const SHARED = join(WORKFLOW_DIR, "_deploy.yml");
const INPUT_SHA = "${{ inputs.sha }}";

const withoutComments = (raw) =>
  raw
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .join("\n");
const sharedText = readFileSync(SHARED, "utf8");
const sharedUncommented = withoutComments(sharedText);

const jobIn = (file, id) => {
  const found = workflowJobs(file).find((j) => j.jobId === id);
  assert.ok(found, `${file.split("/").pop()} has no job "${id}"`);
  return found;
};
const sharedJob = () => jobIn(SHARED, "deploy");
const deploySteps = () => workflowSteps(SHARED).filter((s) => s.jobId === "deploy");
const step = (name) => {
  const found = deploySteps().find((s) => s.name === name);
  assert.ok(found, `the deploy job has no step named "${name}"`);
  return found;
};
const indexOf = (predicate, what) => {
  const index = deploySteps().findIndex(predicate);
  assert.ok(index >= 0, `the deploy job has no step that ${what}`);
  return index;
};
/**
 * `_deploy.yml`'s `on.workflow_call` block as `{ triggers, inputs, outputs }`:
 * the trigger names under `on:`, and each input or output as a Map of its own
 * keys. `workflowKeys` reads one level of nesting only, and this block has
 * three.
 */
function workflowCall() {
  const lines = sharedUncommented.split("\n");
  const under = (start, indent) => {
    const body = [];
    for (const line of lines.slice(start + 1)) {
      if (line.trim() === "") continue;
      if (line.search(/\S/) <= indent) break;
      body.push(line);
    }
    return body;
  };
  const keyed = (body, indent) => {
    const out = new Map();
    let current = null;
    for (const line of body) {
      const depth = line.search(/\S/);
      const m = line.match(/^\s*([A-Za-z_-]+):\s*(.*)$/);
      if (!m) continue;
      if (depth === indent) out.set(m[1], (current = new Map()));
      else if (depth === indent + 2 && current) current.set(m[1], m[2].replace(/^["']|["']$/g, ""));
    }
    return out;
  };
  const on = lines.findIndex((l) => /^on:\s*$/.test(l));
  const triggers = under(on, 0).filter((l) => /^ {2}\S/.test(l)).map((l) => l.trim().replace(/:.*$/, ""));
  const call = lines.findIndex((l) => /^ {2}workflow_call:\s*$/.test(l));
  const section = (name) => {
    const at = lines.findIndex((l, i) => i > call && new RegExp(`^ {4}${name}:\\s*$`).test(l));
    return at === -1 ? new Map() : keyed(under(at, 4), 6);
  };
  return { triggers, inputs: section("inputs"), outputs: section("outputs") };
}
const USES_INFISICAL = /uses:\s*\.\/\.github\/actions\/infisical-secrets/;
const runsVercel = (phase) => (s) => s.body.includes("scripts/ci/deploy-vercel.mjs") && s.env.get("DEPLOY_PHASE") === phase;

describe("_deploy.yml: the shared job's interface", () => {
  it("is callable only: nothing but a caller in this repo starts a deploy", () => {
    assert.deepEqual(workflowCall().triggers, ["workflow_call"], "no trigger but a caller in this repo");
  });

  it("names production itself, so it gets that environment's secrets and rules", () => {
    // Google's sign-in is pinned to this name too (scripts/gcp/lib.sh).
    assert.equal(sharedJob().keys.get("environment"), "production");
    assert.deepEqual([...workflowCall().inputs.keys()], ["sha", "dry_run", "scope", "version"]);
  });

  it("checks its inputs before it checks anything out", () => {
    // What it refuses is run below; here, that it runs first, on every run.
    const guard = deploySteps()[0];
    assert.equal(guard.if, null);
    assert.equal(guard.env.get("DRY_RUN"), "${{ inputs.dry_run }}");
    assert.equal(guard.env.get("SCOPE"), "${{ inputs.scope }}");
    assert.ok(deploySteps().findIndex((s) => /uses: actions\/checkout@/.test(s.body)) > 0);
  });

  // Run the step's own bash, not a regex over it: a refusal that prints an
  // error and carries on would pass any text match (#2804 review).
  it("fails the job on every refusal, and prints the proof line only when all three secrets arrived", () => {
    const guard = deploySteps()[0];
    const script = guard.body
      .split("\n")
      .slice(guard.body.split("\n").findIndex((l) => /^\s*run: \|\s*$/.test(l)) + 1)
      .filter((l) => l.trim() !== "")
      .map((l) => l.replace(/^ {10}/, ""))
      .join("\n");
    assert.match(script, /^set -euo pipefail/, "the whole run block, from its first line");
    const ok = {
      DEPLOY_SHA: "0123456789abcdef0123456789abcdef01234567",
      DRY_RUN: "false",
      SCOPE: "full",
      GITHUB_RUN_ATTEMPT: "1",
      HAS_INFISICAL_MACHINE_IDENTITY_ID: "true",
      HAS_INFISICAL_CLIENT_SECRET: "true",
      HAS_VERCEL_API_KEY: "true",
    };
    const run = (overrides) =>
      spawnSync("bash", ["-c", script], {
        env: { PATH: process.env.PATH, ...ok, ...overrides },
        encoding: "utf8",
      });
    const PROOF = /secrets reached this called job \(its environment: key, and the caller's secrets: inherit\)/;

    for (const [label, overrides] of [
      ["a full run", {}],
      ["a dry run", { DRY_RUN: "true" }],
      ["migrations only", { SCOPE: "migrations-only" }],
    ]) {
      const green = run(overrides);
      assert.equal(green.status, 0, `${label}: ${green.stdout}${green.stderr}`);
      assert.match(green.stdout, PROOF, label);
    }

    for (const [label, overrides] of [
      ["empty sha", { DEPLOY_SHA: "" }],
      ["short sha", { DEPLOY_SHA: "0123456" }],
      ["uppercase sha", { DEPLOY_SHA: "0123456789ABCDEF0123456789ABCDEF01234567" }],
      ["sha with a trailing space", { DEPLOY_SHA: "0123456789abcdef0123456789abcdef01234567 " }],
      ["a scope it doesn't know", { SCOPE: "api-only" }],
      ["an empty scope", { SCOPE: "" }],
      ["a dry_run that isn't a boolean", { DRY_RUN: "yes" }],
      ["a re-run", { GITHUB_RUN_ATTEMPT: "2" }],
      ["no Vercel key", { HAS_VERCEL_API_KEY: "false" }],
      ["no Infisical id", { HAS_INFISICAL_MACHINE_IDENTITY_ID: "false" }],
      ["no Infisical secret", { HAS_INFISICAL_CLIENT_SECRET: "false" }],
    ]) {
      const refused = run(overrides);
      assert.equal(refused.status, 1, `${label}: ${refused.stdout}`);
      assert.match(refused.stdout, /::error::/, label);
      assert.doesNotMatch(refused.stdout, PROOF, `${label}: no proof line on a refusal`);
    }
    assert.match(run({ HAS_VERCEL_API_KEY: "false" }).stdout, /did not reach this called job: VERCEL_API_KEY/);
  });

  it("checks that the environment's secrets reached it, by name and never by value", () => {
    const guard = deploySteps()[0];
    for (const name of ["INFISICAL_MACHINE_IDENTITY_ID", "INFISICAL_CLIENT_SECRET", "VERCEL_API_KEY"]) {
      assert.equal(guard.env.get(`HAS_${name}`), `\${{ secrets.${name} != '' }}`, name);
      assert.match(guard.body, new RegExp(`missing\\+=\\(${name}\\)`), name);
    }
    // No secret value in this step's environment: only the comparisons.
    assert.doesNotMatch(guard.body, /: \$\{\{ secrets\.[A-Z_]+ \}\}/);
  });
});

describe("_deploy.yml: the deploy job", () => {
  it("queues rather than cancels, under the migration lock", () => {
    // Cancelling mid-`db push` half-migrates the database; cancelling between
    // the API and the upload splits the hosts across commits. The group's name
    // is the one frapp-internal/database/how-migrations-ship.mdx documents.
    const concurrency = sharedJob().keys.get("concurrency");
    assert.equal(concurrency.get("group"), "db-migrate-production");
    assert.equal(concurrency.get("cancel-in-progress"), "false");
  });

  it("checks out full history at the caller's commit, for the trusted ref", () => {
    const checkout = deploySteps().find((s) => /uses: actions\/checkout@/.test(s.body));
    assert.ok(checkout, "the deploy job checks out the commit");
    assert.match(checkout.body, /ref: \$\{\{ inputs\.sha \}\}/);
    assert.match(checkout.body, /fetch-depth: 0/);
    assert.match(checkout.body, /persist-credentials: false/, "third-party actions run in this job, which holds the environment's secrets");
  });

  it("names the commit with DEPLOY_SHA, never a step-level GITHUB_SHA or the event", () => {
    // `GITHUB_` is a reserved prefix: `env: GITHUB_SHA:` in a step is silently
    // ignored, and on a `workflow_run` event the ambient value is the default
    // branch's tip, not the commit CI verified. The shared job takes the
    // commit from its input only; the event is the caller's business.
    assert.doesNotMatch(sharedUncommented, /^\s*GITHUB_SHA:/m, "use DEPLOY_SHA");
    assert.doesNotMatch(sharedUncommented, /github\.event\./, "the shared job reads its inputs, not the caller's event");
    for (const name of ["Build the API image", "Build the Vercel production bundles (web + landing)", "Deploy the API to Cloud Run", "Upload the commit to Vercel production (web + landing)"]) {
      assert.equal(step(name).env.get("DEPLOY_SHA"), INPUT_SHA, `${name} must name the caller's commit`);
    }
  });

  it("pins the Vercel CLI to an exact version", () => {
    const match = sharedUncommented.match(/npm install --global vercel@(\S+)/);
    assert.ok(match, "must install a pinned Vercel CLI");
    assert.match(match[1], /^\d+\.\d+\.\d+$/, `expected an exact version, got ${match[1]}`);
  });
});

// ── The order (#2803) ────────────────────────────────────────────────────────
// `deploy-production-fence.test.mjs` pins the order of everything that ships.
describe("_deploy.yml: the secrets' place in the order", () => {
  it("injects Infisical after every install, and records the baseline immediately before", () => {
    // No package install script, and no third-party action, may run with the
    // store in its environment. A baseline recorded after the injection holds
    // the whole store; `infisicalBuildEnv` refuses one at runtime, and this
    // catches it in review.
    const inject = indexOf((s) => USES_INFISICAL.test(s.body), "injects Infisical");
    assert.equal(deploySteps().filter((s) => USES_INFISICAL.test(s.body)).length, 1);
    assert.ok(indexOf((s) => /\bnpm ci\b/.test(s.body), "runs npm ci") < inject);
    assert.ok(indexOf((s) => /npm install --global vercel@/.test(s.body), "installs the Vercel CLI") < inject);
    assert.ok(indexOf((s) => /uses:\s*\.\/\.github\/actions\/supabase-cli/.test(s.body), "sets up the Supabase CLI") < inject);
    assert.equal(indexOf((s) => s.body.includes("scripts/ci/record-env-baseline.mjs"), "records the env baseline"), inject - 1);
    assert.match(deploySteps()[inject].body, /env-slug:\s*"prod"/);
  });

  it("reads the baseline, and the stash, from the same place in both Vercel phases", () => {
    const record = deploySteps().find((s) => s.body.includes("scripts/ci/record-env-baseline.mjs"));
    const written = record.env.get("VERCEL_BUILD_ENV_BASELINE");
    assert.ok(written, "the record step names no VERCEL_BUILD_ENV_BASELINE");
    assert.match(written, /^\$\{\{ runner\.temp \}\}\//, "outside the checkout, so nothing uploads it");
    const build = deploySteps().find(runsVercel("build"));
    const upload = deploySteps().find(runsVercel("upload"));
    for (const phase of [build, upload]) assert.equal(phase.env.get("VERCEL_BUILD_ENV_BASELINE"), written);
    assert.ok(build.env.get("VERCEL_BUILD_STASH_DIR"), "the build phase stashes each project's output");
    assert.equal(upload.env.get("VERCEL_BUILD_STASH_DIR"), build.env.get("VERCEL_BUILD_STASH_DIR"));
  });

  it("carries on past no failure: only the API watch runs after one", () => {
    // `always()`, `failure()`, `!cancelled()` or `continue-on-error` on any
    // step would let the job ship past a failed build, migration or check.
    for (const s of deploySteps()) {
      assert.doesNotMatch(s.body, /continue-on-error/, `${s.name} must not swallow a failure`);
      if (/api-watch\.mjs/.test(s.body)) continue;
      assert.doesNotMatch(s.if ?? "", /always\(\)|failure\(\)|cancelled\(\)/, `${s.name} must not run past a failure`);
    }
    assert.equal(step("Run migrations (dry-run)").if, null, "the dry run runs on every run");
    assert.equal(step("Run migrations (apply)").if, "${{ !inputs.dry_run }}");
    for (const name of ["Run migrations (dry-run)", "Run migrations (apply)"]) {
      assert.equal(step(name).env.get("TARGET_ENVIRONMENT"), "production", name);
    }
  });
});

describe("_deploy.yml: what it may write", () => {
  it("writes nothing on GitHub, and asks only for its own OIDC token", () => {
    // The deploy job handles every credential of its environment. The API image
    // goes to the environment's Artifact Registry, signed in with the job's own
    // OIDC token (#5228).
    assert.equal(workflowKeys(SHARED).get("permissions").get("contents"), "read");
    assert.deepEqual(
      workflowJobs(SHARED).map((j) => j.jobId),
      ["deploy"],
      "a second job in _deploy.yml needs its own permissions check here",
    );
    // Parsed, so a flow-style map or a quoted key reads differently and fails.
    assert.deepEqual(Object.fromEntries(sharedJob().keys.get("permissions")), { contents: "read", "id-token": "write" });
    // And any `write` value anywhere else in the file, trailing comment or not.
    assert.equal(
      (sharedUncommented.match(/:\s*["']?write\b/g) ?? []).length,
      1,
      "the shared deploy job's id-token: write is the file's only write grant",
    );
    // A called job gets no more than its caller grants, so the caller must
    // grant exactly what it asks, or GitHub refuses the run at startup.
    assert.deepEqual(
      Object.fromEntries(jobIn(CALLER, "deploy").keys.get("permissions")),
      { contents: "read", "id-token": "write" },
      "deploy-production.yml's deploy job must grant what _deploy.yml's job asks",
    );
  });
});

describe("_deploy.yml: the source-map check (#2489)", () => {
  it("notes when the builds begin, before every build that uploads maps", () => {
    const names = deploySteps().map((s) => s.name);
    const start = names.indexOf("Note when this run's builds begin");
    assert.ok(start >= 0, "the deploy job notes when its builds begin");
    const noted = deploySteps()[start];
    assert.match(noted.body, /^\s*id: builds-start$/m);
    assert.equal(noted.if, null, "every run notes it");
    assert.match(noted.body, /echo "at=\$\(date -u \+%Y-%m-%dT%H:%M:%SZ\)" >> "\$GITHUB_OUTPUT"/);
    for (const later of [
      "Build the Vercel production bundles (web + landing)",
      "Build the API image",
    ]) {
      assert.ok(start < names.indexOf(later), `${later} comes after the note`);
    }
  });

  it("hands its verdicts to the caller as the `sourcemaps` output, with a sign that a check ran", () => {
    assert.equal(workflowCall().outputs.get("sourcemaps").get("value"), "${{ jobs.deploy.outputs.sourcemaps }}");
    assert.equal(workflowCall().outputs.get("sourcemaps-checked").get("value"), "${{ jobs.deploy.outputs.sourcemaps-checked }}");
    const outputs = sharedJob().keys.get("outputs");
    assert.equal(outputs.get("sourcemaps"), "${{ steps.sourcemaps.outputs.verdicts }}");
    assert.equal(outputs.get("sourcemaps-checked"), "${{ steps.sourcemaps.outcome }}");
  });
});

describe("_deploy.yml: its callers", () => {
  it("is called by deploy-production.yml alone", () => {
    // A second caller would migrate and ship outside the run the snapshot
    // publisher and the migration gates watch (#2804 review).
    const callers = [];
    for (const file of workflowFiles().filter((f) => f !== "_deploy.yml")) {
      for (const j of workflowJobs(join(WORKFLOW_DIR, file))) {
        const uses = String(j.keys.get("uses") ?? "").replace(/^["']|["']$/g, "");
        if (!/\.github\/workflows\/_deploy\.yml(@|$)/.test(uses)) continue;
        callers.push(`${file}/${j.jobId}`);
      }
    }
    assert.deepEqual(callers, ["deploy-production.yml/deploy"]);
  });
});
