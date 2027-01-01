// Which migrations there are: in the working tree, at a ref, and between the
// two. One reading for the order, drift and replay checks, the PGlite gate and
// the scripts that apply or restore a database.

import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";

const MIGRATION_FILENAME_PATTERN = /^(\d{14})_(.+)\.sql$/;

/**
 * Parses `20260809120000_chapter_document_folders.sql` into its version and
 * name. Returns null for anything that is not a versioned migration file, so a
 * stray README or a `.sql.bak` is ignored rather than reported as drift.
 */
export function parseMigrationFilename(file) {
  const match = MIGRATION_FILENAME_PATTERN.exec(file);
  if (!match) return null;
  return { version: match[1], name: match[2], file };
}

/** Every versioned migration in `supabase/migrations/`, sorted by version. */
export function readLocalMigrations(dir) {
  let entries = [];
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  return entries
    .map(parseMigrationFilename)
    .filter(Boolean)
    .sort((a, b) => a.version.localeCompare(b.version));
}

export function defaultGit(args) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

/**
 * The versioned migrations in the tree at `ref`, in ONE git call. The drift
 * gate's `readMigrationsAtRef` is the same query plus a per-file `git log` for
 * its grace window, which a caller that needs only `version` and `file` must
 * not pay for.
 */
export function readMigrationVersionsAtRef({ ref, runGit = defaultGit }) {
  const listing = runGit(["ls-tree", "-r", "--name-only", ref, "--", "supabase/migrations"]);
  return listing
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((path) => {
      const parsed = parseMigrationFilename(path.split("/").pop());
      return parsed ? { ...parsed, path } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.version.localeCompare(b.version));
}

/**
 * The migrations this change introduces: in `head`, absent from `base`.
 *
 * Keyed on VERSION rather than filename, so renaming a file to fix its ordering
 * reads as "the old version left, a new one arrived" — which is what it is, and
 * is what lets the fix turn its own check green.
 */
export function introducedMigrations({ head, base }) {
  const baseVersions = new Set(base.map((m) => m.version));
  return head.filter((m) => !baseVersions.has(m.version));
}

/** The mirror: versions the change REMOVES. A rename produces one of each. */
export function removedMigrations({ head, base }) {
  const headVersions = new Set(head.map((m) => m.version));
  return base.filter((m) => !headVersions.has(m.version));
}
