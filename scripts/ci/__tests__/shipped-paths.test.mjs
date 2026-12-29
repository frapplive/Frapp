import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { API_IMAGE_PATHS, FRONTEND_BUILD_PATHS, gitChangedPaths } from "../lib/shipped-paths.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

/**
 * The build-context sources of every `COPY` in apps/api/Dockerfile (not
 * `COPY --from=<stage>`, which copies between stages).
 */
function dockerfileCopySources() {
  const dockerfile = readFileSync(join(REPO_ROOT, "apps", "api", "Dockerfile"), "utf8");
  const sources = new Set();
  for (const line of dockerfile.split("\n")) {
    const match = line.match(/^\s*COPY\s+(?!--from=)(.+)$/);
    if (!match) continue;
    const args = match[1].split(/\s+/).filter((arg) => !arg.startsWith("--"));
    for (const source of args.slice(0, -1)) sources.add(source.replace(/^\.\//, ""));
  }
  return [...sources];
}

describe("API_IMAGE_PATHS", () => {
  // The filter this replaced listed three of the seven packages the image
  // builds, so a change to `packages/color` shipped only with the next
  // unrelated API commit (#2505). The list is read from the Dockerfile, so a
  // package added there and not here fails.
  it("matches every path the API Dockerfile copies", () => {
    const sources = dockerfileCopySources();
    assert.ok(sources.length >= 10, `expected the Dockerfile's COPY sources, found ${sources.length}`);
    for (const source of [...sources, ".dockerignore"]) {
      const path = source.endsWith("/") ? `${source}src/index.ts` : source;
      assert.match(path, API_IMAGE_PATHS, `${path} (COPY ${source}) must count as an API change`);
    }
  });

  it("does not treat a sibling workspace's manifest as the root manifest", () => {
    for (const path of ["packages/ui/package.json", "apps/web/package.json", "docs/api/x.md"]) {
      assert.doesNotMatch(path, API_IMAGE_PATHS, path);
    }
  });
});

/** Repo-relative files reached from `entry` through relative static imports. */
function relativeImportClosure(entry, seen = new Set()) {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  const source = readFileSync(join(REPO_ROOT, entry), "utf8");
  for (const [, spec] of source.matchAll(/^\s*(?:import|export)\s[^;]*?from\s+["'](\.{1,2}\/[^"']+)["']/gms)) {
    const target = join(dirname(entry), spec).split("\\").join("/");
    relativeImportClosure(target, seen);
  }
  return seen;
}

describe("FRONTEND_BUILD_PATHS", () => {
  // The apps' `build` and `prebuild` run root scripts (`node ../../scripts/…`)
  // and their own, which import root ones; a script they reach that isn't
  // matched would change the bundle without ever uploading it.
  it("matches every script web and landing build with, and what those import", () => {
    const entries = new Set();
    for (const app of ["web", "landing"]) {
      const { scripts } = JSON.parse(readFileSync(join(REPO_ROOT, "apps", app, "package.json"), "utf8"));
      for (const name of ["prebuild", "build"]) {
        for (const [, rel] of String(scripts?.[name] ?? "").matchAll(/node (\S+\.mjs)/g)) entries.add(join("apps", app, rel));
      }
    }
    assert.ok(entries.has("scripts/next-build.mjs") && entries.has("apps/web/scripts/copy-pdfjs-assets.mjs"), `expected the apps' build scripts, found ${[...entries]}`);
    const reached = new Set();
    for (const entry of entries) relativeImportClosure(entry, reached);
    for (const path of reached) assert.match(path, FRONTEND_BUILD_PATHS, `${path} is part of the web/landing build`);
  });

  it("matches the deploy script, the helpers that decide what reaches vercel build, and the workflow pinning its toolchain", () => {
    for (const path of [
      "apps/web/app/page.tsx",
      "apps/landing/next.config.js",
      "packages/theme/fonts/Figtree-Bold.ttf",
      "package.json",
      "package-lock.json",
      "turbo.json",
      "scripts/ci/deploy-vercel.mjs",
      "scripts/ci/lib/vercel-cli.mjs",
      "scripts/ci/lib/vercel-build-env.mjs",
      ".github/workflows/_deploy.yml",
    ]) {
      assert.match(path, FRONTEND_BUILD_PATHS, path);
    }
  });

  it("does not count what neither app is built from", () => {
    for (const path of [
      "docs/guides/testing.md",
      "spec/ui/web-dashboard/README.md",
      "apps/api/src/main.ts",
      "apps/mobile/app/index.tsx",
      "apps/web-old/x.ts",
      "supabase/migrations/1_x.sql",
      ".github/workflows/ci.yml",
      "scripts/ci/deploy-on-merge.mjs",
      "apps/api/package.json",
    ]) {
      assert.doesNotMatch(path, FRONTEND_BUILD_PATHS, path);
    }
  });
});

describe("gitChangedPaths", () => {
  // Renames off so a file moved out of apps/api is listed under its old path;
  // NUL-separated and unquoted so a non-ASCII path still matches.
  it("lists both sides of a rename and unquoted paths", () => {
    const calls = [];
    const exec = (cmd, args) => {
      calls.push([cmd, ...args]);
      return "apps/api/\u00e9.ts\0docs/b.md\0";
    };
    assert.deepEqual(gitChangedPaths("base", "head", { exec }), ["apps/api/\u00e9.ts", "docs/b.md"]);
    assert.deepEqual(calls, [
      ["git", "-c", "core.quotePath=false", "diff", "--no-renames", "--name-only", "-z", "base", "head"],
    ]);
  });

  it("sees the old side of a real rename out of apps/api", () => {
    const root = mkdtempSync(join(tmpdir(), "plan-rename-"));
    const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8" });
    try {
      git("init", "-q");
      git("config", "user.email", "t@example.com");
      git("config", "user.name", "t");
      mkdirSync(join(root, "apps", "api"), { recursive: true });
      writeFileSync(join(root, "apps", "api", "moved.ts"), "export const x = 1;\n".repeat(20));
      git("add", "-A");
      git("commit", "-qm", "base");
      const base = git("rev-parse", "HEAD").trim();
      mkdirSync(join(root, "tools"), { recursive: true });
      git("mv", "apps/api/moved.ts", "tools/moved.ts");
      git("commit", "-qm", "move");
      const head = git("rev-parse", "HEAD").trim();
      const paths = gitChangedPaths(base, head, { exec: (cmd, args, opts) => execFileSync(cmd, ["-C", root, ...args], opts) });
      assert.ok(paths.includes("apps/api/moved.ts"), JSON.stringify(paths));
      assert.ok(paths.some((path) => API_IMAGE_PATHS.test(path)));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
