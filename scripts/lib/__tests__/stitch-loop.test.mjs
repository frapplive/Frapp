import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { checkOptions, descriptionText, idOf, isRunning, nameIn, parseArgs, skillContent, startBody, suggestionRows, taskIdOfBranch } from "../../stitch-loop.mjs";

const WS = "workspaces/w1";

describe("parseArgs", () => {
  it("splits positionals from valued and bare options", () => {
    assert.deepEqual(parseArgs(["start", "abc", "--title", "Fix it", "--dry-run", "--brief", "b.md"]), {
      positional: ["start", "abc"],
      options: { title: "Fix it", "dry-run": true, brief: "b.md" },
    });
    assert.deepEqual(parseArgs(["dismiss", "i1", "--reason=dup"]).options, { reason: "dup" });
  });
});

describe("checkOptions", () => {
  it("refuses a mistyped or valued --dry-run, so a write never goes out by accident", () => {
    assert.throws(() => checkOptions("dismiss", parseArgs(["--reason", "r", "--dryrun"]).options), /takes no --dryrun/);
    assert.throws(() => checkOptions("message", parseArgs(["--file", "f", "--dry-run=true"]).options), /--dry-run takes no value/);
    assert.throws(() => checkOptions("sync-skill", parseArgs(["--dry"]).options), /takes no --dry/);
    assert.throws(() => checkOptions("launch", {}), /Unknown command/);
    assert.doesNotThrow(() => checkOptions("start", parseArgs(["--title", "t", "--brief", "b", "--approved", "https://x", "--dry-run"]).options));
  });
});

describe("resource names", () => {
  it("takes the id off a full name and builds one from an id", () => {
    assert.equal(idOf(`${WS}/insights/i1`), "i1");
    assert.equal(nameIn(WS, "assessments", "s1"), `${WS}/assessments/s1`);
    assert.equal(nameIn(WS, "assessments", `${WS}/assessments/s1`), `${WS}/assessments/s1`);
  });
});

describe("suggestionRows", () => {
  const loops = [{ name: `${WS}/goals/g1`, title: "Code health" }];
  const insights = [
    { name: `${WS}/insights/a`, state: "ACTIVE", title: "P2 thing", priority: { value: "P2" }, goals: [`${WS}/goals/g1`], updateTime: "2026-12-19" },
    { name: `${WS}/insights/b`, state: "ACTIVE", title: "P1 thing", priority: { value: "P1" }, goals: [`${WS}/goals/g1`], updateTime: "2026-12-18" },
    { name: `${WS}/insights/c`, state: "DISMISSED", title: "gone", priority: { value: "P1" }, goals: [], updateTime: "2026-12-19" },
  ];
  const solutions = [
    { name: `${WS}/assessments/s2`, title: "second", insights: [`${WS}/insights/b`], solutionSetInfo: { recommendedRank: 2 } },
    { name: `${WS}/assessments/s1`, title: "first", insights: [`${WS}/insights/b`], solutionSetInfo: { recommendedRank: 1 }, taskCreated: true },
  ];

  it("lists open suggestions P1 first, with their loop and solutions by rank", () => {
    const rows = suggestionRows({ insights, solutions, loops });
    assert.deepEqual(rows.map((r) => r.id), ["b", "a"]);
    assert.equal(rows[0].loop, "Code health");
    assert.deepEqual(rows[0].solutions.map((s) => [s.id, s.started]), [["s1", true], ["s2", false]]);
    assert.deepEqual(rows[1].solutions, []);
  });

  it("keeps dismissed ones with --all and filters by loop id", () => {
    assert.equal(suggestionRows({ insights, solutions, loops }, { all: true }).length, 3);
    assert.deepEqual(suggestionRows({ insights, solutions, loops }, { loop: "g1" }).map((r) => r.id), ["b", "a"]);
    assert.equal(suggestionRows({ insights, solutions, loops }, { loop: "other" }).length, 0);
  });
});

describe("startBody", () => {
  it("builds what Start sends, with the brief as the description and the solution's suggestions and loops as bare ids", () => {
    const want = { title: "Do it", description: "the brief", assessment: "s1", insights: ["i1"], goals: ["g1"] };
    assert.deepEqual(
      startBody("s1", { title: "Do it", brief: "  the brief \n", approved: "https://claude.ai/x", insights: [`${WS}/insights/i1`], goals: [`${WS}/goals/g1`, `${WS}/goals/g1`] }),
      want,
    );
    // Stitch refuses resource names in a task's body, so a full solution name is cut down too.
    assert.deepEqual(startBody(`${WS}/assessments/s1`, { title: "Do it", brief: "the brief", approved: "https://claude.ai/x", insights: ["i1"], goals: ["g1"] }), want);
  });

  it("refuses without Paul's go, a title or a brief", () => {
    assert.throws(() => startBody("s1", { title: "t", brief: "b" }), /Paul's go/);
    assert.throws(() => startBody("s1", { title: "t", brief: "b", approved: true }), /Paul's go/);
    assert.throws(() => startBody("s1", { title: "t", brief: "b", approved: "yes" }), /link/);
    assert.throws(() => startBody("s1", { brief: "b", approved: "https://x" }), /--title/);
    assert.throws(() => startBody("s1", { title: "t", brief: " ", approved: "https://x" }), /--brief/);
    assert.throws(() => startBody("workspaces/w1/assessments/", { title: "t", brief: "b", approved: "https://x" }), /solution id/);
  });
});

describe("descriptionText", () => {
  it("joins segmented descriptions and passes plain text through", () => {
    assert.equal(descriptionText({ segments: [{ text: "One", referenceIds: ["1"] }, { text: "." }] }), "One.");
    assert.equal(descriptionText("plain"), "plain");
    assert.equal(descriptionText(undefined), "");
  });
});

describe("taskIdOfBranch", () => {
  it("reads the task id off a Stitch branch", () => {
    assert.equal(
      taskIdOfBranch("stitch/rem-typography-and-height-tokens-jm1-b34cbd51-0149-4e2c-8555-84a32ea6aa75"),
      "b34cbd51-0149-4e2c-8555-84a32ea6aa75",
    );
    assert.equal(taskIdOfBranch("claude/whatever"), null);
  });
});

describe("skillContent", () => {
  it("drops the repository's note lines and trims, as Stitch holds the skill", () => {
    assert.equal(skillContent("<!-- Kept in sync by scripts/stitch-loop.mjs. -->\n\n# Rules\n\nDo <!-- not --> this.\n"), "# Rules\n\nDo <!-- not --> this.");
  });
});

describe("isRunning", () => {
  it("treats completed, failed, cancelled and archived tasks as finished", () => {
    assert.equal(isRunning({ state: "ACTIVE" }), true);
    assert.equal(isRunning({ state: "QUEUED" }), true);
    for (const state of ["COMPLETED", "FAILED", "CANCELED"]) assert.equal(isRunning({ state }), false);
    assert.equal(isRunning({ state: "ACTIVE", archived: true }), false);
  });
});
