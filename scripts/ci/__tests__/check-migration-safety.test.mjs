import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// check-migration-safety.mjs is a general-purpose script under scripts/ (a peer
// of the other check-*.mjs gates); its test lives here so the existing
// `test:ci-scripts` glob (scripts/ci/__tests__/*.test.mjs) runs it, hence the
// ../../ reach up.
import {
  EDITED_MIGRATION_EXCEPTIONS,
  changedVersions,
  executableEdits,
  executableSql,
  executableSqlHash,
  opensWithComment,
  unexcusedRemovals,
} from "../../check-migration-safety.mjs";

const REPO_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..");
const GATE = join(REPO_ROOT, "scripts", "check-migration-safety.mjs");

test("the whole gate runs from any directory, not just the repo root", () => {
  const out = execFileSync(process.execPath, [GATE], {
    cwd: join(REPO_ROOT, "scripts"),
    encoding: "utf8",
  });
  assert.match(out, /Migration safety check passed\./);
});

test("a migration opens with a comment when its first non-blank line is one", () => {
  assert.equal(opensWithComment("-- Adds x.\nselect 1;\n"), true);
  assert.equal(opensWithComment("\n\n  -- Adds x.\nselect 1;"), true);
  assert.equal(opensWithComment("/* Adds x. */\nselect 1;"), true);
  assert.equal(opensWithComment("select 1; -- adds x"), false);
  assert.equal(opensWithComment(""), false);
});

// ── Applied migrations are never edited (#2751) ─────────────────────────────

test("executableSql drops comments and whitespace, and keeps literals and quoted names", () => {
  const sql = [
    "-- header",
    "create policy p on t   for select",
    "  using (a = 'x -- not a comment' and \"b--c\" = 'it''s /* not */ either'); /* block /* nested */ still */",
    "create function f() returns int language plpgsql as $$",
    "begin -- a body comment",
    "  return 1;",
    "end $$;",
  ].join("\n");
  assert.equal(
    executableSql(sql),
    "create policy p on t for select using (a = 'x -- not a comment' and \"b--c\" = 'it''s /* not */ either'); " +
      "create function f() returns int language plpgsql as $$begin return 1; end$$;",
  );
});

test("executableSql keeps whitespace inside literals, so a change there is an edit", () => {
  assert.notEqual(executableSql("select 'a  b';"), executableSql("select 'a b';"));
  assert.notEqual(executableSql("select E'a\\'  b';"), executableSql("select E'a\\' b';"));
  assert.equal(executableSql("select E'it\\'s -- kept';"), "select E'it\\'s -- kept';");
});

test("executableSql reads a function body as code and any other dollar quote as data", () => {
  const fn = (body) => `create function f() returns void language plpgsql as $fn$${body}$fn$;`;
  assert.equal(executableSql(fn("\nbegin\n  -- why\n  perform 1;\nend\n")), executableSql(fn("begin perform 1; end")));
  assert.notEqual(executableSql(fn("begin perform 'a  b'; end")), executableSql(fn("begin perform 'a b'; end")));
  // A quote in a body never hides the closing tag: the tag ends the body, as Postgres reads it.
  assert.equal(executableSql(fn("begin raise 'don''t'; end")), fn("begin raise 'don''t'; end"));
  assert.equal(executableSql("do $$ begin -- note\n perform 1; end $$;"), "do $$begin perform 1; end$$;");
  // Data keeps every byte: comment text, a format() template.
  const comment = "comment on table t is $$two  spaces -- and this$$;";
  assert.equal(executableSql(comment), comment);
  assert.equal(executableSql("execute format($p$select  1 -- x$p$);"), "execute format($p$select  1 -- x$p$);");
  // `$1` is a parameter, and `$` inside a name is part of the name.
  assert.equal(executableSql("select $1,  a$b$ from t;"), "select $1, a$b$ from t;");
});

test("executableSql normalizes every shipped migration to non-empty, stable SQL", () => {
  const dir = join(REPO_ROOT, "supabase", "migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql"))) {
    const once = executableSql(readFileSync(join(dir, file), "utf8"));
    assert.ok(once.length > 0, `${file} normalized to nothing`);
    assert.equal(executableSql(once), once, `${file} is not stable under a second pass`);
  }
});

test("executableEdits passes a comment-only edit and flags an executable one", () => {
  const before = "-- Old note.\ncreate table t (id int);\n";
  const commentOnly = { file: "supabase/migrations/20260101000000_a.sql", before, after: "-- New, longer note\n-- over two lines.\ncreate table t (id  int);\n" };
  const executable = { file: "supabase/migrations/20260101000001_b.sql", before, after: "-- Old note.\ncreate table t (id bigint);\n" };
  assert.deepEqual(executableEdits([commentOnly]), []);
  assert.deepEqual(executableEdits([commentOnly, executable]), [
    { file: executable.file, hash: executableSqlHash(executable.after) },
  ]);
});

test("changedVersions pairs by version, so a rename is judged and a removal is reported", () => {
  const entry = (file, blob) => [file.slice(20, 34), { file, blob }];
  const before = new Map([
    entry("supabase/migrations/20260101000000_a.sql", "1"),
    entry("supabase/migrations/20260101000001_b.sql", "2"),
    entry("supabase/migrations/20260101000002_c.sql", "3"),
    entry("supabase/migrations/20260101000003_d.sql", "4"),
  ]);
  const after = new Map([
    entry("supabase/migrations/20260101000000_a.sql", "1"),
    entry("supabase/migrations/20260101000001_b_renamed.sql", "2"),
    entry("supabase/migrations/20260101000002_c_renamed.sql", "9"),
    entry("supabase/migrations/20260101000009_new.sql", "8"),
  ]);
  assert.deepEqual(changedVersions(before, after), {
    changed: [{ before: before.get("20260101000002"), after: after.get("20260101000002") }],
    removed: ["supabase/migrations/20260101000003_d.sql"],
  });
});

test("an exception covers exactly the change it records, not a later edit", () => {
  const edit = { file: "supabase/migrations/20260101000001_b.sql", before: "select 1;", after: "select 2;" };
  const exception = { file: edit.file, sha256: executableSqlHash(edit.after), reason: "test" };
  assert.deepEqual(executableEdits([edit], [exception]), []);
  assert.equal(executableEdits([{ ...edit, after: "select 3;" }], [exception]).length, 1);
  assert.equal(executableEdits([{ ...edit, file: "supabase/migrations/20260101000002_c.sql" }], [exception]).length, 1);
  // A removal exception excuses the removal only, never an edit.
  const removal = { file: edit.file, removed: true, reason: "test" };
  assert.deepEqual(unexcusedRemovals([edit.file], [removal]), []);
  assert.deepEqual(unexcusedRemovals([edit.file], [exception]), [edit.file]);
  assert.equal(executableEdits([edit], [removal]).length, 1);
  for (const entry of EDITED_MIGRATION_EXCEPTIONS) {
    assert.match(entry.file, /^supabase\/migrations\/\d{14}_[a-z0-9_]+\.sql$/);
    assert.ok(entry.removed === true || /^[0-9a-f]{64}$/.test(entry.sha256 ?? ""), `${entry.file} needs a sha256 or removed: true`);
    assert.ok(typeof entry.reason === "string" && entry.reason.trim().length > 20, `${entry.file} needs a reason`);
  }
});

/** A fixed identity, so commit-tree works on a runner with no git config. */
const PROBE_IDENTITY = {
  GIT_AUTHOR_NAME: "migration-safety probe",
  GIT_AUTHOR_EMAIL: "probe@example.invalid",
  GIT_COMMITTER_NAME: "migration-safety probe",
  GIT_COMMITTER_EMAIL: "probe@example.invalid",
};

/**
 * A commit on top of HEAD with `changes` applied (`{ path: text }`, or
 * `{ path: null }` to delete), built in the object store through a throwaway
 * index, so neither the worktree nor any ref moves. The gate then diffs HEAD
 * against it, as CI diffs a PR.
 */
function syntheticCommit(changes) {
  const index = join(tmpdir(), `migration-safety-index-${process.pid}-${Math.random().toString(36).slice(2)}`);
  const env = { ...process.env, ...PROBE_IDENTITY, GIT_INDEX_FILE: index };
  const run = (args, input) => execFileSync("git", args, { cwd: REPO_ROOT, encoding: "utf8", env, input }).trim();
  try {
    run(["read-tree", "HEAD"]);
    for (const [path, text] of Object.entries(changes)) {
      if (text === null) {
        run(["update-index", "--force-remove", path]);
        continue;
      }
      const blob = run(["hash-object", "-w", "--stdin"], text);
      run(["update-index", "--add", "--cacheinfo", `100644,${blob},${path}`]);
    }
    const tree = run(["write-tree"]);
    return run(["commit-tree", tree, "-p", "HEAD", "-m", "migration-safety probe"]);
  } finally {
    rmSync(index, { force: true });
  }
}

test("the gate refuses an edit, rename-with-edit or removal of an applied migration, and a new file with no opening comment", () => {
  // The newest migration committed at HEAD, so a dirty worktree can't pick the file.
  const committed = execFileSync("git", ["ls-tree", "--name-only", "HEAD", "--", "supabase/migrations/"], { cwd: REPO_ROOT, encoding: "utf8" })
    .split("\n")
    .filter((f) => /\/\d{14}_[a-z0-9_]+\.sql$/.test(f))
    .sort();
  const applied = committed[committed.length - 1];
  const text = execFileSync("git", ["show", `HEAD:${applied}`], { cwd: REPO_ROOT, encoding: "utf8" });
  const gate = (changes) => {
    const head = syntheticCommit(changes);
    const result = spawnSync(process.execPath, [GATE, "--base", "HEAD", "--head", head], { cwd: REPO_ROOT, encoding: "utf8" });
    return { status: result.status, out: `${result.stdout}${result.stderr}` };
  };

  const executable = gate({ [applied]: `${text}\nselect 1;\n` });
  assert.equal(executable.status, 1, executable.out);
  assert.match(executable.out, /an applied migration's SQL was edited or removed/);
  assert.match(executable.out, new RegExp(`- edited: ${applied} \\(executable SQL sha256 [0-9a-f]{64}\\)`));

  const renamed = applied.replace(/\.sql$/, "_renamed.sql");
  const renamedEdit = gate({ [applied]: null, [renamed]: `${text}\nselect 1;\n` });
  assert.equal(renamedEdit.status, 1, renamedEdit.out);
  assert.match(renamedEdit.out, new RegExp(`- edited: ${renamed} `));

  const removed = gate({ [applied]: null });
  assert.equal(removed.status, 1, removed.out);
  assert.match(removed.out, new RegExp(`- removed: ${applied}`));

  const commentOnly = gate({ [applied]: `-- A note added after it shipped.\n${text}` });
  assert.equal(commentOnly.status, 0, commentOnly.out);

  // The gate's other checks read the worktree, which the probe commit never touches.
  const added = gate({ [applied]: text, "supabase/migrations/29991231000000_probe.sql": "-- A probe.\nselect 1;\n" });
  assert.equal(added.status, 0, added.out);

  const bare = gate({ "supabase/migrations/29991231000000_probe.sql": "select 1;\n" });
  assert.equal(bare.status, 1, bare.out);
  assert.match(bare.out, /a new migration has no opening comment/);
});
