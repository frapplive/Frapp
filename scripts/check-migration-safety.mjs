#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { basename, join } from "node:path";
import { executableSql } from "./ci/lib/executable-sql.mjs";
import { isInvokedDirectly } from "./ci/lib/invoked-directly.mjs";

// Resolved from this file, never `process.cwd()`. Every path this gate reasons
// about is repo-root-relative — `git diff --name-only` emits them that way, and
// the migrations live at a fixed place in the tree — so anchoring on the cwd
// only creates a second root for the same question. Run from a subdirectory the
// cwd form died with ENOENT on `supabase/migrations`, which reads as a broken
// checkout rather than "you are standing in the wrong folder".
const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));

const MIGRATIONS_DIR = join(REPO_ROOT, "supabase", "migrations");
const MIGRATION_FILENAME = /^\d{14}_[a-z0-9_]+\.sql$/;

function getArg(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return undefined;
  const value = process.argv[index + 1];
  if (value === undefined || value.startsWith("-")) {
    console.error(`Error: flag ${name} requires a value.`);
    process.exit(2);
  }
  return value;
}

function readMigrationFilenames() {
  return readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith(".sql"))
    .sort();
}

function validateMigrationFiles(migrationFiles) {
  const invalid = migrationFiles.filter((file) => !MIGRATION_FILENAME.test(file));
  if (invalid.length > 0) {
    console.error("Migration safety check failed: invalid migration filename(s).");
    for (const file of invalid) {
      console.error(`- ${file}`);
    }
    console.error(
      "Expected format: 14-digit timestamp prefix + snake_case name (e.g. 20260304120000_add_users.sql).",
    );
    process.exit(1);
  }

  // Two migrations sharing the same 14-digit version prefix collide in
  // Supabase's `schema_migrations` (its primary key is the version): applying
  // the second raises a duplicate-key error, breaking `supabase start` /
  // `db reset` on a fresh DB and skipping the second file on an
  // already-migrated DB. Dedupe on the version prefix, not the full filename
  // (filenames are unique on disk, so the old filename check could never fire).
  // This is exactly the #634/#635 collision (FRA-288).
  const versions = migrationFiles.map((file) => file.slice(0, 14));
  const duplicateVersions = [
    ...new Set(
      versions.filter((version, index) => versions.indexOf(version) !== index),
    ),
  ];
  if (duplicateVersions.length > 0) {
    console.error(
      "Migration safety check failed: duplicate migration version prefix(es).",
    );
    for (const version of duplicateVersions) {
      const colliders = migrationFiles.filter((file) =>
        file.startsWith(`${version}_`),
      );
      console.error(`- ${version}: ${colliders.join(", ")}`);
    }
    console.error(
      "Each migration needs a unique 14-digit version prefix; Supabase keys schema_migrations by it. " +
        "If the other one is on main, `npm run migration:renumber` moves yours after it.",
    );
    process.exit(1);
  }
}

/**
 * Applied migrations are never edited (#2751).
 *
 * `supabase db push` records each migration by its 14-digit version and skips
 * a version a hosted database already applied, so a change to a migration
 * already on `main` never reaches staging or production. Everything in CI
 * replays the files (PGlite, the change-topics spec, a fresh `db reset`), so
 * the change goes green while the hosted databases keep the old SQL: a renamed
 * topic or a changed policy fails silently there. The fix is always a NEW
 * migration.
 *
 * The check pairs the migrations at the merge base with the head's by version,
 * so a file renamed under the same version is judged like an edit:
 * - a version whose executable SQL changed fails. `executableSql` drops
 *   comments and collapses whitespace outside literals, so a comment fix to a
 *   shipped file passes (#1703, #1409);
 * - a version the head no longer has fails: every hosted database still holds
 *   its SQL, and a replay from empty would build a different schema.
 * A new version is not this check's concern.
 *
 * A reviewed exception goes in EDITED_MIGRATION_EXCEPTIONS, with why it is
 * safe: `{ file, sha256, reason }` for an edit, `file` being the head's path
 * and `sha256` the hash of its executable SQL as edited, so a later edit to
 * the same file is judged again; or `{ file, removed: true, reason }` for a
 * removal, `file` being the path at the merge base.
 */
export const EDITED_MIGRATION_EXCEPTIONS = Object.freeze([
  {
    file: "supabase/migrations/20261123183858_task_attachments.sql",
    removed: true,
    reason:
      "Renamed to 20261124034200 with the same SQL. #5923 merged 8 seconds after #5925's " +
      "20261123194106 (the #4795 race); staging applied 194106 first and db push then refused " +
      "183858, so Deploy staging stopped from 2026-11-24 03:34 UTC. Neither hosted database " +
      "had applied it at the rename (checked 2026-11-24).",
  },
  {
    file: "supabase/migrations/20261120214633_meeting_live_recordings.sql",
    removed: true,
    reason:
      "Renamed to 20261121173300 with the same SQL. #5793 merged after #5785's " +
      "20261120220934 had reached staging, so db push refused 214633 and Deploy staging " +
      "stopped from 2026-11-21 00:06 UTC. Neither hosted database had applied it at the rename " +
      "(checked 2026-11-21).",
  },
  {
    file: "supabase/migrations/20261120215726_major_groups.sql",
    removed: true,
    reason:
      "Renamed to 20261121173330 with the same SQL. #5796 merged after #5785's " +
      "20261120220934 had reached staging, so db push refused 215726 and Deploy staging " +
      "stopped from 2026-11-21 00:06 UTC. Neither hosted database had applied it at the rename " +
      "(checked 2026-11-21).",
  },
  {
    file: "supabase/migrations/20261120000243_member_joined_via_invite.sql",
    removed: true,
    reason:
      "Renamed to 20261120030209 with the same SQL. #5711 merged 17 seconds after #5714's " +
      "20261120004849 (the #4795 race); staging applied 004849 first and db push then refused " +
      "000243. Neither hosted database had applied it at the rename (checked 2026-11-20).",
  },
  {
    file: "supabase/migrations/20261119210432_chat_messages_signup_form_cards_index.sql",
    removed: true,
    reason:
      "Renamed to 20261119222241 with the same SQL. #5660 merged after " +
      "20261119210457 had reached staging, so db push refused 210432 and Deploy staging " +
      "stopped. Neither hosted database had applied it at the rename (checked 2026-11-19).",
  },
  {
    file: "supabase/migrations/20261113130014_roles_name_not_blank.sql",
    removed: true,
    reason:
      "Renamed to 20261113145556 with the same SQL. It merged 52 seconds after " +
      "20261113132007, before either reached staging; staging applied 132007 first and " +
      "db push then refused 130014. Neither hosted database had applied it at the rename.",
  },
  {
    file: "supabase/migrations/20261113234732_chat_scheduled_messages.sql",
    removed: true,
    reason:
      "Renamed to 20261114055810 with the same SQL. #4972 merged 13 seconds after #4974's " +
      "20261114003341; staging applied 003341 first and db push then refused 234732 (#2835, " +
      "the #4795 race). Neither hosted database had applied it at the rename.",
  },
  {
    file: "supabase/migrations/20261114043300_self_assignable_roles.sql",
    removed: true,
    reason:
      "Renamed to 20261114171856 with the same SQL. #4991 merged at 15:43Z after #4986 and " +
      "#4989's 20261114144355/144356 had reached staging, so db push refused 043300 and every " +
      "Deploy staging run halted (the #4795 race). Neither hosted database had applied it at the rename.",
  },
  {
    file: "supabase/migrations/20261116143425_ai_corpus_chat_kind.sql",
    removed: true,
    reason:
      "Renamed to 20261116171551 with the same SQL. #5187 merged minutes after #5192's " +
      "20261116143520; staging applied 143520 first and db push then refused 143425, so every " +
      "Deploy staging run halted (the #4795 race). Neither hosted database had applied it at the rename.",
  },
  {
    file: "supabase/migrations/20261117162505_backwork_ai_fill_claim.sql",
    removed: true,
    reason:
      "Renamed to 20261117214944 with the same SQL. #5376 merged after #5372's 20261117164915 " +
      "had reached staging, so db push refused 162505 and every Deploy staging run halted " +
      "(the #4795 race). Neither hosted database had applied it at the rename.",
  },
  {
    file: "supabase/migrations/20261117162911_invites_emailed_by_creator_index.sql",
    removed: true,
    reason:
      "Renamed to 20261117214945 with the same SQL. #5382 merged after #5372's 20261117164915 " +
      "had reached staging, so db push refused 162911 with 162505 (the #4795 race). Neither " +
      "hosted database had applied it at the rename.",
  },
]);

// Lives in scripts/ci/lib so the deploy job's trusted copy of scripts/ci can
// use it (classify-migration-risk.mjs); re-exported for this file's callers.
export { executableSql };

/** sha256 of a file's executable SQL, as EDITED_MIGRATION_EXCEPTIONS records it. */
export function executableSqlHash(text) {
  return createHash("sha256").update(executableSql(text)).digest("hex");
}

/**
 * Pairs two migration listings (`Map<version, { file, blob }>`, as
 * `migrationTree` reads them) by version. `changed` holds each version whose
 * blob differs, `{ before, after }`; `removed` the merge base's path of each
 * version the head lacks.
 */
export function changedVersions(before, after) {
  const changed = [];
  const removed = [];
  for (const [version, old] of before) {
    const now = after.get(version);
    if (!now) removed.push(old.file);
    else if (now.blob !== old.blob) changed.push({ before: old, after: now });
  }
  return { changed, removed };
}

/**
 * The edits that break the rule. `edits` is `[{ file, before, after }]`, one
 * per changed version, `file` being the head's path. Returns the ones whose
 * executable SQL changed and that no exception covers, each `{ file, hash }`.
 */
export function executableEdits(edits, exceptions = EDITED_MIGRATION_EXCEPTIONS) {
  return edits
    .filter(({ before, after }) => executableSql(before) !== executableSql(after))
    .map(({ file, after }) => ({ file, hash: executableSqlHash(after) }))
    .filter(({ file, hash }) => !exceptions.some((e) => e.file === file && e.sha256 === hash));
}

/** The removals no `{ removed: true }` exception covers. */
export function unexcusedRemovals(removed, exceptions = EDITED_MIGRATION_EXCEPTIONS) {
  return removed.filter((file) => !exceptions.some((e) => e.removed === true && e.file === file));
}

/** `git` in the repo, with argv, never a shell: paths and refs reach it unquoted. */
function git(args, options = {}) {
  return execFileSync("git", args, {
    cwd: REPO_ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
    ...options,
  });
}

/** The merge base of `base` and `head`, fetching once if either is missing locally. */
function resolveMergeBase(base, head) {
  const attempt = () => {
    try {
      return git(["merge-base", base, head]).trim();
    } catch {
      return "";
    }
  };
  const found = attempt();
  if (found) return found;
  try {
    git(["fetch", "--no-tags", "--depth=500", "origin", base, head], { stdio: "ignore" });
  } catch {
    // Best effort: fall through to the failure below.
  }
  const fetched = attempt();
  if (fetched) return fetched;
  throw new Error(
    `Unable to find the merge base of base=${base} head=${head}, so applied migrations ` +
      "cannot be checked for edits. Fetch more history (checkout fetch-depth 0).",
  );
}

/** The top-level migration files in `rev`'s tree, by version: `Map<version, { file, blob }>`. */
function migrationTree(rev) {
  const entries = new Map();
  for (const line of git(["ls-tree", rev, "--", "supabase/migrations/"]).split("\n")) {
    const match = /^\d+ blob ([0-9a-f]+)\t(.+)$/.exec(line);
    if (!match || !MIGRATION_FILENAME.test(basename(match[2]))) continue;
    entries.set(basename(match[2]).slice(0, 14), { file: match[2], blob: match[1] });
  }
  return entries;
}

function validateNoAppliedEdits(base, head) {
  if (!base || !head) {
    const missing = [!base && "--base", !head && "--head"].filter(Boolean).join(" and ");
    console.log(
      `Migration safety check: ${missing} not given, skipping the applied-migration edit check ` +
        "(cannot tell which migrations were already on the base without a commit range).",
    );
    return;
  }
  const { changed, removed } = changedVersions(migrationTree(resolveMergeBase(base, head)), migrationTree(head));
  const edits = executableEdits(
    changed.map(({ before, after }) => ({
      file: after.file,
      before: git(["cat-file", "blob", before.blob]),
      after: git(["cat-file", "blob", after.blob]),
    })),
  );
  const removals = unexcusedRemovals(removed);
  if (edits.length === 0 && removals.length === 0) return;
  console.error("Migration safety check failed: an applied migration's SQL was edited or removed.");
  for (const { file, hash } of edits) console.error(`- edited: ${file} (executable SQL sha256 ${hash})`);
  for (const file of removals) console.error(`- removed: ${file}`);
  console.error(
    "\n`supabase db push` skips a version a hosted database already applied, so this change\n" +
      "would never reach staging or production, while every replay in CI runs it.\n" +
      "Put the change in a NEW migration instead, and restore the file. A comment-only\n" +
      "edit passes. If the change is safe and you mean it (say, a fix to a file no hosted\n" +
      "database has applied), add an entry with the reason to EDITED_MIGRATION_EXCEPTIONS\n" +
      "in scripts/check-migration-safety.mjs: `{ file, sha256, reason }` for an edit, with\n" +
      "the sha256 above, or `{ file, removed: true, reason }` for a removal (#2751).",
  );
  process.exit(1);
}

/**
 * A new migration opens with a comment saying what it does and how to undo it
 * (Paul, 2026-12-18, #8253 item 3). That replaced a ledger page per migration
 * and a whole-tree coverage ratchet over two shared runbooks: paperwork the
 * gate could count but not judge. What a promoter needs is next to the SQL:
 * `npm run migration:new` writes the comment, and this only checks a new file
 * starts with one. Shared procedure stays in docs/ops/database/promotion.md
 * and docs/ops/db-rollback-playbook.md; the per-migration pages already
 * written stay as history.
 */
export function opensWithComment(text) {
  const first = text.split(/\r?\n/).find((line) => line.trim() !== "");
  return first !== undefined && /^\s*(--|\/\*)/.test(first);
}

function validateNewMigrationNotes(base, head) {
  if (!base || !head) return;
  const before = migrationTree(resolveMergeBase(base, head));
  const bare = [...migrationTree(head)]
    .filter(([version]) => !before.has(version))
    .filter(([, { blob }]) => !opensWithComment(git(["cat-file", "blob", blob])))
    .map(([, { file }]) => file);
  if (bare.length === 0) return;
  console.error("Migration safety check failed: a new migration has no opening comment.");
  for (const file of bare) console.error(`- ${file}`);
  console.error(
    "\nStart it with a `--` comment: what it changes, anything a promoter must know, and how to\n" +
      "undo it. `npm run migration:new` writes the template.",
  );
  process.exit(1);
}

function main() {
  try {
    const migrations = readMigrationFilenames();
    validateMigrationFiles(migrations);
    validateNoAppliedEdits(getArg("--base"), getArg("--head"));
    validateNewMigrationNotes(getArg("--base"), getArg("--head"));
    console.log("Migration safety check passed.");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Migration safety check failed: ${message}`);
    process.exit(1);
  }
}

// Import-safe: `main()` runs only as a CLI entry point, so the unit tests can
// import the predicates without executing the gate.
if (isInvokedDirectly(import.meta.url)) {
  main();
}
