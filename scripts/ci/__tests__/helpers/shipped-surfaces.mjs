// The files whose copy reaches a person, by surface, for the wording checks
// (frapp-naming, broad-audience). One walk, so a new app or a skipped folder
// is changed once.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

const SKIP = new Set([
  "node_modules",
  "dist",
  ".next",
  ".turbo",
  ".expo",
  "coverage",
  "tests",
  "public",
]);
// The top-level `ios` and `android` are gitignored prebuild output.
const SKIP_PATHS = new Set(["apps/mobile/ios", "apps/mobile/android"]);

function walk(rel, ext, out = []) {
  for (const entry of readdirSync(join(REPO_ROOT, rel), {
    withFileTypes: true,
  })) {
    if (entry.name.startsWith(".")) continue;
    const child = `${rel}/${entry.name}`;
    if (entry.isDirectory()) {
      if (!SKIP.has(entry.name) && !SKIP_PATHS.has(child))
        walk(child, ext, out);
    } else if (
      entry.isFile() &&
      ext.test(entry.name) &&
      !/\.(?:spec|test)\.|\.d\.ts$/.test(entry.name)
    ) {
      out.push(child);
    }
  }
  return out;
}

const packageSources = () =>
  readdirSync(join(REPO_ROOT, "packages"), { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        existsSync(join(REPO_ROOT, "packages", entry.name, "src")),
    )
    .map((entry) => `packages/${entry.name}/src`);

/** `floor`: fewer files than this means the walk is broken, not clean. */
export const SURFACES = [
  {
    surface: "phone",
    roots: ["apps/mobile"],
    ext: /\.(?:json|js|ts|tsx)$/,
    floor: 200,
  },
  {
    surface: "API",
    roots: ["apps/api/src"],
    extra: ["apps/api/openapi.json"],
    ext: /\.ts$/,
    floor: 200,
  },
  {
    surface: "web",
    roots: ["apps/web", ...packageSources()],
    ext: /\.(?:json|js|mjs|ts|tsx)$/,
    floor: 200,
  },
  {
    surface: "landing",
    roots: ["apps/landing"],
    ext: /\.(?:ts|tsx)$/,
    floor: 10,
  },
  // The desktop app is the web app in a window: its menus, tray and notices.
  {
    surface: "desktop",
    roots: ["apps/desktop/src"],
    ext: /\.ts$/,
    floor: 10,
  },
  { surface: "help pages", roots: ["help"], ext: /\.mdx$/, floor: 10 },
  {
    surface: "What's new lines",
    roots: ["packages/validation/release-notes"],
    ext: /(?<!README)\.md$/,
    floor: 0,
  },
];

/** Every file of one surface, with its source. Throws when the walk reads too few. */
export function surfaceFiles(row) {
  const rels = [
    ...row.roots.flatMap((root) => walk(root, row.ext)),
    ...(row.extra ?? []),
  ];
  if (rels.length < row.floor)
    throw new Error(`the ${row.surface} walk read only ${rels.length} files`);
  return rels.map((rel) => ({
    rel,
    source: readFileSync(join(REPO_ROOT, rel), "utf8"),
  }));
}
