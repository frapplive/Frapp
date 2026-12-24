// What ci.yml's `changes` filters list, and what app and package sources read
// from disk, for the tests that pin one against the other:
// app-filter-coverage.test.mjs (`mobile_reads`, `api_reads`) and
// docs-only-skip.test.mjs (`docs_reads`).

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { WORKFLOW_DIR, workflowSteps } from "./workflow-yaml.mjs";

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
export const CI = join(WORKFLOW_DIR, "ci.yml");

const SKIP_DIRS = new Set(["node_modules", "dist", ".expo", ".next", ".turbo", "ios", "android", "coverage"]);
const SOURCE = /\.(?:[cm]?[jt]sx?|json)$/;

/** The body of the `changes` job step with this `id:`. */
export function changesStep(id) {
  const step = workflowSteps(CI).find((s) => s.jobId === "changes" && new RegExp(`^\\s+id: ${id}$`, "m").test(s.body));
  assert.ok(step, `ci.yml's changes job has no step with id ${id}`);
  return step.body;
}

/**
 * The patterns under `name:` in a paths-filter step's `filters: |` block. A list
 * named `x: &x` can open another as `- *x`, which paths-filter flattens.
 */
export function filterList(body, name) {
  const lines = body.split("\n");
  const at = lines.findIndex((l) => new RegExp(`^\\s+${name}:(?: &${name})?\\s*$`).test(l));
  assert.notEqual(at, -1, `no ${name} filter`);
  const indent = lines[at].match(/^\s*/)[0].length;
  const out = [];
  for (const line of lines.slice(at + 1)) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    if (line.match(/^\s*/)[0].length <= indent) break;
    const alias = line.match(/^\s*- \*(\w+)\s*$/);
    if (alias) {
      assert.ok(body.includes(`${alias[1]}: &${alias[1]}\n`), `${name}: no list is named &${alias[1]}`);
      out.push(...filterList(body, alias[1]));
      continue;
    }
    const m = line.match(/^\s*-\s*'([^']+)'\s*$/);
    assert.ok(m, `${name}: unreadable entry ${JSON.stringify(line)}`);
    out.push(m[1]);
  }
  return out;
}

/** Every source file under `dir` (repo-relative), build output skipped. */
export function sourceFiles(dir) {
  const out = [];
  for (const entry of readdirSync(join(REPO, dir), { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...sourceFiles(path));
    else if (SOURCE.test(entry.name)) out.push(path);
  }
  return out;
}

/**
 * Every repo path `file` names by a quoted `../` literal, resolved from its own
 * directory. A template literal may lead with one interpolation, as in
 * `${__dirname}/../spec/…`, which is how a spec built from `__dirname` or
 * `import.meta.dirname` reads beside itself.
 */
export function relativeReads(file, text) {
  const from = dirname(join(REPO, file));
  return [...text.matchAll(/["'`](?:\$\{[^}`]*\}\/)?((?:\.\.\/)+[^"'`\s$]*)["'`]/g)].map((m) =>
    relative(REPO, resolve(from, m[1])).split(sep).join("/"),
  );
}

const TOP = String.raw`(?:\.claude|\.github|apps|docs|help|packages|scripts|spec|supabase)`;

/**
 * Every repo path `text` names from the root, as a file to read: a plain-quoted
 * `"packages/…"`, a template that joins one onto a root (`${ROOT}/scripts/…`), or
 * the segments of a `join(ROOT, "scripts", "pglite")`. A backticked `spec/…` is how
 * prose cites a file, and `${SITE_URL}/help/…` is a web address, so neither is one.
 */
export function rootReads(text) {
  const body = code(text);
  const out = [...body.matchAll(new RegExp(`(?:["']|\`\\$\\{(?!\\w*URL\\})\\w+\\}/)(${TOP}/[^"'\`\\s$]*)["'\`]`, "g"))].map((m) => m[1]);
  for (const m of body.matchAll(/,((?:\s*["'][\w./-]+["']\s*,?)+)\s*\)/g)) {
    const path = [...m[1].matchAll(/["']([\w./-]+)["']/g)].map((segment) => segment[1]).join("/");
    if (new RegExp(`^${TOP}(?:/|$)`).test(path)) out.push(path);
  }
  return [...new Set(out)];
}

const isFile = (path) => existsSync(join(REPO, path)) && statSync(join(REPO, path)).isFile();
const scriptsOf = (dir) => JSON.parse(readFileSync(join(REPO, dir, "package.json"), "utf8")).scripts ?? {};

/** `text` without its comment lines, so a script that is only talked about is not one that runs. */
const code = (text) =>
  text
    .split("\n")
    .filter((line) => !/^\s*(?:#|\/\/|\*|\/\*)/.test(line))
    .join("\n");

/**
 * Every repo file that running `text` runs or loads: a workflow step, a shell
 * script or a module. It follows a `scripts/…` path, an npm script (its own and
 * its `pre` one), a local action, a quoted path from the root, and a relative path
 * or import. `from` is the file
 * `text` came from, or the root. Specs, app sources and workflows are not followed: what
 * they read is `relativeReads`' and `rootReads`' to find.
 */
export function filesRun(text, from = "", seen = new Set()) {
  const found = new Set();
  const body = code(text);
  const add = (path) => {
    if (!isFile(path) || seen.has(path)) return;
    seen.add(path);
    found.add(path);
    if (/^(?:apps\/[^/]+\/(?:src|app|lib|frapp|tests?)|\.github\/workflows)\//.test(path) || !/\.(?:[cm]?js|ts|sh|yml)$/.test(path)) return;
    for (const inner of filesRun(readFileSync(join(REPO, path), "utf8"), path, seen)) found.add(inner);
  };
  for (const m of body.matchAll(/(?<![\w./-])(?:\.\/)?((?:scripts|\.github\/actions)\/[\w./-]+)/g)) {
    add(m[1]);
    add(`${m[1]}/action.yml`);
  }
  for (const path of rootReads(text)) add(path);
  for (const path of relativeReads(from || "package.json", body)) add(path);
  for (const m of body.matchAll(/["'`]\.\/([\w./-]+)["'`]/g)) add(join(dirname(from || "package.json"), m[1]));
  for (const m of body.matchAll(/npm (?:run |-s run |run -s )?(?:-s )?([\w:.-]+)((?: -w \S+| --workspace[= ]\S+)?)/g)) {
    const dir = /(?:apps|packages)\/[\w-]+/.exec(m[2])?.[0] ?? ".";
    if (!existsSync(join(REPO, dir, "package.json"))) continue;
    const scripts = scriptsOf(dir);
    for (const name of [`pre${m[1]}`, m[1]]) {
      const key = `${dir}#${name}`;
      if (!Object.hasOwn(scripts, name) || seen.has(key)) continue;
      seen.add(key);
      for (const inner of filesRun(scripts[name], dir === "." ? "" : `${dir}/package.json`, seen)) found.add(inner);
    }
  }
  return [...found].sort();
}
