import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  chunkFiles,
  filterTargetFiles,
  isTargetFile,
  parseArgs,
  resolvePrettierBin,
} from "../../check-formatting.mjs";

const REPO_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..");
const SCRIPT = join(REPO_ROOT, "scripts", "check-formatting.mjs");

// ci-scripts-tests runs with `install: none` (no node_modules). When Prettier is
// installed (local dev / full install), every test runs against the real pinned
// Prettier binary. When it is absent, CLI-orchestration tests run against a tiny
// zero-dependency stub via FRAPP_PRETTIER_BIN, and the two tests that exercise
// Prettier's own `.prettierignore` / nested `.prettierrc` engine skip cleanly.
const HAS_PRETTIER = (() => {
  try {
    resolvePrettierBin({});
    return true;
  } catch {
    return false;
  }
})();

const PRETTIER_SKIP = !HAS_PRETTIER && "prettier not installed (ci-scripts-tests runs with install: none)";

const STUB_PRETTIER_SOURCE = `import { readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const write = args.includes("--write");
const files = args.filter((a) => !a.startsWith("-"));
const unformatted = [];

for (const file of files) {
  const content = readFileSync(file, "utf8");
  if (content.includes("{{{;")) {
    process.stderr.write("[error] " + file + ": SyntaxError: Unexpected token\\n");
    process.exit(2);
  }
  const needsFormat = content.includes("='") || content.includes("={");
  if (write) {
    if (needsFormat) {
      const formatted = content.replace(
        /^export const (\\w+)='([^']*)'\\n$/gm,
        'export const $1 = "$2";\\n',
      );
      writeFileSync(file, formatted);
    }
  } else if (needsFormat) {
    unformatted.push(file);
  }
}

if (!write && unformatted.length > 0) {
  for (const file of unformatted) {
    process.stderr.write("[warn] " + file + "\\n");
  }
  process.stderr.write("[warn] Code style issues found in " + unformatted.length + " file(s).\\n");
  process.exit(1);
}
`;

const TEST_GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "formatting test",
  GIT_AUTHOR_EMAIL: "test@example.invalid",
  GIT_COMMITTER_NAME: "formatting test",
  GIT_COMMITTER_EMAIL: "test@example.invalid",
};

function makeTempRepo() {
  const sandbox = mkdtempSync(join(tmpdir(), "check-formatting-test-"));
  const dir = join(sandbox, "repo");
  mkdirSync(dir);
  let stubBin;
  if (!HAS_PRETTIER) {
    stubBin = join(sandbox, "stub-prettier.mjs");
    writeFileSync(stubBin, STUB_PRETTIER_SOURCE);
  }
  const git = (args) =>
    execFileSync("git", args, {
      cwd: dir,
      encoding: "utf8",
      env: TEST_GIT_ENV,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();

  git(["init", "-b", "main"]);
  writeFileSync(
    join(dir, ".prettierrc.json"),
    `${JSON.stringify({ singleQuote: false, trailingComma: "all", endOfLine: "auto" }, null, 2)}\n`,
  );

  const write = (relPath, content) => {
    const full = join(dir, relPath);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  };

  const commitAll = (message) => {
    git(["add", "-A"]);
    git(["commit", "-m", message]);
    return git(["rev-parse", "HEAD"]);
  };

  const runScript = (args = [], cwd = dir) => {
    const env = stubBin ? { ...TEST_GIT_ENV, FRAPP_PRETTIER_BIN: stubBin } : TEST_GIT_ENV;
    const result = spawnSync(process.execPath, [SCRIPT, ...args], {
      cwd,
      encoding: "utf8",
      env,
    });
    return {
      status: result.status,
      stdout: result.stdout ?? "",
      stderr: result.stderr ?? "",
      out: `${result.stdout ?? ""}${result.stderr ?? ""}`,
    };
  };

  const cleanup = () => rmSync(sandbox, { recursive: true, force: true });

  return { dir, git, write, commitAll, runScript, cleanup };
}

// ── Pure helpers ────────────────────────────────────────────────────────────

test("parseArgs validates flags and rejects --base without --head", () => {
  assert.deepEqual(parseArgs([]), {
    mode: "default",
    base: undefined,
    head: undefined,
    write: false,
    yes: false,
  });
  assert.deepEqual(parseArgs(["--base", "abc", "--head", "def"]), {
    mode: "range",
    base: "abc",
    head: "def",
    write: false,
    yes: false,
  });
  assert.deepEqual(parseArgs(["--staged", "--write"]), {
    mode: "staged",
    base: undefined,
    head: undefined,
    write: true,
    yes: false,
  });
  assert.deepEqual(parseArgs(["--all", "--write", "--yes"]), {
    mode: "all",
    base: undefined,
    head: undefined,
    write: true,
    yes: true,
  });

  assert.throws(() => parseArgs(["--base", "abc"]), /--base and --head/);
  assert.throws(() => parseArgs(["--head", "def"]), /--base and --head/);
  assert.throws(() => parseArgs(["--base"]), /requires a commit or ref/);
  assert.throws(() => parseArgs(["--staged", "--all"]), /at most one mode/);
  assert.throws(() => parseArgs(["--unknown"]), /Unknown argument/);
});

test("filterTargetFiles keeps .ts and .tsx files only", () => {
  assert.equal(isTargetFile("src/app.ts"), true);
  assert.equal(isTargetFile("src/App.tsx"), true);
  assert.equal(isTargetFile("src/types.d.ts"), true);
  assert.equal(isTargetFile("src/app.js"), false);
  assert.equal(isTargetFile("src/app.mjs"), false);
  assert.equal(isTargetFile("src/app.mts"), false);
  assert.equal(isTargetFile("README.md"), false);
  assert.equal(isTargetFile("package.json"), false);

  assert.deepEqual(
    filterTargetFiles([
      "b.tsx",
      "README.md",
      "a.ts",
      "script.mjs",
      "a.ts",
      "config.json",
      "",
    ]),
    ["a.ts", "b.tsx"],
  );
});

test("chunkFiles splits a long list into bounded batches", () => {
  const files = Array.from({ length: 25 }, (_, i) => `file-${i}.ts`);
  const batches = chunkFiles(files, 10);
  assert.equal(batches.length, 3);
  assert.equal(batches[0].length, 10);
  assert.equal(batches[1].length, 10);
  assert.equal(batches[2].length, 5);
  assert.deepEqual(batches.flat(), files);
  assert.deepEqual(chunkFiles([], 10), []);
  assert.throws(() => chunkFiles(files, 0), /positive integer/);
});

test("resolvePrettierBin honors FRAPP_PRETTIER_BIN override", () => {
  assert.equal(resolvePrettierBin({ FRAPP_PRETTIER_BIN: "/custom/prettier" }), "/custom/prettier");
});

// ── End-to-end cases in a throwaway git repo ────────────────────────────────

test("changed unformatted file exits 1 and names the file; untouched unformatted file exits 0", () => {
  const repo = makeTempRepo();
  try {
    repo.write("untouched.ts", "export const untouched='not formatted'\n");
    repo.write("clean.ts", 'export const clean = "formatted";\n');
    const base = repo.commitAll("initial");

    // Touch only clean.ts with valid formatting: untouched.ts must not be reported.
    repo.write("clean.ts", 'export const clean = "still formatted";\n');
    const cleanHead = repo.commitAll("formatted edit");
    const ok = repo.runScript(["--base", base, "--head", cleanHead]);
    assert.equal(ok.status, 0, ok.out);
    assert.doesNotMatch(ok.out, /untouched\.ts/);

    // Now introduce an unformatted changed file.
    repo.write("changed.ts", "export const x={a:1,b:2}\n");
    const dirtyHead = repo.commitAll("unformatted edit");
    const fail = repo.runScript(["--base", cleanHead, "--head", dirtyHead]);
    assert.equal(fail.status, 1, fail.out);
    assert.match(fail.out, /changed\.ts/);
    assert.match(fail.out, /npm run format/);
    assert.doesNotMatch(fail.out, /untouched\.ts/);
  } finally {
    repo.cleanup();
  }
});

test("deleted files are skipped and renamed files are checked under their new name", () => {
  const repo = makeTempRepo();
  try {
    repo.write("to-delete.ts", "export const bad='unformatted'\n");
    repo.write("old-name.ts", "export const moved='unformatted'\n");
    const base = repo.commitAll("initial");

    unlinkSync(join(repo.dir, "to-delete.ts"));
    repo.git(["mv", "old-name.ts", "new-name.ts"]);
    const head = repo.commitAll("delete and rename");

    const res = repo.runScript(["--base", base, "--head", head]);
    assert.equal(res.status, 1, res.out);
    assert.match(res.out, /new-name\.ts/);
    assert.doesNotMatch(res.out, /to-delete\.ts/);
    assert.doesNotMatch(res.out, /old-name\.ts/);
  } finally {
    repo.cleanup();
  }
});

test("a range with no .ts or .tsx files exits 0 and says there was nothing to check", () => {
  const repo = makeTempRepo();
  try {
    repo.write("README.md", "# Initial\n");
    const base = repo.commitAll("initial");

    repo.write("README.md", "# Updated\n");
    repo.write("notes.json", '{"a":1}\n');
    const head = repo.commitAll("docs only");

    const res = repo.runScript(["--base", base, "--head", head]);
    assert.equal(res.status, 0, res.out);
    assert.match(res.out, /nothing to check/i);
  } finally {
    repo.cleanup();
  }
});

test("--staged checks staged changes and ignores unstaged ones", () => {
  const repo = makeTempRepo();
  try {
    repo.write("staged.ts", 'export const a = "ok";\n');
    repo.write("unstaged.ts", 'export const b = "ok";\n');
    repo.commitAll("initial");

    // Stage a clean edit; leave an unformatted edit unstaged.
    repo.write("staged.ts", 'export const a = "still ok";\n');
    repo.git(["add", "staged.ts"]);
    repo.write("unstaged.ts", "export const b='unformatted'\n");

    const passRes = repo.runScript(["--staged"]);
    assert.equal(passRes.status, 0, passRes.out);
    assert.doesNotMatch(passRes.out, /unstaged\.ts/);

    // Now stage an unformatted edit.
    repo.write("staged.ts", "export const a='bad'\n");
    repo.git(["add", "staged.ts"]);

    const failRes = repo.runScript(["--staged"]);
    assert.equal(failRes.status, 1, failRes.out);
    assert.match(failRes.out, /staged\.ts/);
    assert.doesNotMatch(failRes.out, /unstaged\.ts/);
  } finally {
    repo.cleanup();
  }
});

test("--staged exits 2 when a staged file also has unstaged edits (both directions)", () => {
  const repo = makeTempRepo();
  try {
    repo.write("same.ts", 'export const x = "initial";\n');
    repo.commitAll("initial");

    // Direction 1: stage an unformatted edit, then fix it in the working tree without staging.
    repo.write("same.ts", "export const x='unformatted'\n");
    repo.git(["add", "same.ts"]);
    repo.write("same.ts", 'export const x = "formatted";\n');

    const unformattedStaged = repo.runScript(["--staged"]);
    assert.equal(unformattedStaged.status, 2, unformattedStaged.out);
    assert.match(unformattedStaged.out, /same\.ts/);
    assert.match(unformattedStaged.out, /unstaged/i);

    // Direction 2: stage a clean edit, then introduce a messy unstaged edit to the same file.
    repo.git(["add", "same.ts"]);
    repo.write("same.ts", "export const x='messy unstaged'\n");

    const cleanStaged = repo.runScript(["--staged"]);
    assert.equal(cleanStaged.status, 2, cleanStaged.out);
    assert.match(cleanStaged.out, /same\.ts/);
    assert.match(cleanStaged.out, /unstaged/i);
  } finally {
    repo.cleanup();
  }
});

test("files matching .prettierignore are skipped and not reported", { skip: PRETTIER_SKIP }, () => {
  const repo = makeTempRepo();
  try {
    repo.write(".prettierignore", "apps/console/\npackages/api-sdk/src/types.ts\n");
    const base = repo.commitAll("initial");

    repo.write("apps/console/index.ts", "export const wide={a:1,b:2,c:3}\n");
    repo.write("packages/api-sdk/src/types.ts", "export type T={a:string}\n");
    const head = repo.commitAll("ignored unformatted files");

    const res = repo.runScript(["--base", base, "--head", head]);
    assert.equal(res.status, 0, res.out);
  } finally {
    repo.cleanup();
  }
});

test("a subdirectory .prettierrc with singleQuote: true overrides the root config", { skip: PRETTIER_SKIP }, () => {
  const repo = makeTempRepo();
  try {
    repo.write("apps/api/.prettierrc", '{\n  "singleQuote": true,\n  "trailingComma": "all"\n}\n');
    const base = repo.commitAll("initial");

    const singleQuoted = "export const greeting = 'hello';\n";
    repo.write("apps/api/service.ts", singleQuoted);
    const apiHead = repo.commitAll("api single-quoted file");

    const apiRes = repo.runScript(["--base", base, "--head", apiHead]);
    assert.equal(apiRes.status, 0, apiRes.out);

    repo.write("root-file.ts", singleQuoted);
    const rootHead = repo.commitAll("root single-quoted file");

    const rootRes = repo.runScript(["--base", apiHead, "--head", rootHead]);
    assert.equal(rootRes.status, 1, rootRes.out);
    assert.match(rootRes.out, /root-file\.ts/);
  } finally {
    repo.cleanup();
  }
});

test("--write formats the changed file and a second check exits 0", () => {
  const repo = makeTempRepo();
  try {
    repo.write("app.ts", 'export const x = "ok";\n');
    const base = repo.commitAll("initial");

    repo.write("app.ts", "export const x='needs formatting'\n");
    const head = repo.commitAll("unformatted");

    const before = repo.runScript(["--base", base, "--head", head]);
    assert.equal(before.status, 1, before.out);

    const writeRes = repo.runScript(["--base", base, "--head", head, "--write"]);
    assert.equal(writeRes.status, 0, writeRes.out);
    assert.equal(readFileSync(join(repo.dir, "app.ts"), "utf8"), 'export const x = "needs formatting";\n');

    const after = repo.runScript(["--base", base, "--head", head]);
    assert.equal(after.status, 0, after.out);
  } finally {
    repo.cleanup();
  }
});

test("--all --write without --yes refuses and writes nothing", () => {
  const repo = makeTempRepo();
  try {
    const raw = "export const messy={a:1,b:2}\n";
    repo.write("messy.ts", raw);
    repo.commitAll("initial");

    const res = repo.runScript(["--all", "--write"]);
    assert.equal(res.status, 2, res.out);
    assert.match(res.out, /1 tracked \.ts\/\.tsx/);
    assert.match(res.out, /--yes/);
    assert.equal(readFileSync(join(repo.dir, "messy.ts"), "utf8"), raw);
  } finally {
    repo.cleanup();
  }
});

test("Prettier failure on a syntax error exits 2, not 0 or 1", () => {
  const repo = makeTempRepo();
  try {
    repo.write("good.ts", 'export const a = "ok";\n');
    const base = repo.commitAll("initial");

    repo.write("broken.ts", "export const = {{{;\n");
    const head = repo.commitAll("syntax error");

    const res = repo.runScript(["--base", base, "--head", head]);
    assert.equal(res.status, 2, res.out);
  } finally {
    repo.cleanup();
  }
});

test("default mode checks branch changes, uncommitted edits, and untracked files", () => {
  const repo = makeTempRepo();
  try {
    repo.write("untouched.ts", "export const legacy='unformatted'\n");
    repo.commitAll("initial on main");

    repo.git(["checkout", "-b", "feature"]);
    repo.write("untracked.ts", "export const fresh='unformatted'\n");

    const res = repo.runScript([]);
    assert.equal(res.status, 1, res.out);
    assert.match(res.out, /untracked\.ts/);
    assert.doesNotMatch(res.out, /untouched\.ts/);
  } finally {
    repo.cleanup();
  }
});
