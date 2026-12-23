import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { CI, REPO, changesStep, filesRun, filterList, relativeReads, rootReads, sourceFiles } from "./helpers/source-reads.mjs";
import { workflowJobs, workflowSteps } from "./helpers/workflow-yaml.mjs";

// `mobile-validate`, `api-tests`, `web-tests` and the steps of `web-app-walk` and
// `lint-and-typecheck` gated the same way are required checks that a PR or
// merge queue entry skips when every file it changes is in an area they never read
// (ci.yml, `changes`, the `apps` step). A skipped required job reports Success,
// so a spec that reads a file from one of those areas would let a PR that
// breaks it merge green, and the break would first show on `main`.
//
// Those reads are listed in the `filter` step's `mobile_reads`, `api_reads`,
// `web_reads` and `landing_reads`, and this test finds them
// (helpers/source-reads.mjs), in three ways (#8814):
//   - every path the sources a job tests name: from their own folder (`../…`,
//     `${__dirname}/../…`), or from the root (`"packages/…"`, `${ROOT}/scripts/…`,
//     `join(ROOT, "scripts", "pglite")`);
//   - every workspace package the app depends on, itself or through another;
//   - every script and local action a gated job runs, itself or through another.
// One that lands in an area the app's filter skips must be listed.
// A read built any other way (a path glued together from variables) is
// invisible here, so before you skip a new area, run the suites under
// `strace -f -e trace=openat` and look for it.

// `also` is what the app's jobs test besides the app.
const APPS = {
  mobile: {
    dir: "apps/mobile",
    reads: "mobile_reads",
    jobs: ["mobile-validate"],
  },
  // api-docker-build gates on it too, and so do the live database tests in
  // web-app-walk (api-integration-tests.test.mjs) and the contract steps in
  // lint-and-typecheck (#7326, #1568; moved-checks.test.mjs).
  api: {
    dir: "apps/api",
    reads: "api_reads",
    jobs: ["api-tests", "api-docker-build"],
  },
  web: {
    dir: "apps/web",
    also: ["packages/hooks", "packages/chat-core"],
    reads: "web_reads",
    jobs: ["web-tests"],
  },
  // Its gated checks are a step of web-app-walk (moved-checks.test.mjs) and
  // web-production-build, which web gates too.
  landing: { dir: "apps/landing", reads: "landing_reads", jobs: [] },
};

// Text, not code: a file of its own that no app's suite needs to run for. The
// tests at the bottom hold it to that.
const NOTES_LIST = "packages/validation/src/release-notes.ts";

const lists = new Map();
/** `filterList`, read once: `runsFor` asks for every path a source names. */
function listOf(step, name) {
  if (!lists.has(name)) lists.set(name, filterList(changesStep(step), name));
  return lists.get(name);
}

/** The areas `name`'s filter skips: directories ending `/`, and the notes list. */
function skippedBy(name) {
  const patterns = listOf("apps", name);
  assert.equal(patterns[0], "**", `${name} must start from every file`);
  return patterns.slice(1).map((p) => {
    if (p === `!${NOTES_LIST}`) return NOTES_LIST;
    const m = p.match(/^!([\w.-]+(?:\/[\w.-]+)*)\/\*\*$/);
    assert.ok(m, `${name}: skip whole directories only ('!dir/**'), not ${p}`);
    return `${m[1]}/`;
  });
}

/** Whether a change to `path`, a file or a whole `dir/**`, runs `name`'s jobs: not in a skipped area, or listed. */
function runsFor(name, path) {
  if (!skippedBy(name).some((s) => path.startsWith(s))) return true;
  return listOf("filter", APPS[name].reads).some(
    (p) => p === path || (p.endsWith("/**") && path.startsWith(p.slice(0, -2))),
  );
}

// Read by an app, and held on every change by a check of its own instead:
// help-site.test.mjs loads the API's own reader and searches the real pages.
const HELD_ELSEWHERE = ["help/**"];

/** `[file, path]` for every repo path the sources `name`'s jobs test read outside their own folder. */
function readsOfSources(name) {
  const { dir, also = [] } = APPS[name];
  return [dir, ...also].flatMap(sourceFiles).flatMap((file) => {
    const text = readFileSync(join(REPO, file), "utf8");
    const reads = [...relativeReads(file, text), ...rootReads(text)];
    // A script a spec loads loads others.
    const behind = reads.filter((path) => /^scripts\/.*\.(?:[cm]?js|sh)$/.test(path)).flatMap((path) => filesRun(`node ${path}`));
    return [...new Set([...reads, ...behind])].map((path) => [file, path]);
  });
}

/** The areas an `if:` waits for. */
const areasOf = (condition) =>
  [...String(condition ?? "").matchAll(/needs\.changes\.outputs\.(\w+) == 'true'/g)].map((m) => m[1]).filter((a) => a in APPS);

/** Every step of ci.yml that waits for an app's area, itself or by its job, with those areas. */
function gatedSteps() {
  const jobs = new Map(workflowJobs(CI).map((job) => [job.jobId, areasOf(job.if)]));
  return workflowSteps(CI).flatMap((step) => {
    const ofJob = jobs.get(step.jobId) ?? [];
    const ofStep = areasOf(step.if);
    // A step with no area of its own runs whenever its job does.
    const areas = ofStep.length ? ofStep : ofJob;
    return areas.length ? [{ step, areas, ofJob, ofStep }] : [];
  });
}

describe("the app path filters list every file their specs read from a skipped area", () => {
  for (const [name, app] of Object.entries(APPS)) {
    it(`${name}: skips only whole areas, and lists what it reads from them`, () => {
      const skipped = skippedBy(name);
      const dirs = [app.dir, ...(app.also ?? [])];
      for (const dir of dirs)
        assert.ok(!skipped.some((s) => `${dir}/`.startsWith(s)), `${name} must not skip ${dir}`);
      const listed = filterList(changesStep("filter"), app.reads);

      const missing = [];
      for (const [file, path] of readsOfSources(name)) {
        const abs = join(REPO, path);
        // A folder is covered only by the whole of it.
        const read = existsSync(abs) && statSync(abs).isDirectory() ? `${path.replace(/\/$/, "")}/**` : path;
        if (!read.startsWith("..") && !HELD_ELSEWHERE.includes(read) && !runsFor(name, read)) missing.push(`${file} reads ${read}`);
      }
      assert.deepEqual(
        missing,
        [],
        `add these to ${app.reads} in ci.yml's changes job`,
      );
      for (const path of listed)
        assert.ok(
          existsSync(join(REPO, path.replace(/\/\*\*$/, ""))),
          `${app.reads} lists ${path}, which is gone`,
        );
    });

    it(`${name}: skips no package it uses`, () => {
      const manifest = (dir) => JSON.parse(readFileSync(join(REPO, dir, "package.json"), "utf8"));
      const dirs = new Map(readdirSync(join(REPO, "packages")).filter((d) => existsSync(join(REPO, "packages", d, "package.json"))).map((d) => [manifest(`packages/${d}`).name, `packages/${d}`]));
      const used = new Set();
      const add = (dir) => {
        const { dependencies, devDependencies, peerDependencies } = manifest(dir);
        // An import with no manifest line still resolves here, through hoisting.
        const imported = sourceFiles(dir).flatMap((file) =>
          [...readFileSync(join(REPO, file), "utf8").matchAll(/["'](@repo\/[\w-]+)(?:\/[\w./-]+)?["']/g)].map((m) => m[1]),
        );
        for (const dep of [...Object.keys({ ...dependencies, ...devDependencies, ...peerDependencies }), ...imported]) {
          const next = dirs.get(dep);
          if (!next || used.has(next)) continue;
          used.add(next);
          add(next);
        }
      };
      add(app.dir);
      assert.ok(used.has("packages/validation"), "the graph was read");
      const skipped = skippedBy(name);
      assert.deepEqual([...used].filter((dir) => skipped.some((s) => `${dir}/`.startsWith(s))), [], `${name}'s suite would not run for these`);
    });
  }

  it("every script and action a gated job runs, runs that job when it changes", () => {
    const missing = [];
    let seen = 0;
    for (const { step, areas, ofJob, ofStep } of gatedSteps()) {
      if (ofJob.length) assert.deepEqual(ofStep.filter((a) => !ofJob.includes(a)), [], `${step.jobId}: "${step.name}" waits for an area its job doesn't run on`);
      for (const path of filesRun(step.body)) {
        seen += 1;
        if (!areas.some((area) => runsFor(area, path))) missing.push(`${step.jobId} runs ${path}: list it for ${areas.join(" or ")}`);
      }
    }
    assert.ok(seen > 50, "the steps were read");
    assert.deepEqual([...new Set(missing)], [], "add these to the reads lists in ci.yml's changes job");
  });

  it("a job that builds or tests an app runs when that app changes", () => {
    const tested = new Set();
    for (const { step, areas } of gatedSteps()) {
      for (const m of step.body.matchAll(/(?:-w |--workspace[= ]|--filter[= ])(?:apps\/)?(\w+)\b/g)) {
        if (!(m[1] in APPS)) continue;
        tested.add(`${step.jobId} ${m[1]}`);
        assert.ok(areas.includes(m[1]), `${step.jobId}: "${step.name}" is about ${m[1]} but doesn't wait for it`);
      }
    }
    for (const pair of ["web-production-build web", "web-production-build landing", "api-tests api", "mobile-validate mobile"])
      assert.ok(tested.has(pair), `${pair} was read`);
  });

  it("lists nothing that is no longer read, and always the workflow itself", () => {
    const stale = [];
    const everyone = new Set();
    const own = (name) => {
      const steps = gatedSteps().filter(({ areas }) => areas.includes(name)).flatMap(({ step }) => filesRun(step.body));
      return new Set([...readsOfSources(name).map(([, path]) => path), ...steps]);
    };
    const covers = (pattern, paths) => [...paths].some((path) => path === pattern || (pattern.endsWith("/**") && `${path}/`.startsWith(pattern.slice(0, -2))));
    const filter = changesStep("filter");
    const shared = filterList(filter, "job_reads");
    const workflow = ".github/workflows/ci.yml";
    for (const [name, app] of Object.entries(APPS)) {
      assert.ok(runsFor(name, workflow), `${name}: an edit to its jobs must run them`);
      const used = own(name);
      for (const path of used) everyone.add(path);
      for (const pattern of filterList(filter, app.reads))
        if (!shared.includes(pattern) && !covers(pattern, used)) stale.push(`${app.reads}: ${pattern}`);
    }
    for (const pattern of shared) if (pattern !== workflow && !covers(pattern, everyone)) stale.push(`job_reads: ${pattern}`);
    assert.deepEqual(stale, [], "take these out of ci.yml's changes job");
  });

  it("finds a script through another script, an npm script and an action", () => {
    assert.ok(filesRun("run: bash scripts/ci/web-walk-stack.sh").includes("scripts/ci/disposable-stack-env.sh"));
    assert.ok(filesRun("run: npm run check:api-contract -- --base x").includes("scripts/ci/lib/invoked-directly.mjs"));
    assert.ok(filesRun("uses: ./.github/actions/node-setup").includes("scripts/ci/queue-group-live.sh"));
    assert.deepEqual(filesRun("# bash scripts/ci/web-walk-stack.sh"), [], "a comment runs nothing");
  });

  // What the fold bot's pull request changes, several times a day (#8814).
  it("a change to the What's new text alone runs no app's jobs", () => {
    for (const name of Object.keys(APPS))
      for (const path of [NOTES_LIST, "packages/validation/release-notes/web/a-line.md"])
        assert.equal(runsFor(name, path), false, `${name} skips ${path}`);
    const text = readFileSync(join(REPO, NOTES_LIST), "utf8").replace(/^\/\*\*[\s\S]*?\*\/\n/, "");
    // Only strings: anything that runs belongs in release-note-rules.ts.
    assert.match(
      text.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""'),
      /^import type \{ ReleaseNote \} from "";\n\nexport const RELEASE_NOTES: readonly ReleaseNote\[\] = Object\.freeze\(\[[\s{}[\],":a-z]*\]\);\n$/,
    );
    // The notes' own spec reads the real list, and it runs on every change.
    const spec = workflowSteps(CI).filter((s) => /run: npm run test -w @repo\/validation$/m.test(s.body));
    assert.deepEqual(spec.map((s) => [s.jobId, s.if]), [["lint-and-typecheck", null]]);
  });

  it("no spec those jobs run depends on what the real list says", () => {
    const borrowers = [];
    for (const { dir, also = [] } of Object.values(APPS)) {
      // The landing site's unit tests run on every change (lint-and-typecheck).
      if (dir === "apps/landing") continue;
      for (const file of [dir, ...also].flatMap(sourceFiles)) {
        if (!/[.-]spec\.[jt]sx?$/.test(file)) continue;
        const text = readFileSync(join(REPO, file), "utf8");
        const uses = /\bRELEASE_NOTES\b|\ballReleaseNoteChanges\(\)/.test(text);
        if (uses && !/\bRELEASE_NOTES: /.test(text)) borrowers.push(file);
      }
    }
    assert.deepEqual(borrowers, [], "mock RELEASE_NOTES with notes of the spec's own, as whats-new-host.spec.tsx does");
  });

  // The console's unit tests are a step of the required `lint-and-typecheck`
  // that runs only on the `console` filter (#8636). That filter is an allowlist,
  // so a file they read and it doesn't list would let a break merge green.
  it("console: lists every path its sources name outside the app, and gates only its own step", () => {
    const patterns = filterList(changesStep("filter"), "console");
    const covers = (path) =>
      patterns.some((p) => p === path || (p.endsWith("/**") && `${path}/`.startsWith(p.slice(0, -2))));
    assert.ok(covers("apps/console/src/main.ts"), "the app itself");
    // Its tsconfigs extend this package, which decides how vitest compiles it.
    assert.ok(covers("packages/typescript-config/base.json"));
    const missing = [];
    for (const file of sourceFiles("apps/console")) {
      const text = readFileSync(join(REPO, file), "utf8");
      const joined = [...text.matchAll(/((?:"\.\.", *){2,})((?:"[^"]+"(?:, *)?)+)/g)].map((m) => {
        const up = m[1].match(/\.\./g).length;
        const dir = file.split("/").slice(0, -1);
        return [...dir.slice(0, dir.length - up), ...[...m[2].matchAll(/"([^"]+)"/g)].map((s) => s[1])].join("/");
      });
      // `join(root, "../../…")` counts from the app, not from the file.
      const fromApp = relativeReads("apps/console/package.json", text);
      for (const path of [...relativeReads(file, text), ...fromApp, ...joined]) {
        // A specifier or URL path in a string can climb out of the repo or name nothing.
        if (path.startsWith("..") || path.startsWith("apps/console") || !existsSync(join(REPO, path))) continue;
        if (!covers(path)) missing.push(`${file} reads ${path}`);
      }
    }
    assert.deepEqual(missing, [], "add these to the console filter in ci.yml's changes job");

    const tests = workflowSteps(CI).filter((s) => /npm run test -w frapp-console/.test(s.body));
    assert.deepEqual(
      tests.map((s) => [s.jobId, s.if]),
      [["lint-and-typecheck", "github.event_name == 'push' || needs.changes.outputs.console == 'true'"]],
    );
    assert.ok(
      readFileSync(CI, "utf8").includes(
        "\n      console: ${{ steps.filter.outputs.console == 'true' || github.event.pull_request.changed_files > 3000 || steps.filter.outcome == 'failure' }}\n",
      ),
      "a filter that failed, or saw only part of a huge PR, runs them",
    );
  });

  it("gates each job on its filter, and still runs it on push", () => {
    const text = readFileSync(CI, "utf8");
    for (const [name, app] of Object.entries(APPS)) {
      // Exact form. The last arms run the job when a filter step failed in
      // the merge queue (its `continue-on-error`), whose outputs are empty.
      const arms = [
        `steps.apps.outputs.${name} == 'true'`,
        `steps.filter.outputs.${app.reads} == 'true'`,
        "github.event.pull_request.changed_files > 3000",
        "steps.apps.outcome == 'failure'",
        "steps.filter.outcome == 'failure'",
      ];
      assert.ok(
        text.includes(`\n      ${name}: \${{ ${arms.join(" || ")} }}\n`),
        `ci.yml's changes output ${name} must be: ${arms.join(" || ")}`,
      );
      for (const job of app.jobs) {
        const block = text.slice(text.indexOf(`\n  ${job}:\n`));
        assert.ok(block.length < text.length, `ci.yml has no ${job} job`);
        const head = block.slice(0, block.indexOf("steps:"));
        assert.match(
          head,
          /needs: changes\n/,
          `${job} needs changes`,
        );
        assert.ok(
          head.includes(
            // Behind the skip gate every CI job carries (#5084, #5141).
            `if: \${{ needs.changes.outputs.skip_suite != 'true' && (github.event_name == 'push' || needs.changes.outputs.${name} == 'true') }}`,
          ),
          `${job} runs on push, and on a PR or queue entry its filter matches`,
        );
      }
    }
    // Every pattern must hold for a file to count, which only `every` gives.
    assert.match(changesStep("apps"), /^\s+predicate-quantifier: every$/m);
  });
});
