#!/usr/bin/env node
// Counts how many ways the code does each concern in `spec/engineering.md`
// § How Frapp is built, so drift (a count that rises) shows up as a number,
// not a feeling (#7760). The page holds the rules; this holds the counts.
//
// It reads files and counts regex matches, nothing else: a measurement, never
// a gate. It never decides which way is right; the guide does.
//
//   npm run count:conventions            markdown table
//   npm run count:conventions -- --json  one JSON object, for a job to store
//
// A site is one file that matches, specs and tests excluded. Scopes:
//   new  apps/web/frapp + apps/mobile/frapp (the new tree, #6440)
//   leg  the rest of apps/web and apps/mobile (legacy UI, frozen)
//   api  apps/api/src
//   pkg  packages/*/src
//   con  apps/console/src
// A metric lists only the scopes it means; the others print as "-".

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** The domain error classes (#7760), read off their module so a new one is counted. */
const DOMAIN_ERROR_CLASSES = [
  ...readFileSync(path.join(ROOT, "apps/api/src/domain/errors/domain-error.ts"), "utf8").matchAll(
    /^export class (\w+) extends (?:DomainError|Error)\b/gm,
  ),
].map((m) => m[1]);

const SKIP_DIRS = new Set([
  "node_modules",
  ".next",
  "dist",
  "build",
  ".expo",
  ".turbo",
  "coverage",
  "__snapshots__",
]);
const SOURCE = /\.(ts|tsx|mts|cts)$/;
const TEST =
  /(\.spec\.|\.test\.|\.e2e-spec\.|\.integration-spec\.|\/test\/|\/__tests__\/|\/e2e\/|\.d\.ts$)/;

function walk(dir, out = []) {
  // A missing directory throws: a scope that moved must fail loudly, never
  // read as a count that fell to 0, which would look like convergence.
  const entries = readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    if (SKIP_DIRS.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (SOURCE.test(e.name)) out.push(p);
  }
  return out;
}

/** The source with block and line comments blanked, so a pattern named in a comment is not a site. */
function code(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

function rel(p) {
  return path.relative(ROOT, p).split(path.sep).join("/");
}

/** Every source file, non-test, with its scope. */
function corpus() {
  const files = [];
  const add = (dir, scopeOf) => {
    for (const f of walk(path.join(ROOT, dir))) {
      const r = rel(f);
      if (TEST.test(r)) continue;
      const scope = scopeOf(r);
      if (scope) files.push({ path: r, scope, text: code(readFileSync(f, "utf8")) });
    }
  };
  const ui = (r) =>
    /^apps\/(web|mobile)\/frapp\//.test(r) ? "new" : "leg";
  add("apps/web", ui);
  add("apps/mobile", ui);
  add("apps/api/src", () => "api");
  add("apps/console/src", () => "con");
  for (const pkg of readdirSync(path.join(ROOT, "packages"), { withFileTypes: true })) {
    if (!pkg.isDirectory()) continue;
    if (!existsSync(path.join(ROOT, "packages", pkg.name, "src"))) continue;
    add(`packages/${pkg.name}/src`, () => "pkg");
  }
  return files;
}

const SCOPES = ["new", "leg", "api", "pkg", "con"];
const ALL = SCOPES;
const UI = ["new", "leg", "con"];

// Each metric: the concern's number in the guide, a label, the regex a file
// must match, and the scopes it is counted in. `extra` narrows the files
// further (a path test). `occurrences: true` counts matches, not files.
const METRICS = [
  // 1 Client reads and caching
  [1, "imports @repo/hooks", /from ["']@repo\/hooks/, UI],
  [1, "TanStack useQuery/useMutation called in app code", /\buse(Query|Queries|InfiniteQuery|SuspenseQuery|SuspenseInfiniteQuery|Mutation)\s*[<(]/, UI],
  [1, "api-sdk client.GET/POST in app code", /\bclient\.(GET|POST|PATCH|PUT|DELETE)\(/, UI],
  [1, "query keys from createChapterQueryKeys", /createChapterQueryKeys\(/, ["pkg"]],
  [1, "inline queryKey: [ arrays (packages/hooks, apps)", /queryKey:\s*\[/, ["pkg", "new", "leg"], (r) => !r.startsWith("packages/") || r.startsWith("packages/hooks/")],
  [1, "invalidateQueries after a write", /\.invalidateQueries\(/, ["pkg", "new", "leg"]],
  [1, "setQueryData after a write", /\.setQueryData\(/, ["pkg", "new", "leg"]],
  // 2 Server reads and repositories
  [2, "repository classes", /class \w+Repository\b/, ["api"]],
  // A table name is a lowercase literal: Buffer.from(`...`) and Uint8Array.from('eXIf', ...) are not.
  [2, ".from('table') outside a repository", /\.from\(\s*["'`][a-z_]+["'`]\s*\)/, ["api"], (r) => !/repositor/.test(r) && !/-check\.ts$/.test(r)],
  [2, ".rpc( in a repository", /\.rpc\(/, ["api"], (r) => /repositor/.test(r)],
  [2, "raw pg Pool", /from ["']pg["']/, ["api"]],
  // 3 Errors and result shapes
  [3, "throws a Nest HTTP exception", /throw new \w+Exception\(/, ["api"]],
  [3, "Nest HTTP exception throws in application/ (occurrences)", /throw new \w+Exception\(/g, ["api"], (r) => /\/application\//.test(r), true],
  [3, "throws a bare Error (services, interface)", /throw new Error\(/, ["api"], (r) => /\/(application|interface)\//.test(r)],
  [3, "bare Error throws (occurrences)", /throw new Error\(/g, ["api"], (r) => /\/(application|interface)\//.test(r), true],
  [3, "throws a bare Error (anywhere in the API)", /throw new Error\(/, ["api"]],
  [3, "throws a domain error or ServerError (#7760)", new RegExp(`throw new (${DOMAIN_ERROR_CLASSES.join("|")})\\(`), ["api"]],
  [3, "custom Error classes", /class \w+ extends Error\b/, ["api", "pkg"]],
  // 4 Access checks
  [4, "controllers", /@Controller\(/, ["api"]],
  [4, "controllers with @UseGuards", /@UseGuards\(/, ["api"], (r) => /controllers\//.test(r)],
  [4, "@RequirePermissions uses (occurrences)", /@RequirePermissions\(/g, ["api"], null, true],
  // 5 Input validation and DTOs
  [5, "DTO files", /./, ["api"], (r) => /\.dto\.ts$/.test(r)],
  [5, "DTO files using class-validator", /from ["']class-validator["']/, ["api"], (r) => /\.dto\.ts$/.test(r)],
  [5, "DTO files importing @repo/validation", /from ["']@repo\/validation/, ["api"], (r) => /\.dto\.ts$/.test(r)],
  [5, "zod in API request input", /from ["']zod["']/, ["api"], (r) => /\/interface\//.test(r)],
  // 6 Realtime
  // Supabase clients only: Discord's Routes.channel( and resolver.channel( are not Realtime.
  [6, "opens a Supabase channel", /\b(supabase|client)\.channel\(/, ["new", "leg", "pkg", "api"]],
  [6, "useRealtimeTable", /useRealtimeTable\(/, ["new", "leg"]],
  [6, "chat-core attachTopicChannel / chatRealtime", /\b(attachTopicChannel|chatRealtime)\b/, ["new", "leg", "pkg"]],
  [6, "polls with refetchInterval", /refetchInterval/, ["new", "leg", "pkg"]],
  // 7 Forms
  [7, "react-hook-form", /from ["']react-hook-form["']/, UI],
  [7, "zod in app code", /from ["']zod["']/, UI],
  [7, "hand-written validateX() helpers", /function validate[A-Z]\w*\(/, ["new", "leg"]],
  // 8 Client state
  [8, "createContext", /\bcreateContext\s*[<(]/, ["new", "leg"]],
  [8, "useSyncExternalStore", /\buseSyncExternalStore\s*[<(]/, ["new", "leg", "pkg"]],
  [8, "zustand", /from ["']zustand/, ["new", "leg"]],
  [8, "localStorage", /\blocalStorage\./, ["new", "leg"]],
  [8, "AsyncStorage", /AsyncStorage/, ["new", "leg"]],
  [8, "SecureStore", /expo-secure-store/, ["new", "leg"]],
  // 9 File layout and naming
  [9, "files not kebab-case", null, ALL, (r) => !/^[a-z0-9.\-[\]()+@_]+$/.test(path.posix.basename(r).replace(SOURCE, ""))],
  [9, "default exports", /^export default /m, ["new", "api", "pkg"]],
  [9, "barrel index.ts files", null, ["new", "leg", "pkg"], (r) => /\/index\.tsx?$/.test(r)],
  // 10 Tests (counted separately below, specs are the subject)
  // 11 Background jobs
  [11, "@ReportedCron handlers (occurrences)", /@ReportedCron\(/g, ["api"], null, true],
  [11, "bare @Cron(", /@Cron\(/, ["api"], (r) => !/reported-cron/.test(r)],
  [11, "setInterval", /\bsetInterval\(/, ["api", "con"]],
  // 12 Logging and tracing
  [12, "Nest Logger", /new Logger\(/, ["api"]],
  [12, "reportCaughtFailure", /reportCaughtFailure\(/, ["api"]],
  [12, "console.*", /\bconsole\.(log|warn|error|info|debug)\(/, ALL],
];

function countSpecs() {
  const dirs = {
    new: ["apps/web/frapp", "apps/mobile/frapp"],
    leg: ["apps/web", "apps/mobile"],
    api: ["apps/api/src", "apps/api/test"],
    pkg: ["packages"],
    con: ["apps/console"],
  };
  const out = {};
  for (const [scope, list] of Object.entries(dirs)) {
    let n = 0;
    for (const d of list) {
      for (const f of walk(path.join(ROOT, d))) {
        const r = rel(f);
        if (!/\.(spec|test|e2e-spec)\.tsx?$/.test(r)) continue;
        if (scope === "leg" && /\/frapp\//.test(r)) continue;
        n++;
      }
    }
    out[scope] = n;
  }
  return out;
}

/** A stable id per metric, so a job that stores the counts can compare runs. */
function idOf(concern, label) {
  return `${concern}.${label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
}

function run() {
  const files = corpus();
  const rows = METRICS.map(([concern, label, re, scopes, extra, occurrences]) => {
    const counts = {};
    for (const s of SCOPES) counts[s] = null;
    for (const s of scopes) counts[s] = 0;
    for (const f of files) {
      if (!scopes.includes(f.scope)) continue;
      if (extra && !extra(f.path)) continue;
      if (!re) {
        counts[f.scope]++;
        continue;
      }
      if (occurrences) {
        counts[f.scope] += (f.text.match(re) ?? []).length;
      } else if (re.test(f.text)) {
        counts[f.scope]++;
      }
    }
    return { id: idOf(concern, label), concern, label, counts, unit: occurrences ? "occurrences" : "files" };
  });
  rows.push({ id: idOf(10, "spec files"), concern: 10, label: "spec files", counts: countSpecs(), unit: "files" });
  rows.sort((a, b) => a.concern - b.concern);
  return rows;
}

const rows = run();
if (process.argv.includes("--json")) {
  process.stdout.write(
    JSON.stringify({ measured_at: new Date().toISOString(), rows }, null, 2) + "\n",
  );
} else {
  const cell = (v) => (v === null ? "-" : String(v));
  console.log("| # | Metric | new | leg | api | pkg | con |");
  console.log("|---|---|---|---|---|---|---|");
  for (const r of rows) {
    console.log(
      `| ${r.concern} | ${r.label} | ${SCOPES.map((s) => cell(r.counts[s])).join(" | ")} |`,
    );
  }
}
