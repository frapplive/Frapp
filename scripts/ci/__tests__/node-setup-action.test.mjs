import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  ACTION_DIR,
  actionFiles,
  nodeSetupInstall,
  runsInstall,
  shellLines,
  usesLocalAction,
  USES_NODE_SETUP,
  WORKFLOW_DIR,
  workflowFiles,
  workflowJobs,
  workflowSteps,
  workspaceTrust,
} from "./helpers/workflow-yaml.mjs";

// Pins the Node preamble cutover (#1541): `actions/setup-node` and the
// `npm ci` after it were hand-written in 37 places, each with its own copy of
// `node-version`. Node 20 → 24 was a 39-line edit with nothing to say a copy
// had been missed, and a missed one fails silently: that job runs whatever
// Node the runner ships, and still reports green.
//
// What has to hold for the extraction to be worth anything, each asserted
// below:
//
//   * No hand-written install outside the action and its exceptions, so the
//     secret rule below sees every install.
//   * The jobs that can't call a local action (they check out another commit
//     first, so `./.github/actions/node-setup` would load from THAT tree; the
//     files in EXCEPTIONS) stay pinned to the same step (the setup-node
//     ref, Node version and cache opt-out), and stay exceptions only while the
//     reason holds.
//   * The action installs only for a mode that asks. The per-job guards (the
//     watchdogs' "no npm ci") read only the job, not the action it calls, so an
//     install added inside the action would reach every one of them unseen.
//   * No job holding a secret installs dependencies through it.
//
// Where each call may run is the other half, and lives in
// `infisical-secrets-action.test.mjs` § "local actions resolve at every call
// site", which covers every local action, this one included, and the
// path-filter rule for jobs that call one.

const NAME = "node-setup";
const ACTION = join(ACTION_DIR, NAME, "action.yml");

// Each checks out a commit other than the workflow's own before Node is set
// up: `_deploy.yml` the commit being deployed, `release.yml` the one being
// tagged, `_mobile-build.yml` the one being built for the stores (#3111),
// `_mobile-update.yml` the one published as an OTA update,
// `deploy-production.yml`'s `mobile-plan` the one it reads to choose between
// them, `desktop-release.yml` the one a staging deploy shipped (its `build`
// and `sign`, #6409), and `mobile-rollback.yml` the release production
// serves, whose app config eas-cli reads to roll an update back. Asserted to still do so below,
// so the list can't outlive its reason.
const EXCEPTIONS = [
  "_deploy.yml",
  "release.yml",
  "_mobile-build.yml",
  "_mobile-update.yml",
  "deploy-production.yml",
  "desktop-release.yml",
  "mobile-rollback.yml",
  "staging-app.yml",
  // The ring proof (#7638): holds EXPO_TOKEN or production's secrets, and its web job loads from
  // the tag it builds, as `_deploy.yml` does. Deleted with the workflow.
  "ring-proof.yml",
];

// Sets Node up through the action, then moves to the commit it walks and installs
// that commit's own lockfile, where the action would load from the moved tree (#8687).
const MOVED_TREE_INSTALLS = ["mobile-emulator-proof.yml"];

const INSTALL_MODES = ["ci", "none", "omit-dev"];

const codeLines = (text) => text.split(/\r?\n/).filter((l) => !/^\s*#/.test(l));

/** A YAML scalar with its trailing comment and surrounding quotes removed. */
const scalar = (raw) =>
  raw
    .replace(/\s+#.*$/, "")
    .trim()
    .replace(/^(["'])(.*)\1$/, "$2");

// Tolerant on purpose: these drive NEGATIVE assertions, and a regex that is
// too tight fails open. Any ref (`@v4`, `@<sha>`), quoted or not, name-less
// `- uses:` or not, a whole step in flow form (`- { uses: actions/setup-node@v4,
// with: { node-version: 22 } }`), and any case: GitHub resolves `owner/repo`
// case-insensitively.
const SETUP_NODE_RE = /(?:^|[\s{,-])uses:\s*["']?actions\/setup-node@/i;
const SETUP_NODE_REF_RE = /actions\/setup-node@([^\s"'},]+)/i;
const NODE_VERSION_RE = /^\s*node-version:\s*(.+)$/;
// Every setup-node site opts out of its automatic npm cache, so `cache:` stays
// the only switch; the comment on node-setup's Setup Node step says why.
const NO_AUTO_CACHE_RE = /^\s+package-manager-cache:\s*false\s*$/m;

/** Every workflow file, as `{ name, text }`. */
const workflows = () =>
  workflowFiles().map((name) => ({ name, text: readFileSync(join(WORKFLOW_DIR, name), "utf8") }));

/** Every composite action except node-setup itself, as `{ name, text }`. */
const otherActions = () =>
  actionFiles()
    .filter((a) => a.name !== NAME)
    .map((a) => ({ name: `.github/actions/${a.name}/${a.file}`, text: a.text }));

/** Everything that must not hand-write what node-setup owns. */
const guardedFiles = () => [
  ...workflows()
    .filter((w) => !EXCEPTIONS.includes(w.name))
    .map((w) => ({ ...w, name: `.github/workflows/${w.name}` })),
  ...otherActions(),
];

/** The steps under a composite action's `runs.steps`, as code-only text chunks. */
function compositeSteps(text) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => /^ {2}steps:\s*$/.test(l));
  assert.ok(start !== -1, "node-setup must declare runs.steps");
  const steps = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break;
    if (/^ {4}-\s/.test(line)) steps.push([]);
    if (steps.length && !/^\s*#/.test(line)) steps.at(-1).push(line);
  }
  return steps.map((s) => s.join("\n"));
}

const actionText = () => readFileSync(ACTION, "utf8");

/** The single `node-version` the action pins. */
function actionVersion() {
  const versions = codeLines(actionText())
    .map((l) => l.match(NODE_VERSION_RE)?.[1])
    .filter(Boolean)
    .map(scalar);
  assert.equal(versions.length, 1, "node-setup must write `node-version` exactly once");
  return versions[0];
}

/** The `actions/setup-node` ref on each setup-node line of `text`. */
const setupNodeRefs = (text) =>
  codeLines(text)
    .filter((l) => SETUP_NODE_RE.test(l))
    .map((l) => l.match(SETUP_NODE_REF_RE)?.[1]);

/** The single `actions/setup-node` ref the action uses. */
function actionRef() {
  const refs = setupNodeRefs(actionText());
  assert.equal(refs.length, 1, "node-setup must use actions/setup-node exactly once");
  return refs[0];
}

describe("node-setup composite action", () => {
  // The per-job guards below read only the job, not the action it calls, so an
  // install the action ran for `install: none` would reach every secret-holding
  // caller unseen; and a cache hit on a tree npm ci never checked skips the
  // install outright.
  it("installs only for a mode that asks, and restores node_modules only on an exact manifest match", () => {
    const steps = compositeSteps(actionText());
    const ifOf = (step) => step.match(/^\s*(-\s+)?if:\s*(.+)$/m)?.[2]?.trim() ?? null;
    const installing = steps.filter((step) => shellLines(step).some(runsInstall));
    assert.ok(installing.length >= 2, "node-setup installs for ci and omit-dev");
    for (const step of installing) {
      assert.match(ifOf(step) ?? "", /inputs\.install == '(ci|omit-dev)'/, `an install runs only for its mode:\n${step}`);
    }
    const restore = steps.find((step) => /uses:\s*actions\/cache\/restore@/.test(step));
    assert.ok(restore, "node-setup restores node_modules");
    assert.ok(!/restore-keys/.test(restore), "only an exact tree may skip npm ci");
    const key = restore.match(/^\s+key:\s*(.+)$/m)?.[1] ?? "";
    assert.ok(key.includes(`-node${actionVersion()}-`), "the key names the Node major the action sets up");
    assert.ok(key.includes("${{ runner.os }}-${{ runner.arch }}"), "native builds differ by platform");
    for (const file of ["package-lock.json", "package.json", "apps/*/package.json", "packages/*/package.json"]) {
      assert.ok(key.includes(`'${file}'`), `the key hashes ${file}: a hit skips npm ci's manifest check`);
    }
  });
});

describe("node-setup call sites", () => {

  it("each exception still checks out another commit first, and pins node-setup's step", () => {
    const version = actionVersion();
    const ref = actionRef();
    for (const file of EXCEPTIONS) {
      const text = readFileSync(join(WORKFLOW_DIR, file), "utf8");
      const setups = workflowSteps(join(WORKFLOW_DIR, file)).filter((s) =>
        codeLines(s.body).some((l) => SETUP_NODE_RE.test(l)),
      );
      assert.ok(setups.length > 0, `${file} no longer hand-writes setup-node; drop it from EXCEPTIONS`);
      for (const setup of setups) {
        const versions = codeLines(setup.body)
          .map((l) => l.match(NODE_VERSION_RE)?.[1])
          .filter(Boolean)
          .map(scalar);
        assert.deepEqual(versions, [version], `${file} (${setup.jobId}) must pin node-version ${version}, node-setup's`);
        assert.doesNotMatch(setup.body, /node-version-file:/, `${file} must pin the version, not read it from a file`);
        // A runtime bump (#3108) moves all three together, or one copy keeps
        // running on the deprecated Node the others left.
        assert.deepEqual(
          setupNodeRefs(setup.body),
          [ref],
          `${file} (${setup.jobId}) must use actions/setup-node@${ref}, node-setup's`,
        );
        // Both jobs hold secrets; setup-node's README asks privileged jobs to
        // turn its automatic cache off.
        assert.match(
          codeLines(setup.body).join("\n"),
          NO_AUTO_CACHE_RE,
          `${file} (${setup.jobId}) must set package-manager-cache: false, as node-setup does`,
        );
      }
      // The same workspace reading the local-action guard uses, so the two can't
      // disagree about a job: `untrusted` is the reason this is an exception.
      // A path-limited overlay (`git checkout <ref> -- <paths>`, release.yml's
      // classifier) doesn't count here: it leaves `.github/actions` where it
      // was, so it alone would not stop node-setup from loading.
      const withoutOverlays = text.replace(/^.*\bgit\b.*\bcheckout\b.*\s--(?:\s.*)?$/gm, "");
      for (const call of workspaceTrust(withoutOverlays, (line) => SETUP_NODE_RE.test(line))) {
        assert.equal(
          call.state,
          "untrusted",
          `${file}:${call.line} sets up Node in the workflow's own workspace, so it can call ` +
            "./.github/actions/node-setup like everything else: convert it and drop it from EXCEPTIONS",
        );
      }
    }
  });

  it("nothing outside the action and the exceptions hand-writes the install", () => {
    const offenders = guardedFiles()
      .filter((f) => !MOVED_TREE_INSTALLS.some((name) => f.name === `.github/workflows/${name}`))
      .flatMap((f) =>
        shellLines(f.text)
          .filter(runsInstall)
          .map((l) => `${f.name}: ${l.trim()}`),
      );
    assert.deepEqual(offenders, [], "install through ./.github/actions/node-setup's `install:` input");
  });

  // The desktop signing job holds certificates, so its one install is
  // electron-builder alone, from tools/desktop-release's own lockfile, with no
  // install scripts (#4843); the workspace install is `build`'s, which holds
  // no secret. desktop-release.yml is an exception file, so the guard above
  // doesn't read it: this does.
  it("desktop-release's signing job installs only the pinned packaging tools, with no scripts", () => {
    const steps = workflowSteps(join(WORKFLOW_DIR, "desktop-release.yml"));
    const installs = steps.filter((s) => shellLines(s.body).some(runsInstall)).map((s) => `${s.jobId}: ${shellLines(s.body).filter(runsInstall).join(" ").trim()}`);
    assert.deepEqual(installs, ["build: run: npm ci --no-audit --no-fund", "sign: run: npm ci --ignore-scripts --no-audit --no-fund"]);
    const pinned = steps.find((s) => s.jobId === "sign" && /--ignore-scripts/.test(s.body));
    assert.match(pinned.body, /working-directory: tools\/desktop-release/);
  });

  // An exception covers the job that moved the tree, not the whole file: a job
  // beside it on the trusted ref (`_mobile-build.yml`'s `record` and
  // `snapshot`, which go on to hold the base-sync App token and `actions:
  // write`) installs through node-setup like any other.
  it("in an exception file, only a job on another commit hand-writes the install or setup-node", () => {
    const offenders = [...EXCEPTIONS, ...MOVED_TREE_INSTALLS].flatMap((file) => {
      const text = readFileSync(join(WORKFLOW_DIR, file), "utf8");
      // As in the exception test above: a path-limited overlay leaves
      // `.github/actions` where it was, so it doesn't make a job an exception.
      const withoutOverlays = text.replace(/^.*\bgit\b.*\bcheckout\b.*\s--(?:\s.*)?$/gm, "");
      return workspaceTrust(withoutOverlays, (line) => runsInstall(line) || SETUP_NODE_RE.test(line))
        .filter((call) => call.state !== "untrusted")
        .map((call) => `${file}:${call.line}`);
    });
    assert.deepEqual(offenders, [], "set up Node and install through ./.github/actions/node-setup in a trusted-ref job");
  });

  /** `{ where, install, holdsSecrets }` for every node-setup call. */
  function calls() {
    const secretCallers = [];
    const fromWorkflows = workflowFiles().flatMap((file) => {
      const path = join(WORKFLOW_DIR, file);
      const steps = workflowSteps(path);
      const environments = new Set(
        workflowJobs(path)
          .filter((job) => job.keys.has("environment"))
          .map((job) => job.jobId),
      );
      const secretJobs = new Set(
        steps
          .filter((s) => /\bsecrets\./.test(s.body) || [...s.env.values()].some((v) => /\bsecrets\./.test(v)))
          .map((s) => s.jobId),
      );
      secretCallers.push(...steps.filter((s) => secretJobs.has(s.jobId) || environments.has(s.jobId)));
      return steps
        .filter((s) => s.body.split("\n").some((l) => USES_NODE_SETUP.test(l)))
        .map((s) => ({
          where: `${file} (${s.jobId})`,
          install: nodeSetupInstall(s.body),
          holdsSecrets: secretJobs.has(s.jobId) || environments.has(s.jobId),
        }));
    });
    // A composite action runs in its caller's job, so it holds whatever the
    // callers hold, through any depth of nesting.
    const actions = actionFiles().filter((a) => a.name !== NAME);
    const callsAction = (text, name) => text.split("\n").some((l) => usesLocalAction(name).test(l));
    const holding = new Set(
      actions.filter((a) => secretCallers.some((step) => callsAction(step.body, a.name))).map((a) => a.name),
    );
    for (let grew = true; grew; ) {
      grew = false;
      for (const a of actions) {
        if (holding.has(a.name)) continue;
        if (actions.some((b) => holding.has(b.name) && callsAction(b.text, a.name))) {
          holding.add(a.name);
          grew = true;
        }
      }
    }
    const fromActions = actions.flatMap((a) =>
      a.text
        .split(/^(?= {4}- )/m)
        .filter((s) => s.split("\n").some((l) => USES_NODE_SETUP.test(l)))
        .map((s) => ({
          where: `.github/actions/${a.name}/${a.file}`,
          install: nodeSetupInstall(codeLines(s).join("\n")),
          holdsSecrets: holding.has(a.name),
        })),
    );
    return [...fromWorkflows, ...fromActions];
  }

  it("every call passes a mode the action accepts", () => {
    const all = calls();
    // 37 when the action landed. Far fewer means the step reader broke.
    assert.ok(all.length >= 30, `expected every node-setup call site, saw ${all.length}`);
    const bad = all.filter((c) => !INSTALL_MODES.includes(c.install)).map(({ where, install }) => ({ where, install }));
    assert.deepEqual(
      bad,
      [],
      `pass \`install:\` as one of ${INSTALL_MODES.join(", ")}; the action fails at run time otherwise, ` +
        "and most of these jobs never run on a pull request",
    );
  });

  // `npm ci` runs every dependency's lifecycle scripts. The jobs that hold a
  // credential (the production watchdogs, the snapshot publisher, the drift
  // and quota checks) run dependency-free scripts on purpose, so none of them
  // may switch to an installing mode. `_deploy.yml` and `_mobile-build.yml`
  // install before any step uses their secrets (the Infisical injection, the
  // EXPO_TOKEN steps), and are hand-written, outside this rule; #2824 and
  // #3125 track isolating them.
  it("no job holding a secret installs through it", () => {
    const offenders = calls()
      .filter((c) => c.holdsSecrets && c.install !== "none")
      .map((c) => `${c.where}: install: ${c.install}`);
    assert.deepEqual(offenders, [], "a job that holds a secret calls node-setup with `install: none`");
    assert.ok(
      calls().filter((c) => c.holdsSecrets).length >= 10,
      "expected the secret-bearing call sites (the production watchdogs among them); the secret reader broke",
    );
  });
});

describe("runsInstall", () => {
  it("finds every spelling of the lockfile install", () => {
    for (const line of [
      "        run: npm ci",
      "        run: npm ci --omit=dev",
      "          npm  clean-install",
      "        run: cd apps/web && npm ci",
      "        run: npm install",
      "        run: npm i --no-audit",
      '        run: "npm ci"',
      "      - run: 'npm ci'",
      "        run: npm --prefix apps/web ci",
      "        run: npm -w apps/mobile install",
      "        run: npm install --prefix ../..",
      "        run: npm i --omit dev",
      "        run: npm i -w apps/web",
      "        run: npm cit",
      "        run: npm install-ci-test",
      "        run: npm it",
      "        run: npm ci>/dev/null",
      "        run: npm --fetch-retries 5 ci",
      "        run: npm --globalconfig x ci",
      "        run: npm install --location project",
      "        run: npm install --cpu x64",
    ]) {
      assert.ok(runsInstall(line), line);
    }
  });

  it("leaves tool installs and other npm commands alone", () => {
    for (const line of [
      "        run: npm install --global vercel@59.11.7",
      "        run: npm i -g eas-cli@16",
      "        run: npm run ci-check",
      "        run: npm run test:ci-scripts",
      "        install: ci",
      "        run: npx npm-check",
      "        run: npm run ci",
      "        run: npm exec -- ci",
      "        - name: Use npm and ci tooling",
    ]) {
      assert.ok(!runsInstall(line), line);
    }
  });
});
