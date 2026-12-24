import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Runs .claude/workflows/frapp-review.js with its harness globals mocked, so the finder bundles,
// arg validation and verify rule are checked without launching an agent.
const source = readFileSync(fileURLToPath(new URL("../../../.claude/workflows/frapp-review.js", import.meta.url)), "utf8");
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const script = new AsyncFunction("args", "agent", "parallel", "log", "phase", source.replace(/^export const meta = /m, "const meta = "));

const SHA = (c) => c.repeat(40);
const scope = (extra) => ({ mode: "full", base: SHA("a"), head: SHA("c"), branchBase: SHA("a"), root: "/repo", dirty: false, ...extra });

async function run(args, reply = () => ({ candidates: [] })) {
  const labels = [];
  const agent = async (prompt, opts) => {
    labels.push(opts.label);
    return reply(prompt, opts);
  };
  const parallel = (thunks) => Promise.all(thunks.map((t) => t().catch(() => null)));
  return { labels, out: await script(args, agent, parallel, () => {}, () => {}) };
}

test("a first review runs two correctness finders and the criteria finder, one correctness finder when small", async () => {
  const quiet = { sensitive: false };
  assert.deepEqual((await run(scope({ ...quiet, changedLines: 400 }))).labels, ["find:correctness-changes", "find:correctness-dependents", "find:criteria"]);
  assert.deepEqual((await run(scope({ ...quiet, changedLines: 20 }))).labels, ["find:correctness", "find:criteria"]);
  assert.equal((await run(scope({ ...quiet, changedLines: 0 }))).labels.length, 2, "zero lines (generated files only) is small");
  assert.equal((await run(scope({ ...quiet, changedLines: undefined }))).labels.length, 3, "an unknown size is not");
});

test("a delta round runs the one correctness finder and the criteria finder", async () => {
  const { labels } = await run(scope({ mode: "delta", base: SHA("b"), changedLines: 900, sensitive: false }));
  assert.deepEqual(labels, ["find:correctness", "find:criteria"]);
});

test("the invariants finder runs unless the scope says sensitive: false, and the UI finder only on ui: true", async () => {
  assert.deepEqual((await run(scope({ changedLines: 20, sensitive: true }))).labels, ["find:correctness", "find:criteria", "find:invariants"]);
  assert.deepEqual((await run({ mode: "full", base: SHA("a"), head: SHA("c") })).labels.slice(-1), ["find:invariants"], "unknown is not no");
  assert.deepEqual((await run(scope({ changedLines: 20, sensitive: false, ui: true }))).labels, ["find:correctness", "find:criteria", "find:ui"]);
});

test("every finder is told to skip style; the criteria finder gets the brief and how it ran", async () => {
  const prompts = {};
  await run(scope({ changedLines: 20, sensitive: false, ui: true, acceptance: "- Done when X", howItRan: "walked on web" }), (prompt, opts) => {
    prompts[opts.label] = prompt;
    return { candidates: [] };
  });
  for (const [label, prompt] of Object.entries(prompts)) {
    assert.match(prompt, /Skip style, naming, wording and taste/, label);
    assert.match(prompt, /One wording finding counts/, label);
  }
  assert.match(prompts["find:criteria"], /Done when X/);
  assert.match(prompts["find:criteria"], /walked on web/);
  assert.doesNotMatch(prompts["find:correctness"], /Done when X/);
  const bare = {};
  await run(scope({ changedLines: 20, sensitive: false, ui: true }), (prompt, opts) => {
    bare[opts.label] = prompt;
    return { candidates: [] };
  });
  assert.match(bare["find:criteria"], /No "How it ran" text was passed\. This diff touches a screen\./);
});

test("kept findings come back group first: criteria, correctness, one home", async () => {
  const cand = (file, angle) => ({ file, line: 1, angle, summary: file, failure_scenario: "x" });
  const { out } = await run(scope({ changedLines: 20, sensitive: false, ui: true }), (prompt, opts) => {
    if (opts.label === "find:correctness") return { candidates: [cand("home.ts", "One home"), cand("bug.ts", "Hunk scan")] };
    if (opts.label === "find:criteria") return { candidates: [cand("crit.ts", "Acceptance criteria")] };
    if (opts.label === "find:ui") return { candidates: [cand("screen.tsx", "UI and UX")] };
    if (opts.label.startsWith("find:")) return { candidates: [] };
    return { verdicts: [{ finding: 1, verdict: "CONFIRMED", evidence: "e", confidence: "high" }] };
  });
  assert.deepEqual(out.kept.map((k) => [k.file, k.group]), [["crit.ts", "criteria"], ["screen.tsx", "criteria"], ["bug.ts", "correctness"], ["home.ts", "one-home"]]);
  assert.deepEqual(out.groups, { criteria: 2, correctness: 1, "one-home": 1 });
});

test("within a group CONFIRMED sorts above PLAUSIBLE, and a mis-tagged angle still finds its group", async () => {
  const cand = (file, angle) => ({ file, line: 1, angle, summary: file, failure_scenario: "x" });
  const { out } = await run(scope({ changedLines: 20, sensitive: false }), (prompt, opts) => {
    if (opts.label === "find:correctness") return { candidates: [cand("maybe.ts", "Hunk scan"), cand("sure.ts", "Removed behavior"), cand("twin.ts", "one home."), cand("odd.ts", "Something else")] };
    if (opts.label === "find:criteria") return { candidates: [cand("crit.ts", "acceptance criteria")] };
    if (opts.label.startsWith("find:")) return { candidates: [] };
    const verdict = /maybe\.ts/.test(prompt) ? "PLAUSIBLE" : "CONFIRMED";
    return { verdicts: [{ finding: 1, verdict, evidence: "e", confidence: "high" }] };
  });
  assert.deepEqual(out.kept.map((k) => [k.file, k.group]), [
    ["crit.ts", "criteria"],
    ["sure.ts", "correctness"],
    ["odd.ts", "correctness"],
    ["maybe.ts", "correctness"],
    ["twin.ts", "one-home"],
  ]);
});

test("a criteria finding's verifier is told unshown is unmet; a correctness one is not; the schema pins angles", async () => {
  const prompts = {};
  const schemas = {};
  await run(scope({ changedLines: 20, sensitive: false }), (prompt, opts) => {
    prompts[opts.label] = prompt;
    schemas[opts.label] = opts.schema;
    if (opts.label === "find:criteria") return { candidates: [{ file: "c.ts", line: 1, angle: "How it ran", summary: "s", failure_scenario: "x" }] };
    if (opts.label === "find:correctness") return { candidates: [{ file: "b.ts", line: 1, angle: "Hunk scan", summary: "s", failure_scenario: "x" }] };
    return { verdicts: [{ finding: 1, verdict: "CONFIRMED", evidence: "e", confidence: "high" }] };
  });
  assert.match(prompts["verify:c.ts:1"], /refute it only when the diff both meets it and shows it/);
  assert.doesNotMatch(prompts["verify:b.ts:1"], /meets it and shows it/);
  assert.match(prompts["verify:b.ts:1"], /"Don't explain" line .* not by whether anything fails/, "copy that explains breaks nothing, so the verifier must know it counts");
  assert.deepEqual(schemas["find:criteria"].properties.candidates.items.properties.angle.enum, ["Acceptance criteria", "How it ran", "Test adequacy", "Verification honesty"]);
});

test("a dirty review tells the worktree finder where the uncommitted changes are", async () => {
  const prompts = {};
  await run(scope({ changedLines: 20, sensitive: false, dirty: true }), (prompt, opts) => {
    prompts[opts.label] = prompt;
    return { candidates: [] };
  });
  assert.match(prompts["find:criteria"], /git -C \/repo diff HEAD/);
});

test("args: an explicit target needs no branchBase, a delta does, and only full or delta run", async () => {
  await run({ mode: "full", base: SHA("a"), head: SHA("c") });
  await assert.rejects(run(scope({ mode: "delta", branchBase: undefined })), /needs branchBase/);
  await assert.rejects(run(scope({ mode: "none" })), /only full and delta/);
  await assert.rejects(run(scope({ base: "HEAD" })), /needs base as a SHA/);
});

test("same-line candidates share one verifier; a second lens runs only on REFUTED, and both must refute", async () => {
  const cand = (file, line, summary) => ({ file, line, angle: "Hunk scan", summary, failure_scenario: "x" });
  const { labels, out } = await run(scope({ changedLines: 400 }), (prompt, opts) => {
    if (opts.label === "find:correctness-changes") return { candidates: [cand("/repo/a.ts", 1, "first"), cand("b.ts", 2, "gone")] };
    if (opts.label === "find:correctness-dependents") return { candidates: [cand("a.ts", 1, "second")] };
    if (opts.label === "find:invariants") return null;
    if (opts.label.startsWith("find:")) return { candidates: [] };
    const n = (prompt.match(/^\d+\. /gm) || []).length;
    const refute = opts.label.startsWith("verify:") ? /second|gone/ : /gone/;
    const lines = prompt.split("\n").filter((l) => /^\d+\. /.test(l));
    return { verdicts: Array.from({ length: n }, (_, i) => ({ finding: i + 1, verdict: refute.test(lines[i]) ? "REFUTED" : "CONFIRMED", evidence: "e", confidence: "high" })) };
  });
  assert.equal(labels.filter((l) => l === "verify:a.ts:1").length, 1, "one verifier for both findings at a.ts:1");
  assert.deepEqual(out.kept.map((k) => [k.summary, k.escalated]).sort(), [["first", false], ["second", true]]);
  assert.deepEqual(out.refuted.map((r) => r.summary), ["gone"]);
  assert.deepEqual(out.finderFailures.map((f) => f.source), ["find:invariants"]);
});
