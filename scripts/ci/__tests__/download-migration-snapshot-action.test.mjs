// Behaviour tests for the find step of
// .github/actions/download-migration-snapshot/action.yml (#2518).
//
// The step is inline shell in a composite action, so it has no unit-test seam
// of its own. These tests extract its script straight out of the YAML (the
// same text-based way deploy-production-fence.test.mjs does) and run it
// against a stubbed `gh` that answers from fixtures. What they pin:
//
//   - that `wait` ignores Deploy staging and any deploy still in progress. It
//     used to wait for both, and on an evening of merges minutes apart it failed
//     PRs it had not tested (#2832);
//   - that `wait` does wait for the publish a finished Deploy production run
//     triggers, and fails, naming the publisher, when that never lands;
//   - that `use` looks at no deploy at all;
//   - that a snapshot from anywhere but `main`, its forks included, is passed
//     over: anyone who can push a branch could forge one (#2518, #2583);
//   - that a deploy list or a jobs list it cannot read is an error in `wait`,
//     never "no deploy since";
//   - that every Actions API read retries a transient error, so one blip does
//     not fail the step, and does not retry a 4xx.
//
// `sleep` and `date` share a stubbed clock: a sleep returns at once and moves the
// clock on, so the whole 25-minute wait runs in no time.

import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const ACTION = join(REPO_ROOT, ".github", "actions", "download-migration-snapshot", "action.yml");
const REPO = "example/repo";
const RUN_STARTED = "2026-09-23T12:00:00Z";

// The step needs bash and jq, as the runner provides. Off CI a missing jq
// skips the suite; on CI it fails, so the check can't quietly stop running.
const hasJq = spawnSync("jq", ["--version"]).status === 0;
const skip = !hasJq && !process.env.CI ? "jq is not installed" : false;

/**
 * The `Find the newest snapshot published from main` step's literal `run:`
 * block.
 *
 * The search is bounded by the step. An unbounded forward search binds to a
 * later step's script when this one's block header changes, and every case
 * then fails for a reason that isn't there (the trap
 * `helpers/workflow-yaml.mjs` describes). That helper reads workflow jobs, not
 * a composite action's `runs.steps`, so the bounded reader stays here. A
 * folded (`>`) block would change the script's lines, so only `|` is accepted.
 */
function extractFindScript() {
  const lines = readFileSync(ACTION, "utf8").split("\n");
  const stepIndex = lines.findIndex((line) => /^\s*- name: Find the newest snapshot published from main\s*$/.test(line));
  assert.notEqual(stepIndex, -1, "find step not found in download-migration-snapshot/action.yml");
  const stepIndent = lines[stepIndex].match(/^\s*/)[0].length;
  let stepEnd = lines.findIndex(
    (line, i) => i > stepIndex && line.trim() !== "" && line.match(/^\s*/)[0].length <= stepIndent,
  );
  if (stepEnd === -1) stepEnd = lines.length;
  const runIndex = lines.findIndex((line, i) => i > stepIndex && i < stepEnd && /^\s*run:\s*\|[-+]?\s*$/.test(line));
  assert.notEqual(runIndex, -1, "the find step has no literal `run: |` block of its own");

  const runIndent = lines[runIndex].match(/^\s*/)[0].length;
  const body = [];
  for (let i = runIndex + 1; i < stepEnd; i += 1) {
    const line = lines[i];
    if (line.trim() === "") {
      body.push("");
      continue;
    }
    if (line.match(/^\s*/)[0].length <= runIndent) break;
    body.push(line.slice(runIndent + 2));
  }
  const script = body.join("\n");
  assert.doesNotMatch(script, /\$\{\{/, "the find script should take its inputs from env, not expressions");
  return script;
}

// `gh api PATH [--jq EXPR]`, answered from ROUTES: one
// `<regex>\t<file>[\t<failFirst>]` per line, first match wins. A route with
// failFirst fails that many calls before it answers, like a transient 5xx. No
// match, or a route to a missing file, fails every time, like an unreachable
// API. Every requested path is logged to GH_CALLS.
const FAKE_GH = `#!/usr/bin/env bash
[ "$1" = api ] || exit 2
shift; path="$1"; shift
expr=""
if [ "\${1:-}" = "--jq" ]; then expr="$2"; fi
echo "$path" >> "$GH_CALLS"
n=0
while IFS=$'\\t' read -r pattern file fail_first; do
  n=$((n + 1))
  [ -n "$pattern" ] || continue
  if [[ "$path" =~ $pattern ]]; then
    count_file="$FIXTURES/.route-$n"
    # Errors in gh's own words: gh 2.63.0 prints the body on stdout and the
    # status on stderr. HTTP404 always fails. HTTP429 fails once, then serves
    # the fixture named in the third column.
    if [ "$file" = HTTP404 ]; then
      echo '{"message":"Not Found","status":"404"}'
      echo 'gh: Not Found (HTTP 404)' >&2
      exit 1
    fi
    if [ "$file" = HTTP429 ]; then
      if [ ! -f "$count_file" ]; then
        echo 1 > "$count_file"
        echo '{"message":"API rate limit exceeded","status":"429"}'
        echo 'gh: API rate limit exceeded (HTTP 429)' >&2
        exit 1
      fi
      file="$fail_first"
    elif [ -n "$fail_first" ]; then
      count=$(cat "$count_file" 2>/dev/null || echo 0)
      if [ "$count" -lt "$fail_first" ]; then
        echo $((count + 1)) > "$count_file"
        echo '{"message":"Server Error"}'
        echo 'gh: Server Error (HTTP 502)' >&2
        exit 1
      fi
    fi
    [ -f "$FIXTURES/$file" ] || exit 1
    if [ -n "$expr" ]; then jq -r "$expr" "$FIXTURES/$file"; else cat "$FIXTURES/$file"; fi
    exit $?
  fi
done < "$ROUTES"
exit 1
`;

let workspace;
let scriptPath;
let binDir;

function run({ onStale, fixtures, routes, publishAt = "" }) {
  const dir = mkdtempSync(join(workspace, "case-"));
  for (const [name, body] of Object.entries(fixtures)) {
    writeFileSync(join(dir, name), JSON.stringify(body));
  }
  writeFileSync(join(dir, "routes.tsv"), routes.map((route) => route.join("\t")).join("\n") + "\n");
  for (const f of ["output", "calls", "sleeps"]) writeFileSync(join(dir, f), "");
  writeFileSync(join(dir, "clock"), "0");

  const result = spawnSync("bash", [scriptPath], {
    encoding: "utf8",
    env: {
      PATH: `${binDir}:${process.env.PATH}`,
      HOME: process.env.HOME ?? "",
      RUNNER_TEMP: dir,
      GITHUB_OUTPUT: join(dir, "output"),
      GITHUB_SERVER_URL: "https://github.example",
      GH_TOKEN: "unused",
      REPO,
      ON_STALE: onStale,
      FIXTURES: dir,
      ROUTES: join(dir, "routes.tsv"),
      GH_CALLS: join(dir, "calls"),
      SLEEPS: join(dir, "sleeps"),
      CLOCK: join(dir, "clock"),
      PUBLISH_AT: String(publishAt),
    },
  });
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
    output: readFileSync(join(dir, "output"), "utf8"),
    calls: readFileSync(join(dir, "calls"), "utf8").split("\n").filter(Boolean),
    sleeps: readFileSync(join(dir, "sleeps"), "utf8").split("\n").filter(Boolean),
  };
}

const publisherRun = (id, startedAt) => ({
  id,
  head_sha: "pubsha",
  head_branch: "main",
  event: "workflow_run",
  run_started_at: startedAt,
  head_repository: { full_name: REPO },
});

// One trusted publisher run whose commit is on main.
const PUBLISHER = {
  "publisher.json": { workflow_runs: [publisherRun(7001, RUN_STARTED)] },
  "main-ref.json": { object: { sha: "mainsha" } },
  "compare.json": { status: "ahead" },
  "none.json": { workflow_runs: [] },
};
const PUBLISHER_ROUTES = [
  ["/git/ref/heads/main$", "main-ref.json"],
  ["/actions/workflows/migration-snapshot\\.yml/runs", "publisher.json"],
  ["/compare/pubsha\\.\\.\\.mainsha$", "compare.json"],
];

const deployRun = (id, updatedAt) => ({ id, updated_at: updatedAt, head_repository: { full_name: REPO } });
const jobs = (...completed) => ({ jobs: completed.map((completed_at) => ({ completed_at })) });

describe("download-migration-snapshot find step", { skip }, () => {
  before(() => {
    workspace = mkdtempSync(join(tmpdir(), "download-snapshot-"));
    binDir = join(workspace, "bin");
    spawnSync("mkdir", ["-p", binDir]);
    writeFileSync(join(binDir, "gh"), FAKE_GH);
    chmodSync(join(binDir, "gh"), 0o755);
    // The stub logs each delay to SLEEPS, so the backoff itself is asserted. The
    // clock is their sum. When it passes PUBLISH_AT, the publish the step is
    // waiting for lands: published.json replaces publisher.json.
    writeFileSync(
      join(binDir, "sleep"),
      `#!/usr/bin/env bash
echo "$1" >> "$SLEEPS"
now=$(( $(cat "$CLOCK") + $1 ))
echo "$now" > "$CLOCK"
if [ -n "$PUBLISH_AT" ] && [ "$now" -ge "$PUBLISH_AT" ]; then
  cp "$FIXTURES/published.json" "$FIXTURES/publisher.json"
fi
`,
    );
    chmodSync(join(binDir, "sleep"), 0o755);
    writeFileSync(join(binDir, "date"), '#!/usr/bin/env bash\n[ "$*" = +%s ] || exit 2\ncat "$CLOCK"\n');
    chmodSync(join(binDir, "date"), 0o755);
    scriptPath = join(workspace, "find.sh");
    writeFileSync(scriptPath, extractFindScript());
  });
  after(() => rmSync(workspace, { recursive: true, force: true }));

  it("use: takes the newest trusted snapshot and looks at no deploy", () => {
    const r = run({ onStale: "use", fixtures: PUBLISHER, routes: PUBLISHER_ROUTES });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.match(r.output, /run-id=7001/);
    assert.deepEqual(r.calls.filter((path) => path.includes("/deploy-")), []);
    assert.deepEqual(r.sleeps, []);
  });

  it("wait: passes at once while Deploy staging is running and has finished since (#2832)", () => {
    // Staging deploys on every merge, so "no staging deploy in flight" can stay
    // false for hours. Every staging lookup here would answer "busy".
    const busy = { workflow_runs: [deployRun(21, "2026-09-23T12:10:00Z")] };
    const r = run({
      onStale: "wait",
      fixtures: { ...PUBLISHER, "staging-busy.json": busy, "jobs-21.json": jobs("2026-09-23T12:08:00Z") },
      routes: [
        ...PUBLISHER_ROUTES,
        ["/deploy-staging\\.yml/runs", "staging-busy.json"],
        ["/runs/21/jobs", "jobs-21.json"],
        ["/deploy-production\\.yml/runs", "none.json"],
      ],
    });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.match(r.output, /run-id=7001/);
    assert.deepEqual(r.sleeps, []);
    assert.equal(r.calls.some((path) => path.includes("deploy-staging")), false);
  });

  it("wait: asks only for finished Deploy production runs, never one in progress", () => {
    // With Deploy on merge on, production deploys much of the day. Waiting for
    // one in progress would bring #2832 back from the other side.
    const r = run({
      onStale: "wait",
      fixtures: { ...PUBLISHER, "prod-running.json": { workflow_runs: [deployRun(22, "2026-09-23T12:20:00Z")] } },
      routes: [
        ...PUBLISHER_ROUTES,
        ["/deploy-production\\.yml/runs.*status=completed", "none.json"],
        ["/deploy-production\\.yml/runs", "prod-running.json"],
      ],
    });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    const asked = r.calls.filter((path) => path.includes("/deploy-production.yml/runs"));
    assert.ok(asked.length > 0, "wait must look at Deploy production");
    assert.ok(asked.every((path) => path.includes("status=completed")), asked.join("\n"));
  });

  it("wait: a Deploy production run that finished before the snapshot needs no wait", () => {
    const r = run({
      onStale: "wait",
      fixtures: {
        ...PUBLISHER,
        // `updated_at` trails the last job by minutes, so only the jobs show that
        // this run ended before the snapshot started: it is the run that
        // triggered it.
        "prod.json": { workflow_runs: [deployRun(23, "2026-09-23T12:03:00Z")] },
        "jobs-23.json": jobs("2026-09-23T11:50:00Z", "2026-09-23T11:59:00Z"),
      },
      routes: [...PUBLISHER_ROUTES, ["/deploy-production\\.yml/runs", "prod.json"], ["/runs/23/jobs", "jobs-23.json"]],
    });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.match(r.output, /run-id=7001/);
    assert.deepEqual(r.sleeps, []);
  });

  const deployedSince = {
    fixtures: {
      ...PUBLISHER,
      "prod.json": { workflow_runs: [deployRun(24, "2026-09-23T12:10:00Z")] },
      "jobs-24.json": jobs("2026-09-23T12:05:00Z", "2026-09-23T12:08:00Z"),
    },
    routes: [...PUBLISHER_ROUTES, ["/deploy-production\\.yml/runs", "prod.json"], ["/runs/24/jobs", "jobs-24.json"]],
  };

  it("wait: waits for the publish a finished Deploy production run triggers, then uses that one", () => {
    const r = run({
      onStale: "wait",
      fixtures: {
        ...deployedSince.fixtures,
        "published.json": {
          workflow_runs: [publisherRun(7002, "2026-09-23T12:08:05Z"), publisherRun(7001, RUN_STARTED)],
        },
      },
      routes: deployedSince.routes,
      publishAt: 90,
    });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.deepEqual(r.sleeps, ["45", "45"]);
    assert.match(r.output, /run-id=7002/);
    assert.match(r.stdout, /predates a Deploy production run that finished at 2026-09-23T12:08:00Z/);
  });

  it("wait: looks past the newest run, because a re-run of an older one can finish last", () => {
    // Run 31's `updated_at` passed the snapshot minutes after its last job, which
    // ended before it. Run 30, created earlier and re-run, finished after.
    const r = run({
      onStale: "wait",
      fixtures: {
        ...PUBLISHER,
        "prod.json": {
          workflow_runs: [deployRun(31, "2026-09-23T12:12:00Z"), deployRun(30, "2026-09-23T12:10:00Z")],
        },
        "jobs-31.json": jobs("2026-09-23T11:58:00Z"),
        "jobs-30.json": jobs("2026-09-23T12:09:00Z"),
        "published.json": { workflow_runs: [publisherRun(7002, "2026-09-23T12:09:05Z")] },
      },
      routes: [
        ...PUBLISHER_ROUTES,
        ["/deploy-production\\.yml/runs", "prod.json"],
        ["/runs/31/jobs", "jobs-31.json"],
        ["/runs/30/jobs", "jobs-30.json"],
      ],
      publishAt: 45,
    });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.deepEqual(r.sleeps, ["45"]);
    assert.match(r.output, /run-id=7002/);
  });

  it("wait: fails after 25 minutes, naming the publisher, when that publish never lands", () => {
    const r = run({ onStale: "wait", ...deployedSince });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /::error::Waited 25 minutes: .*migration-snapshot\.yml/);
    const waited = r.sleeps.length * 45;
    assert.ok(waited >= 1500 && waited < 1545, `waited ${waited}s`);
    assert.equal(r.output, "");
  });

  it("wait: a Deploy production run from another repository (a fork's `main`) is not counted", () => {
    const r = run({
      onStale: "wait",
      fixtures: {
        ...PUBLISHER,
        "prod.json": {
          workflow_runs: [{ ...deployRun(25, "2026-09-23T12:10:00Z"), head_repository: { full_name: "fork/repo" } }],
        },
      },
      routes: [...PUBLISHER_ROUTES, ["/deploy-production\\.yml/runs", "prod.json"]],
    });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.deepEqual(r.sleeps, []);
  });

  it("wait: a lookup it cannot read or parse fails the step instead of passing an unproven snapshot", () => {
    const cases = [
      { routes: PUBLISHER_ROUTES, fixtures: PUBLISHER, says: /Could not read the recent Deploy production runs/ },
      {
        routes: [...PUBLISHER_ROUTES, ["/deploy-production\\.yml/runs", "bad.json"]],
        fixtures: { ...PUBLISHER, "bad.json": { workflow_runs: "nonsense" } },
        says: /Could not parse the recent Deploy production runs/,
      },
      {
        routes: deployedSince.routes.slice(0, -1),
        fixtures: deployedSince.fixtures,
        says: /Could not read the jobs of Deploy production run 24/,
      },
    ];
    for (const { routes, fixtures, says } of cases) {
      const r = run({ onStale: "wait", routes, fixtures });
      assert.equal(r.status, 1, r.stdout);
      assert.match(r.stdout, says);
      assert.equal(r.output, "");
    }
  });

  it("retries a transient error on every read instead of failing the step", () => {
    // Each route fails twice, then answers: the third attempt must succeed.
    const r = run({
      onStale: "wait",
      fixtures: {
        ...PUBLISHER,
        "prod.json": { workflow_runs: [deployRun(26, "2026-09-23T12:03:00Z")] },
        "jobs-26.json": jobs("2026-09-23T11:59:00Z"),
      },
      routes: [
        ["/git/ref/heads/main$", "main-ref.json", "2"],
        ["/actions/workflows/migration-snapshot\\.yml/runs", "publisher.json", "2"],
        ["/compare/pubsha\\.\\.\\.mainsha$", "compare.json", "2"],
        ["/deploy-production\\.yml/runs", "prod.json", "2"],
        ["/runs/26/jobs", "jobs-26.json", "2"],
      ],
    });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.match(r.output, /run-id=7001/);
    assert.equal(r.calls.length, 15);
  });

  it("does not retry a 4xx other than 429: sending the same request again cannot fix it", () => {
    const r = run({
      onStale: "use",
      fixtures: PUBLISHER,
      routes: [["/actions/workflows/migration-snapshot\\.yml/runs", "HTTP404"], ...PUBLISHER_ROUTES],
    });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /Does the job grant 'actions: read'/);
    assert.match(r.stderr, /HTTP 404/);
    assert.equal(r.calls.filter((path) => path.includes("migration-snapshot.yml/runs")).length, 1);
  });

  it("gives up after three attempts on a read that keeps failing", () => {
    const r = run({
      onStale: "use",
      fixtures: PUBLISHER,
      routes: [["/git/ref/heads/main$", "main-ref.json", "3"], ...PUBLISHER_ROUTES.slice(1)],
    });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /::error::Could not read refs\/heads\/main/);
    assert.equal(r.calls.filter((path) => path.endsWith("/git/ref/heads/main")).length, 3);
    // lib/http.mjs's backoff: 1s, then 5s, and no sleep after the last attempt.
    assert.deepEqual(r.sleeps, ["1", "5"]);
  });

  it("retries a 429, which is a rate limit, not a wrong request", () => {
    const r = run({
      onStale: "use",
      fixtures: PUBLISHER,
      routes: [["/git/ref/heads/main$", "HTTP429", "main-ref.json"], ...PUBLISHER_ROUTES.slice(1)],
    });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.equal(r.calls.filter((path) => path.endsWith("/git/ref/heads/main")).length, 2);
    assert.deepEqual(r.sleeps, ["1"]);
  });

  // Each of these is newer than the trusted run, so only the check named keeps it
  // out. A forged snapshot would answer both required checks for its author.
  const newer = publisherRun(7009, "2026-09-23T12:30:00Z");
  for (const [what, untrusted, compare] of [
    ["from another repository", { ...newer, head_repository: { full_name: "fork/repo" } }],
    ["from another branch", { ...newer, head_branch: "feature" }],
    ["started by an event the publisher doesn't have", { ...newer, event: "pull_request" }],
    ["from a tag named main whose commit left main's history", { ...newer, head_sha: "forged" }, "diverged"],
    ["from a tag named main whose commit isn't on main yet", { ...newer, head_sha: "forged" }, "behind"],
  ]) {
    it(`passes over a snapshot ${what}`, () => {
      const r = run({
        onStale: "use",
        fixtures: {
          ...PUBLISHER,
          "publisher.json": { workflow_runs: [untrusted, publisherRun(7001, RUN_STARTED)] },
          "forged.json": { status: compare ?? "ahead" },
        },
        routes: [...PUBLISHER_ROUTES, ["/compare/forged\\.\\.\\.mainsha$", "forged.json"]],
      });
      assert.equal(r.status, 0, r.stderr + r.stdout);
      assert.match(r.output, /run-id=7001/);
      const asked = r.calls.filter((path) => path.includes("/migration-snapshot.yml/runs"));
      assert.ok(asked.length > 0 && asked.every((path) => path.includes("status=success")), asked.join("\n"));
    });
  }

  it("fails when no publisher run on main exists at all", () => {
    const r = run({
      onStale: "use",
      fixtures: { ...PUBLISHER, "publisher.json": { workflow_runs: [] } },
      routes: PUBLISHER_ROUTES,
    });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /No successful Migration snapshot run from main/);
  });
});
