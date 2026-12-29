// What each deployed app is built from, as path patterns, and the files that changed between two
// commits. `deploy-on-merge.mjs` reads them to tell which apps a deploy changes.
import { execFileSync } from "node:child_process";

/**
 * Everything the API image is built from: the sources `apps/api/Dockerfile`
 * COPYs, plus the root `.dockerignore` that decides what reaches it.
 * `shipped-paths.test.mjs` reads the Dockerfile and fails when a COPY
 * source is not matched here, which is how four packages the image builds went
 * unmatched before #2505.
 */
export const API_IMAGE_PATHS =
  /^(apps\/api\/|help\/|packages\/(validation|org-archetypes|chapter-theme|color|formatting|observability|typescript-config)\/|package\.json$|package-lock\.json$|\.dockerignore$)/;

/**
 * Everything web and landing are built from: both apps, every workspace
 * package (the apps import most of them, and a package's own imports reach
 * the rest), the root manifests `npm ci` installs from, the scripts the apps'
 * `build` and `prebuild` run, the deploy script and helpers that decide which
 * keys reach `vercel build`, and `_deploy.yml`, which pins the Node version
 * and the Vercel CLI the bundles are built with. `shipped-paths.test.mjs` walks the
 * apps' build scripts and fails when a file they import is not matched here.
 */
export const FRONTEND_BUILD_PATHS =
  /^(apps\/(web|landing)\/|packages\/|package\.json$|package-lock\.json$|turbo\.json$|scripts\/(next-build|sync-brand-assets)\.mjs$|scripts\/lib\/(brand-pixels\.mjs|pdfjs-worker\.cjs)$|scripts\/ci\/deploy-vercel\.mjs$|scripts\/ci\/lib\/vercel-(cli|build-env)\.mjs$|\.github\/workflows\/_deploy\.yml$)/;

/**
 * Both sides of a rename, as literal paths. `--no-renames` lists a file moved
 * out of `apps/api/` under its old path too (with renames on, only the new
 * one), and `-z` with `core.quotePath=false` keeps a non-ASCII path from
 * coming back quoted, where an anchored pattern would miss it.
 */
export function gitChangedPaths(base, head, { exec = execFileSync } = {}) {
  return exec("git", ["-c", "core.quotePath=false", "diff", "--no-renames", "--name-only", "-z", base, head], {
    encoding: "utf8",
  })
    .split("\0")
    .filter(Boolean);
}
