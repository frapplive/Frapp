// What a pull request's migrations change in the functions they redefine.
//
// A migration redefines a function by writing the whole of it out again, so a
// reader can't see which lines are new and which were dropped. The body it was
// copied from can also be one version behind: two branches each start from
// version 1, the second to merge is renumbered after the first, and version 2's
// change is gone with every check green. That is how the withdraw link lost the
// fix #8805 gave it.
//
// For each migration the change introduces, `run.mjs`:
//   - prints the redefined function as a diff against the version before it, in
//     the log and the job's summary;
//   - fails when the new version takes back most of what the version before it
//     changed. Where that is meant, the migration says so in a comment:
//     `-- replaces on purpose: <function>`.
//
// Measured on the 466 migrations up to 2027-01-01: 122 redefinitions of a
// function already redefined once, 5 of them over the line, one of which was the
// lost fix and four meant.

import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** The share of the last change a redefinition may take back before it has to say so. */
export const UNDONE_LIMIT = 0.6;

/** Every `public` function's definition, by name; overloads joined. */
export async function functionDefinitions(db) {
  const { rows } = await db.query(
    `select p.proname as name, pg_get_functiondef(p.oid) as body
       from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.prokind in ('f', 'p')
        and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
      order by p.proname, p.oid::regprocedure::text`,
  );
  const all = new Map();
  for (const { name, body } of rows)
    all.set(name, all.has(name) ? `${all.get(name)}\n${body}` : body);
  return all;
}

/** The lines that do something: no comments, no spacing, nothing as short as `end`. */
function codeLines(body) {
  return new Set(
    body
      .replace(/--[^\n]*/g, "")
      .split("\n")
      .map((line) => line.replace(/\s+/g, " ").trim().toLowerCase())
      .filter((line) => line.length > 4),
  );
}

/**
 * How much of the change from `older` to `previous` the version `next` takes
 * back: the lines that change added and `next` lacks, and the lines it removed
 * and `next` has again.
 */
export function takenBack(older, previous, next) {
  const [a, b, c] = [older, previous, next].map(codeLines);
  const added = [...b].filter((line) => !a.has(line));
  const removed = [...a].filter((line) => !b.has(line));
  const lost = added.filter((line) => !c.has(line));
  const back = removed.filter((line) => c.has(line));
  const changed = added.length + removed.length;
  return {
    lost,
    back,
    share: changed === 0 ? 0 : (lost.length + back.length) / changed,
  };
}

/** Whether the migration says it means to replace what `name` last became. */
export function saysOnPurpose(sql, name) {
  return [...sql.matchAll(/^\s*--\s*replaces on purpose:\s*(.+)$/gim)].some(
    ([, names]) => names.split(/[\s,]+/).includes(name),
  );
}

/** The migrations in `files` that `base` doesn't have. */
export function introducedMigrations(files, base, cwd) {
  const onBase = new Set(
    execFileSync(
      "git",
      ["ls-tree", "--name-only", base, "supabase/migrations/"],
      { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    )
      .split("\n")
      .map((path) => path.split("/").at(-1)),
  );
  return new Set(files.filter((file) => !onBase.has(file)));
}

/** A unified diff of two bodies, or "" when they are the same. */
export function bodyDiff(before, after) {
  const dir = mkdtempSync(join(tmpdir(), "function-diff-"));
  try {
    writeFileSync(join(dir, "before"), `${before.trim()}\n`);
    writeFileSync(join(dir, "after"), `${after.trim()}\n`);
    const { stdout } = spawnSync(
      "git",
      ["diff", "--no-index", "--no-color", "-U3", "before", "after"],
      { cwd: dir, encoding: "utf8" },
    );
    const start = stdout.indexOf("@@");
    return start === -1 ? "" : stdout.slice(start).trimEnd();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Reads the functions after each migration and keeps, for those in
 * `introduced`, what each redefinition changed.
 */
export function functionWatch(db, introduced) {
  /** name → its versions so far, oldest first: `{ file, body }`. */
  const versions = new Map();
  const changes = [];
  return {
    changes,
    async after(file, sql) {
      if (introduced.size === 0 || !/\bfunction\b|\bprocedure\b/i.test(sql))
        return;
      for (const [name, body] of await functionDefinitions(db)) {
        const past = versions.get(name) ?? [];
        const previous = past.at(-1);
        if (previous?.body === body) continue;
        versions.set(name, [...past, { file, body }]);
        if (!introduced.has(file) || !previous) continue;
        const older = past.at(-2);
        const undone =
          older && takenBack(older.body, previous.body, body);
        changes.push({
          file,
          name,
          previous: previous.file,
          diff: bodyDiff(previous.body, body),
          undoes:
            undone &&
            undone.share >= UNDONE_LIMIT &&
            !saysOnPurpose(sql, name)
              ? undone
              : null,
        });
      }
    },
  };
}

/** Prints the changes, and answers how many take back the last one unsaid. */
export function reportFunctionChanges(changes, env = process.env) {
  console.log("\n=== Functions this change redefines ===");
  if (changes.length === 0) console.log("None.");
  const summary = [];
  for (const { file, name, previous, diff, undoes } of changes) {
    console.log(`\n${name} in ${file}, against ${previous}\n${diff}`);
    summary.push(
      `<details${undoes ? " open" : ""}><summary><code>${name}</code> in <code>${file}</code>, against <code>${previous}</code></summary>\n\n\`\`\`\`diff\n${diff}\n\`\`\`\`\n</details>\n`,
    );
    if (!undoes) continue;
    const lines = [
      ...undoes.lost.map((line) => `  gone:  ${line}`),
      ...undoes.back.map((line) => `  back:  ${line}`),
    ];
    const say =
      `${name} in ${file} takes back most of what ${previous} changed. ` +
      `It was probably copied from the version before that one: start again from ${previous}. ` +
      `If it is meant, add "-- replaces on purpose: ${name}" to the migration.`;
    console.error(`\nUNDOES  ${say}\n${lines.join("\n")}`);
    if (env.GITHUB_ACTIONS)
      console.log(`::error file=supabase/migrations/${file}::${say}`);
    summary.push(`**${say}**\n`);
  }
  if (env.GITHUB_STEP_SUMMARY && summary.length > 0)
    appendFileSync(
      env.GITHUB_STEP_SUMMARY,
      `### Functions this change redefines\n\n${summary.join("\n")}\n`,
    );
  return changes.filter((change) => change.undoes).length;
}
