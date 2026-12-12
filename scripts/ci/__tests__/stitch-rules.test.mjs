import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { FAST_GLOBS, HOLD_GLOBS } from "../../../apps/console/src/stitch-lanes.ts";
import {
  CHECK_NAME,
  RECORD_PAGES,
  changedNames,
  commandData,
  distinctive,
  evaluate,
  isStitchPull,
  laneFailures,
  main,
  overlapFailures,
  pagesMentioning,
  readPages,
  saysNoSpecImpact,
  settledByMerge,
  specFailures,
  stackedOn,
  statedLane,
  verdictText,
} from "../stitch-rules.mjs";
import { WORKFLOW_DIR } from "./helpers/workflow-yaml.mjs";

// scripts/ci/stitch-rules.mjs (#7774). Fixtures are cut from the Stitch pull
// requests of 2026-12-11 (#7744 to #7771) as they were when opened; the PR that
// added this check carries the full replay table.

const REPO_ROOT = join(WORKFLOW_DIR, "..", "..");
const file = (filename, patch = "") => ({ filename, patch });

describe("statedLane", () => {
  it("reads the body's first line, with markdown emphasis or a leading comment around it", () => {
    assert.deepEqual(statedLane("Lane: Hold\n\n## Summary"), { lane: "hold", from: "body" });
    assert.deepEqual(statedLane("**Lane:** `Core`\n"), { lane: "core", from: "body" });
    assert.deepEqual(statedLane("<!-- template -->\n\n  lane: fast"), { lane: "fast", from: "body" });
  });

  it("reads the second line when the first is Stacked on, so a stacked pull request can state both", () => {
    assert.deepEqual(statedLane("Stacked on #7752\nLane: Core\n## Summary"), { lane: "core", from: "body" });
    assert.equal(statedLane("## Summary\n\nLane: Core"), null);
    assert.equal(statedLane("## Summary\nLane: Core"), null);
  });

  it("reads a Lane: line in any commit's message, for when Stitch cannot edit a body", () => {
    assert.deepEqual(statedLane("## Summary", ["Fix the cache\n\nLane: Core", "Merge origin/main into stitch/x"]), { lane: "core", from: "commit" });
    assert.equal(statedLane("## Summary", ["Fix the cache"]), null);
  });

  it("takes the strictest lane stated anywhere, so a Lane: Hold commit raises a body that says Core", () => {
    assert.deepEqual(statedLane("Lane: Core", ["Raise the lane\n\nLane: Hold"]), { lane: "hold", from: "commit" });
    assert.deepEqual(statedLane("Lane: Hold", ["Lane: Fast"]), { lane: "hold", from: "body" });
  });
});

describe("laneFailures (rule 1)", () => {
  const migration = [
    file("docs/ops/database/migrations/20261211213948_hot_path_list_composite_indexes.md"),
    file("scripts/pglite/landmarks.mjs"),
    file("supabase/migrations/20261211213948_hot_path_list_composite_indexes.sql"),
  ];

  it("asks for the lane the paths take when the body states none (#7757 as opened)", () => {
    const [failure, ...rest] = laneFailures({ files: migration, body: "## Summary\n\nAdd composite indexes.", commitMessages: [] });
    assert.equal(rest.length, 0);
    assert.match(failure, /states no lane: its paths make it `Lane: Hold`/);
    assert.match(failure, /supabase\/migrations\/20261211213948_hot_path_list_composite_indexes\.sql/);
  });

  it("fails a lane lower than the paths' floor, naming the deciding paths (#7753's throttler guard)", () => {
    const files = [file("apps/api/src/application/services/school.service.ts"), file("apps/api/src/interface/guards/custom-throttler.guard.ts")];
    const [failure] = laneFailures({ files, body: "Lane: Core\n\n## Summary", commitMessages: [] });
    assert.match(failure, /says `Lane: Core`, but `apps\/api\/src\/interface\/guards\/custom-throttler\.guard\.ts` is Hold lane \(access\)/);
    assert.match(failure, /Put `Lane: Hold` on the body's first line/);
  });

  it("passes the floor or anything stricter", () => {
    const files = [file("packages/chat-core/src/cache.ts")];
    assert.deepEqual(laneFailures({ files, body: "Lane: Core", commitMessages: [] }), []);
    assert.deepEqual(laneFailures({ files, body: "Lane: Hold", commitMessages: [] }), []);
    assert.equal(laneFailures({ files, body: "Lane: Fast", commitMessages: [] }).length, 1);
  });

  it("counts a renamed file at its old path, so moving a held file out of its folder is still held", () => {
    const files = [{ filename: "apps/api/src/application/limits.ts", previous_filename: "apps/api/src/interface/guards/limits.ts", patch: "" }];
    assert.match(laneFailures({ files, body: "Lane: Core", commitMessages: [] })[0], /Hold/);
  });

  it("takes a workflow change that only moves action pins as Fast", () => {
    const patch = "@@ -10,1 +10,1 @@\n-      - uses: actions/checkout@v6\n+      - uses: actions/checkout@v7";
    assert.deepEqual(laneFailures({ files: [file(".github/workflows/links.yml", patch)], body: "Lane: Fast", commitMessages: [] }), []);
  });
});

describe("overlapFailures (rule 2)", () => {
  const at = (minute) => `2026-12-11T21:${String(minute).padStart(2, "0")}:00Z`;
  const p7752 = { number: 7752, createdAt: at(36), headRef: "stitch/remove-bare-slash-shortcut", files: ["apps/console/web/shell/shell.tsx", "apps/console/web/app.spec.tsx", "apps/console/src/http/pages.ts"] };
  const files7756 = [file("apps/console/web/kit/dialog.tsx"), file("apps/console/web/shell/shell.tsx"), file("apps/console/web/app.spec.tsx")];

  it("fails the later pull request on a file the earlier one changes, naming both and the fix (#7756 against #7752)", () => {
    const pull = { number: 7756, createdAt: at(43), baseRef: "main", body: "Lane: Core" };
    const [failure, ...rest] = overlapFailures({ pull, files: files7756, others: [p7752] });
    assert.equal(rest.length, 0);
    assert.match(failure, /`apps\/console\/web\/shell\/shell\.tsx` and `apps\/console\/web\/app\.spec\.tsx` are also changed by #7752, opened first/);
    assert.match(failure, /Wait for #7752 to merge, then run `npm run merge:main` and push/);
  });

  it("leaves the earlier pull request green: the one opened first wins", () => {
    const pull = { number: 7752, createdAt: p7752.createdAt, baseRef: "main", body: "Lane: Core" };
    const later = { number: 7756, createdAt: at(43), headRef: "stitch/x", files: files7756.map((one) => one.filename) };
    assert.deepEqual(overlapFailures({ pull, files: p7752.files.map((path) => file(path)), others: [later] }), []);
  });

  it("passes a pull request stacked on the earlier one, and only when both the base and the body say so", () => {
    const stacked = { number: 7756, createdAt: at(43), baseRef: p7752.headRef, body: "Stacked on #7752\nLane: Core" };
    assert.deepEqual(overlapFailures({ pull: stacked, files: files7756, others: [p7752] }), []);
    assert.equal(overlapFailures({ pull: { ...stacked, baseRef: "main" }, files: files7756, others: [p7752] }).length, 1);
    assert.equal(overlapFailures({ pull: { ...stacked, body: "Lane: Core" }, files: files7756, others: [p7752] }).length, 1);
  });

  it("passes a stacked body that states its lane on the next line, in both rules at once", () => {
    const pull = { number: 7756, createdAt: at(43), baseRef: p7752.headRef, body: "Stacked on #7752\nLane: Core\n\n## Summary" };
    const verdict = evaluate({ pull, files: files7756, others: [p7752], pages: [] });
    assert.deepEqual(verdict, { lane: [], overlap: [], spec: [] });
  });

  it("exempts every link of the stack below, not only the nearest (A <- B <- C)", () => {
    const a = { number: 1, createdAt: at(1), headRef: "stitch/a", baseRef: "main", files: ["packages/x.ts"] };
    const b = { number: 2, createdAt: at(2), headRef: "stitch/b", baseRef: "stitch/a", files: ["packages/y.ts"] };
    const c = { number: 3, createdAt: at(3), baseRef: "stitch/b", body: "Stacked on #2" };
    assert.deepEqual(overlapFailures({ pull: c, files: [file("packages/x.ts")], others: [a, b] }), []);
    // Naming a link that is not the nearest exempts nothing.
    assert.equal(overlapFailures({ pull: { ...c, body: "Stacked on #1" }, files: [file("packages/x.ts")], others: [a, b] }).length, 1);
  });

  it("counts a pull request opened in the same second by its number, so one of the two still goes red", () => {
    const same = "2026-12-11T21:40:00Z";
    const first = { number: 10, createdAt: same, headRef: "stitch/a", baseRef: "main", files: ["packages/x.ts"] };
    const pull = { number: 11, createdAt: same, baseRef: "main", body: "" };
    assert.equal(overlapFailures({ pull, files: [file("packages/x.ts")], others: [first] }).length, 1);
    const later = { number: 11, createdAt: same, headRef: "stitch/b", baseRef: "main", files: ["packages/x.ts"] };
    assert.deepEqual(overlapFailures({ pull: { ...pull, number: 10 }, files: [file("packages/x.ts")], others: [later] }), []);
  });

  it("does not count files npm run merge:main settles by itself", () => {
    for (const path of ["apps/api/openapi.json", "packages/api-sdk/src/types.ts", "packages/hooks/src/index.ts", "packages/validation/release-notes/7752.md"]) {
      assert.equal(settledByMerge(path), true, path);
    }
    // merge:main stops on a lockfile conflict, so two pull requests changing it do overlap.
    assert.equal(settledByMerge("package-lock.json"), false);
    assert.equal(settledByMerge("apps/api/src/application/services/bootstrap.service.ts"), false);
    const pull = { number: 7763, createdAt: at(56), baseRef: "main", body: "" };
    const other = { number: 7754, createdAt: at(39), headRef: "stitch/y", files: ["apps/api/openapi.json", "packages/api-sdk/src/types.ts"] };
    assert.deepEqual(overlapFailures({ pull, files: [file("apps/api/openapi.json"), file("packages/api-sdk/src/types.ts")], others: [other] }), []);
  });

  it("reads Stacked on only from the body's first line", () => {
    assert.equal(stackedOn("Stacked on #7752\n\nLane: Core"), 7752);
    assert.equal(stackedOn("**Stacked on #12**"), 12);
    assert.equal(stackedOn("Lane: Core\nStacked on #7752"), null);
  });
});

describe("specFailures (rule 3)", () => {
  // #7761 as opened: request-reads.ts changed, its body said None, and docs/security/authorization-model.md describes it.
  const files7761 = [
    file("apps/api/src/infrastructure/supabase/request-reads.ts", "@@ -40,6 +40,9 @@ export function requestReads(client: Client) {\n+  const cached = channels.get(id);\n"),
    file("apps/api/src/application/services/activity-card.service.ts", "@@ -1,3 +1,3 @@\n-import { a } from './a';\n+import { b } from './b';\n"),
  ];
  const body = "## Docs / Spec impact\n\n- **Docs impact**: None.\n- **Spec impact**: None.";
  const pages = [
    { path: "docs/security/authorization-model.md", text: "Reads go through `request-reads` so RLS applies." },
    { path: "spec/behavior/chat/README.md", text: "A message is held until the server confirms it." },
  ];

  it("fails a page that mentions a changed name, naming the page, the name and both fixes", () => {
    const [failure, ...rest] = specFailures({ files: files7761, body, commitMessages: [], pages });
    assert.equal(rest.length, 0);
    assert.match(failure, /`docs\/security\/authorization-model\.md` mentions `request-reads`/);
    assert.match(failure, /Update that page, or name it on the Spec impact line/);
  });

  it("passes when the body or a Spec checked: trailer names the page, or the pull request changes it", () => {
    assert.deepEqual(specFailures({ files: files7761, body: `${body}\nRead docs/security/authorization-model.md; it still holds.`, commitMessages: [], pages }), []);
    assert.deepEqual(specFailures({ files: files7761, body, commitMessages: ["Fix\n\nSpec checked: docs/security/authorization-model.md", "Merge origin/main"], pages }), []);
    assert.deepEqual(specFailures({ files: [...files7761, file("docs/security/authorization-model.md")], body, commitMessages: [], pages }), []);
  });

  it("reads nothing when the body does not say None, or the code changed is only tests or outside the API and packages", () => {
    assert.deepEqual(specFailures({ files: files7761, body: "- **Spec impact**: Updated", commitMessages: [], pages }), []);
    const tests = [file("apps/api/src/infrastructure/supabase/request-reads.spec.ts", "+it('reads', () => {})")];
    assert.deepEqual(specFailures({ files: tests, body, commitMessages: [], pages }), []);
    const console = [file("apps/console/src/request-reads.ts", "+export function requestReads() {}")];
    assert.deepEqual(specFailures({ files: console, body, commitMessages: [], pages }), []);
  });

  it("names every page in one run, however many there are, so one round of fixes clears the rule", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ path: `docs/page-${i}.md`, text: "uses request-reads" }));
    const failures = specFailures({ files: files7761, body, pages: many });
    assert.equal(failures.length, 12);
    for (const page of many) assert.ok(failures.some((line) => line.includes(`\`${page.path}\``)), page.path);
  });

  it("knows a None on either the Spec or the Docs impact line", () => {
    assert.equal(saysNoSpecImpact("- **Spec impact**: None."), true);
    assert.equal(saysNoSpecImpact("Docs impact: none — internal"), true);
    assert.equal(saysNoSpecImpact("- **Spec impact**: Updated"), false);
  });

  it("takes changed functions from changed lines and hunk headers, but not a class a hunk only sits inside (#7744)", () => {
    const patch = [
      "@@ -120,7 +120,9 @@ export class ChatCache {",
      "+function applyServerRowToById(byId, row) {",
      "@@ -200,4 +202,4 @@ export function mergeHeldPage(cache, page) {",
      "-  return holdsServerRow(cache, row);",
      "+export const holdsServerRow = (cache, row) => true;",
    ].join("\n");
    const names = [...changedNames([file("packages/chat-core/src/cache.ts", patch)]).keys()];
    assert.deepEqual(names.sort(), ["applyServerRowToById", "holdsServerRow", "mergeHeldPage"]);
  });

  it("keeps only names that point at the code: camelCase, or a stem joined by a hyphen or a dot", () => {
    for (const name of ["mergeHeldPage", "ChatAttachmentService", "request-reads", "chat-attachment.service", "first-screen-batch"]) assert.equal(distinctive(name), true, name);
    for (const name of ["exists", "channels", "bootstrap", "cache", "index", "types", "a-b"]) assert.equal(distinctive(name), false, name);
  });

  it("matches a name only as a whole word, as git grep -w does", () => {
    const found = pagesMentioning(["request-reads"], [
      { path: "a.md", text: "see request-reads.ts" },
      { path: "b.md", text: "see request-reads2" },
    ]);
    assert.deepEqual([...found.keys()], ["a.md"]);
  });
});

describe("readPages", () => {
  it("reads the markdown under spec/ and docs/, less the records rule 3 never reads", () => {
    const root = mkdtempSync(join(tmpdir(), "stitch-rules-"));
    try {
      const write = (path, text = "x") => {
        mkdirSync(join(root, path, ".."), { recursive: true });
        writeFileSync(join(root, path), text);
      };
      write("spec/behavior/chat.md", "chat");
      write("docs/security/authorization-model.md");
      write("spec/architecture/adr/adr-05.md");
      write("docs/ops/database/migrations/2026.md");
      write("docs/ops/db-rollback-playbook.md");
      write("docs/performance/reports.md");
      write("spec/ui/board.html");
      const pages = readPages(root);
      assert.deepEqual(pages.map((page) => page.path).sort(), ["docs/security/authorization-model.md", "spec/behavior/chat.md"]);
      assert.equal(pages.find((page) => page.path === "spec/behavior/chat.md").text, "chat");
      assert.ok(RECORD_PAGES.length >= 4);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("reads this repository's pages: many of them, and no ADR", () => {
    const pages = readPages();
    assert.ok(pages.length > 100, `${pages.length} pages`);
    assert.ok(!pages.some((page) => page.path.startsWith("spec/architecture/adr/")));
  });
});

describe("commandData", () => {
  it("escapes what would end a workflow command's line, so a path holding a newline can't start a command of its own", () => {
    assert.equal(commandData("a\n::error::x\r%"), "a%0A::error::x%0D%25");
  });
});

describe("verdictText", () => {
  it("lists every failure at once under its rule, and a pass under each rule that passed", () => {
    const { failed, title, text } = verdictText({ lane: ["Lane line."], overlap: [], spec: ["One.", "Two."] }, { number: 7 });
    assert.equal(failed, true);
    assert.equal(title, "3 rules to fix");
    assert.match(text, /### Lane\n\n- Lane line\./);
    assert.match(text, /### Overlap\n\n- Passes\./);
    assert.match(text, /### Spec\n\n- One\.\n- Two\./);
    assert.equal(verdictText({ lane: [], overlap: [], spec: [] }, { number: 7 }).failed, false);
  });
});

describe("isStitchPull", () => {
  it("knows Stitch by its branch prefix or its login", () => {
    assert.equal(isStitchPull({ headRef: "stitch/batch-chat-cache-merges", author: "someone" }), true);
    assert.equal(isStitchPull({ headRef: "x", author: "google-labs-stitch[bot]" }), true);
    assert.equal(isStitchPull({ headRef: "claude/clever-davinci", author: "pdcarlson" }), false);
  });
});

describe("main", () => {
  const PR = {
    number: 7757,
    state: "open",
    created_at: "2026-12-11T21:46:00Z",
    body: "## Summary",
    head: { ref: "stitch/add-hot-path-composite-indexes", sha: "a".repeat(40) },
    base: { ref: "main" },
    user: { login: "google-labs-stitch[bot]" },
  };
  const answers = (overrides = {}) =>
    new Map(
      Object.entries({
        "/repos/o/r/pulls/7757": PR,
        "/repos/o/r/pulls/7757/files?per_page=100&page=1": [{ filename: "supabase/migrations/1_x.sql", patch: "" }],
        "/repos/o/r/pulls/7757/commits?per_page=100&page=1": [{ commit: { message: "Add indexes" } }],
        "/repos/o/r/pulls?state=open&per_page=100&page=1": [{ ...PR, head: { ...PR.head, repo: { full_name: "o/r" } } }],
        ...overrides,
      }),
    );
  const fetchFrom = (map, posted) => async (url, init) => {
    const path = url.replace("https://api.github.com", "");
    if (init?.method === "POST") {
      posted.push({ path, body: JSON.parse(init.body) });
      return new Response("{}", { status: 201 });
    }
    return map.has(path) ? new Response(JSON.stringify(map.get(path)), { status: 200 }) : new Response("{}", { status: 404 });
  };

  it("posts a failed Stitch rules check run on the head, with each failure in its output", async () => {
    const posted = [];
    const code = await main({ env: { GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/r", PULL_NUMBER: "7757" }, fetchImpl: fetchFrom(answers(), posted), log: () => {}, pages: [] });
    assert.equal(code, 0);
    assert.equal(posted.length, 1);
    assert.equal(posted[0].path, "/repos/o/r/check-runs");
    assert.equal(posted[0].body.name, CHECK_NAME);
    assert.equal(posted[0].body.head_sha, PR.head.sha);
    assert.equal(posted[0].body.conclusion, "failure");
    assert.match(posted[0].body.output.summary, /put `Lane: Hold` on the body's first line/);
  });

  it("posts a pass once the body states the lane", async () => {
    const posted = [];
    const map = answers({ "/repos/o/r/pulls/7757": { ...PR, body: "Lane: Hold\n\n## Summary" } });
    await main({ env: { GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/r", PULL_NUMBER: "7757" }, fetchImpl: fetchFrom(map, posted), log: () => {}, pages: [] });
    assert.equal(posted[0].body.conclusion, "success");
  });

  it("finds the pull request by its head branch when the workflow_run payload names none", async () => {
    const posted = [];
    const map = answers({ "/repos/o/r/pulls?state=open&head=o%3Astitch%2Fadd-hot-path-composite-indexes": [{ number: 7757 }] });
    const code = await main({ env: { GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/r", PULL_NUMBER: "", HEAD_BRANCH: PR.head.ref }, fetchImpl: fetchFrom(map, posted), log: () => {}, pages: [] });
    assert.equal(code, 0);
    assert.equal(posted.length, 1);
    assert.equal(posted[0].body.head_sha, PR.head.sha);
  });

  it("reads a Lane: line from an earlier commit after a later merge commit", async () => {
    const posted = [];
    const map = answers({
      "/repos/o/r/pulls/7757/commits?per_page=100&page=1": [{ commit: { message: "Add indexes\n\nLane: Hold" } }, { commit: { message: "Merge origin/main" } }],
    });
    await main({ env: { GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/r", PULL_NUMBER: "7757" }, fetchImpl: fetchFrom(map, posted), log: () => {}, pages: [] });
    assert.equal(posted[0].body.conclusion, "success");
  });

  it("counts no overlap with a fork's pull request or a draft, which Stitch can neither wait for nor stack on", async () => {
    const posted = [];
    const earlier = (number, extra) => ({ number, created_at: "2026-12-11T21:00:00Z", head: { ref: `x/${number}`, repo: { full_name: "o/r" } }, base: { ref: "main" }, ...extra });
    const map = answers({
      "/repos/o/r/pulls/7757": { ...PR, body: "Lane: Hold" },
      "/repos/o/r/pulls?state=open&per_page=100&page=1": [PR, earlier(1, { head: { ref: "stitch/f", repo: { full_name: "someone/fork" } } }), earlier(2, { draft: true }), earlier(3)],
      "/repos/o/r/pulls/1/files?per_page=100&page=1": [{ filename: "supabase/migrations/1_x.sql" }],
      "/repos/o/r/pulls/2/files?per_page=100&page=1": [{ filename: "supabase/migrations/1_x.sql" }],
      "/repos/o/r/pulls/3/files?per_page=100&page=1": [{ filename: "supabase/migrations/1_x.sql" }],
    });
    await main({ env: { GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/r", PULL_NUMBER: "7757" }, fetchImpl: fetchFrom(map, posted), log: () => {}, pages: [] });
    const summary = posted[0].body.output.summary;
    assert.match(summary, /also changed by #3/);
    assert.doesNotMatch(summary, /#1,|#1 |#2 /);
  });

  it("fails the job, posting nothing, when the commits can't be read, rather than calling the lane missing", async () => {
    const posted = [];
    const map = answers();
    map.delete("/repos/o/r/pulls/7757/commits?per_page=100&page=1");
    const code = await main({ env: { GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/r", PULL_NUMBER: "7757" }, fetchImpl: fetchFrom(map, posted), log: () => {}, pages: [] });
    assert.equal(code, 1);
    assert.equal(posted.length, 0);
  });

  it("checks nothing on a pull request that is not Stitch's", async () => {
    const posted = [];
    const map = answers({ "/repos/o/r/pulls/7757": { ...PR, head: { ...PR.head, ref: "claude/x" }, user: { login: "pdcarlson" } } });
    const code = await main({ env: { GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/r", PULL_NUMBER: "7757" }, fetchImpl: fetchFrom(map, posted), log: () => {}, pages: [] });
    assert.equal(code, 0);
    assert.equal(posted.length, 0);
  });

  it("fails the job, posting nothing, when GitHub does not answer", async () => {
    const posted = [];
    const lines = [];
    const code = await main({ env: { GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/r", PULL_NUMBER: "7757" }, fetchImpl: fetchFrom(new Map(), posted), log: (line) => lines.push(line), pages: [] });
    assert.equal(code, 1);
    assert.equal(posted.length, 0);
    assert.match(lines.join("\n"), /could not check/);
  });
});

describe("the lane definition and the pages that restate it stay in step", () => {
  // apps/console/src/stitch-lanes.ts owns the globs; the check and the console's lane chip both import it. Stitch
  // cannot follow a link, so its skill restates them, and so does stitch-review.md. Each page lists the same globs
  // under the same lane, and no glob the module does not have: a glob moved between lanes, added or dropped in the
  // module fails here until both pages follow.
  const own = { hold: HOLD_GLOBS.flatMap(({ globs }) => globs), fast: FAST_GLOBS.flatMap(({ globs }) => globs) };
  /** The backticked globs in a page's text, from `start` to `end`. */
  const globsIn = (text, start, end) => {
    const from = text.indexOf(start);
    assert.notEqual(from, -1, `no ${start}`);
    const to = text.indexOf(end, from + start.length);
    // A glob is any backticked text with a `*` in it, or one the module names (`.github/workflows/_deploy.yml`).
    const known = new Set([...own.hold, ...own.fast]);
    return [...text.slice(from, to === -1 ? undefined : to).matchAll(/`([^`\s]+)`/g)].map((found) => found[1]).filter((one) => one.includes("*") || known.has(one));
  };
  const pages = {
    "docs/ci-cd/stitch-skill-frapp-pull-request-rules.md": { hold: ["- `Lane: Hold`", "- `Lane: Fast`"], fast: ["- `Lane: Fast`", "- `Lane: Core`"] },
    "docs/ci-cd/stitch-review.md": { hold: ["- **Hold.**", "- **Fast.**"], fast: ["- **Fast.**", "- **Core.**"] },
  };
  for (const [page, sections] of Object.entries(pages)) {
    for (const lane of ["hold", "fast"]) {
      it(`${page} lists the module's ${lane} globs, and only those, under ${lane}`, () => {
        const text = readFileSync(join(REPO_ROOT, page), "utf8");
        const listed = globsIn(text, ...sections[lane]).filter((glob) => !glob.startsWith(".github/workflows/*.y"));
        assert.deepEqual([...new Set(listed)].sort(), [...new Set(own[lane])].sort());
      });
    }
  }
});

describe("stitch-rules.yml", () => {
  const workflow = readFileSync(join(WORKFLOW_DIR, "stitch-rules.yml"), "utf8");
  const guard = readFileSync(join(WORKFLOW_DIR, "pr-base-guard.yml"), "utf8");

  it("follows PR base guard by its name, only on stitch/ branches, and never on a pull_request event of its own", () => {
    const guardName = /^name:\s*(.+)$/m.exec(guard)[1].trim();
    assert.match(workflow, new RegExp(`workflows:\\s*\\["${guardName}"\\]`));
    assert.match(workflow, /branches:\s*\["stitch\/\*\*"\]/);
    assert.doesNotMatch(workflow, /^\s*pull_request(_target)?:/m);
  });

  it("checks out main, never the pull request's head: no ref, so workflow_run's github.sha, main's newest commit", () => {
    assert.doesNotMatch(workflow, /^\s*ref:/m);
    assert.doesNotMatch(workflow, /head_sha|head\.sha|pull_request\.head/);
  });

  it("is not a required check: the required roster does not name it", () => {
    const roster = readFileSync(join(REPO_ROOT, "scripts/ci/lib/required-checks.mjs"), "utf8");
    assert.doesNotMatch(roster, /Stitch rules/);
  });
});
