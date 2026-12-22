// Pins `resolve-deploy-sha.mjs` (#3114): what an empty `sha` on Deploy
// production resolves to. Which commits qualify comes first, then the floor
// that keeps an empty input from resolving a rollback, and the CLI wiring that
// hands the pick to the workflow.
//
// Production's own wiring of the step (`deploy-production.yml`) is pinned in
// `deploy-production-fence.test.mjs`, with the rest of the validate job.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderSummary, resolveDeploySha, runCli } from "../resolve-deploy-sha.mjs";

const sha = (digit) => digit.repeat(40);
const FLOOR = sha("f");
const TIP = sha("c");
const MIDDLE = sha("b");
const OLDEST = sha("a");
const REPO = "owner/repo";

const commit = (s, subject) => ({ sha: s, subject });
const DEFAULT_COMMITS = [commit(TIP, "feat: newest"), commit(MIDDLE, "fix: middle"), commit(OLDEST, "docs: oldest")];

/**
 * A `git` double answering the resolver's own calls: the tag listing, the
 * tags containing the floor, each tag's commit, ancestry, and the
 * first-parent log above the floor. Every tag names the floor's commit unless
 * `tagCommits` says otherwise.
 */
function makeGit({
  tags = "v0.7.0\nv0.6.0\n",
  containing = "v0.7.0\n",
  tagCommits = {},
  floorOnMain = true,
  commits = DEFAULT_COMMITS,
} = {}) {
  const calls = [];
  const git = (args) => {
    calls.push(args);
    const [cmd] = args;
    if (cmd === "tag") return args.includes("--contains") ? containing : tags;
    if (cmd === "rev-parse") return `${tagCommits[args[1].replace("^{commit}", "")] ?? FLOOR}\n`;
    if (cmd === "merge-base") {
      if (!floorOnMain) throw new Error("exit 1");
      return "";
    }
    if (cmd === "log") {
      const max = Number(args.find((a) => a.startsWith("--max-count=")).split("=")[1]);
      return commits
        .slice(0, max)
        .map((c) => `${c.sha}\t${c.subject}`)
        .join("\n");
    }
    throw new Error(`unexpected git ${args.join(" ")}`);
  };
  return { git, calls };
}

/** A `validateDeploySha` double: green unless `red` names the commit. */
function makeValidate(red = {}) {
  const asked = [];
  const validate = async ({ sha: s }) => {
    asked.push(s);
    return red[s] ? { ok: false, reason: red[s] } : { ok: true, reason: null };
  };
  return { validate, asked };
}

const resolve = (opts) =>
  resolveDeploySha({ repo: REPO, token: "t", retryOptions: { attempts: 1, sleep: async () => {} }, ...opts });

describe("resolveDeploySha — the newest commit with green checks", () => {
  it("takes the tip when its checks are green", async () => {
    const { git } = makeGit();
    const { validate, asked } = makeValidate();
    const result = await resolve({ git, validate });
    assert.equal(result.ok, true);
    assert.equal(result.sha, TIP);
    assert.equal(result.subject, "feat: newest");
    assert.deepEqual(result.skipped, []);
    assert.deepEqual(asked, [TIP], "nothing older is read once one qualifies");
  });

  it("falls back past a tip whose CI is still running, saying why", async () => {
    const { git } = makeGit();
    const ciRunning = `CI is not green on ${TIP} — still running: api-tests (in_progress)`;
    const { validate, asked } = makeValidate({ [TIP]: ciRunning });
    const result = await resolve({ git, validate });
    assert.equal(result.ok, true);
    assert.equal(result.sha, MIDDLE);
    assert.deepEqual(asked, [TIP, MIDDLE]);
    assert.deepEqual(result.skipped, [{ sha: TIP, subject: "feat: newest", reason: ciRunning }]);
  });

  it("fails, naming every commit and why, when none is green", async () => {
    const { git } = makeGit();
    const { validate } = makeValidate({ [TIP]: "running", [MIDDLE]: "failed: api-tests", [OLDEST]: "cancelled" });
    const result = await resolve({ git, validate });
    assert.equal(result.ok, false);
    assert.match(result.reason, /None of the 3 commits above production's v0\.7\.0 has green required checks/);
    assert.match(result.reason, /paste its SHA/);
    assert.deepEqual(
      result.skipped.map((c) => [c.sha, c.reason]),
      [
        [TIP, "running"],
        [MIDDLE, "failed: api-tests"],
        [OLDEST, "cancelled"],
      ],
    );
  });
});

describe("resolveDeploySha — the floor: an empty sha never resolves a rollback", () => {
  it("walks only the commits above the latest release tag", async () => {
    const { git, calls } = makeGit();
    await resolve({ git, validate: makeValidate().validate });
    const log = calls.find((c) => c[0] === "log");
    assert.ok(log.includes("origin/main"));
    assert.ok(log.includes(`^${FLOOR}`), "the tag's commit and everything behind it are excluded");
    assert.ok(log.includes("--first-parent"));
    assert.deepEqual(calls[0], ["tag", "--list", "v*", "--sort=-version:refname"]);
  });

  // `release.yml` takes the top tag as it is, so a reader that stepped past a
  // stray one would disagree with the next release about what is live.
  it("refuses when the latest v* tag is not a vX.Y.Z release", async () => {
    const { git } = makeGit({ tags: "v1.9.0-rc1\nv0.7.0\n" });
    const result = await resolve({ git, validate: makeValidate().validate });
    assert.equal(result.ok, false);
    assert.match(result.reason, /the latest v\* tag, v1\.9\.0-rc1, is not a vX\.Y\.Z release/);
  });

  it("refuses when there is no release tag at all", async () => {
    const { git } = makeGit({ tags: "" });
    const result = await resolve({ git, validate: makeValidate().validate });
    assert.equal(result.ok, false);
    assert.match(result.reason, /the checkout holds no v\* tag/);
  });

  // Rolling back through Deploy production tags the older commit with a higher
  // version. Every commit above it, the rolled-back change included, would be
  // a candidate again, and only the operator knows whether a revert merged.
  it("refuses while production is rolled back behind an earlier release on main", async () => {
    const BAD = sha("e");
    const { git } = makeGit({ tags: "v0.7.1\nv0.7.0\n", containing: "v0.7.0\nv0.7.1\n", tagCommits: { "v0.7.0": BAD } });
    const result = await resolve({ git, validate: makeValidate().validate });
    assert.equal(result.ok, false);
    assert.match(result.reason, /Production's v0\.7\.1 \(ffffffffffff\) is behind v0\.7\.0 on origin\/main: production was rolled back/);
  });

  it("does not count a release tag off main as one production is behind", async () => {
    const OFF = sha("d");
    const { git: base } = makeGit({ containing: "v0.7.0\nv0.9.0\n", tagCommits: { "v0.9.0": OFF } });
    const git = (args) => {
      if (args[0] === "merge-base" && args[2] === OFF) throw new Error("exit 1");
      return base(args);
    };
    const result = await resolve({ git, validate: makeValidate().validate });
    assert.equal(result.ok, true);
  });

  it("refuses when the latest tag is not on main", async () => {
    const { git } = makeGit({ floorOnMain: false });
    const result = await resolve({ git, validate: makeValidate().validate });
    assert.equal(result.ok, false);
    assert.match(result.reason, /is not an ancestor of origin\/main/);
  });

  it("refuses when main has nothing newer than the tag", async () => {
    const { git } = makeGit({ commits: [] });
    const result = await resolve({ git, validate: makeValidate().validate });
    assert.equal(result.ok, false);
    assert.match(result.reason, /nothing newer than production's v0\.7\.0/);
  });

  it("reads at most `limit` commits and says when there were more", async () => {
    const { git } = makeGit();
    const { validate } = makeValidate({ [TIP]: "red", [MIDDLE]: "red" });
    const result = await resolve({ git, validate, limit: 2 });
    assert.equal(result.ok, false);
    assert.equal(result.truncated, true);
    assert.equal(result.skipped.length, 2);
    assert.match(result.reason, /the newest 2 commits above production's v0\.7\.0 \(older ones were not read\)/);
  });
});

describe("resolveDeploySha — green is validateDeploySha's verdict", () => {
  // The real validator, not a double, so the resolver can't grow its own
  // notion of green. Its git calls answer as for a merged commit whose
  // workflows can't be read (no narrowing), and the checks API serves one
  // required check per commit.
  it("skips a commit whose required check is still running, as a pasted SHA would be refused", async () => {
    const base = makeGit().git;
    // `cat-file` finds the commit; an empty `ls-tree` means no workflows read.
    const git = (args) => (["cat-file", "ls-tree"].includes(args[0]) ? "" : base(args));
    const checks = {
      [TIP]: [{ name: "api-tests", status: "in_progress", started_at: "2026-10-01T12:00:00Z" }],
      [MIDDLE]: [{ name: "api-tests", status: "completed", conclusion: "success", started_at: "2026-10-01T11:00:00Z" }],
    };
    const fetchImpl = async (url) => {
      const match = /\/commits\/([0-9a-f]{40})\/check-runs/.exec(url);
      assert.ok(match, `unexpected request ${url}`);
      return { ok: true, status: 200, text: async () => JSON.stringify({ check_runs: checks[match[1]] ?? [] }) };
    };
    const result = await resolve({ git, fetchImpl, required: ["api-tests"] });
    assert.equal(result.ok, true);
    assert.equal(result.sha, MIDDLE);
    assert.match(result.skipped[0].reason, /CI is not green on c+ — still running: api-tests \(in_progress\)/);
  });
});

describe("runCli — what the workflow step hands on", () => {
  const ENV = {
    GITHUB_REPOSITORY: REPO,
    GITHUB_TOKEN: "t",
    GITHUB_OUTPUT: "/out",
    GITHUB_STEP_SUMMARY: "/summary",
  };
  const quietOut = () => {
    const lines = [];
    return { lines, out: { log: (l) => lines.push(l), error: (l) => lines.push(l) } };
  };

  // `deploy-production.yml` reads `steps.resolve.outputs.sha`, and the approver
  // reads the summary: both have to come from this, not only from the library.
  it("writes the pick to GITHUB_OUTPUT as sha= and the summary to the step summary", async () => {
    const writes = [];
    const resolved = {
      ok: true,
      sha: MIDDLE,
      subject: "fix: middle",
      floor: { tag: "v0.7.0", sha: FLOOR },
      skipped: [],
    };
    const code = await runCli({
      env: ENV,
      resolve: async () => resolved,
      append: (path, text) => writes.push({ path, text }),
      out: quietOut().out,
    });
    assert.equal(code, 0);
    assert.deepEqual(
      writes.filter((w) => w.path === "/out"),
      [{ path: "/out", text: `sha=${MIDDLE}\n` }],
    );
    assert.match(writes.find((w) => w.path === "/summary").text, new RegExp(`Newest green \`main\` commit: \`${MIDDLE}\``));
  });

  it("writes no sha and fails when nothing resolved, but still leaves the summary", async () => {
    const writes = [];
    const { lines, out } = quietOut();
    const code = await runCli({
      env: ENV,
      resolve: async () => ({ ok: false, reason: "None of the 3 commits…", floor: {}, skipped: [] }),
      append: (path, text) => writes.push({ path, text }),
      out,
    });
    assert.equal(code, 1);
    assert.equal(writes.some((w) => w.path === "/out"), false);
    assert.match(writes.find((w) => w.path === "/summary").text, /production was NOT deployed/);
    assert.ok(lines.includes("::error::None of the 3 commits…"));
  });
});

describe("renderSummary — what the approver reads before approving", () => {
  it("names the commit, its subject and the floor, then the skipped commits", () => {
    const text = renderSummary({
      ok: true,
      sha: MIDDLE,
      subject: "fix: middle",
      floor: { tag: "v0.7.0", sha: FLOOR },
      skipped: [{ sha: TIP, subject: "feat: a | b", reason: "CI is not green" }],
      truncated: false,
      limit: 50,
    });
    assert.match(text, new RegExp(`Newest green \`main\` commit: \`${MIDDLE}\``));
    assert.match(text, /fix: middle/);
    assert.match(text, /`v0\.7\.0` \(`ffffffffffff`\)/);
    assert.match(text, /paste it into `sha`/);
    assert.match(text, /\| `cccccccccccc` \| feat: a \\\| b \| CI is not green \|/, "a pipe in a subject can't break the table");
  });

  it("says plainly that nothing shipped when nothing resolved", () => {
    const text = renderSummary({ ok: false, reason: "None of the 3 commits…", floor: {}, skipped: [] });
    assert.match(text, /No commit resolved: production was NOT deployed/);
    assert.match(text, /None of the 3 commits/);
  });
});
