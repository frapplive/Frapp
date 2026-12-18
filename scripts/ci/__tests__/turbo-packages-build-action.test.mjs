import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { usesLocalAction } from "./helpers/workflow-yaml.mjs";

// The turbo-packages-build composite action (#1382) restores prebuilt
// `packages/*` output. Two CI jobs exist to catch a build that fails from a
// cold tree, and prebuilt `dist/` on disk would hide exactly that, so this
// keeps the action out of them.

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const WORKFLOWS = join(REPO, ".github", "workflows");

// Tolerates every legal spelling of the same step (the shared helper's: the
// name-less `- uses:` form, quotes, a trailing `/` and a trailing comment). A
// stricter regex here is not "safer" -- it silently fails OPEN on the negative
// assertions, so a `- uses: ./...` added to `clean-checkout-typecheck` would
// disarm the cold-build canary with the suite still green.
const USES_RE = usesLocalAction("turbo-packages-build");

/**
 * Lines of one `  <jobId>:` block in a workflow, comments stripped.
 *
 * Comments are stripped for two independent reasons. Neither has ever produced
 * a wrong result on this repo's actual `ci.yml` -- both are latent, and were
 * demonstrated by mutating the file rather than observed in the committed
 * state. They are guarded anyway because each fails silently and toward
 * "green": a job's explanatory comment block sits ABOVE its header and so
 * lands inside the PREVIOUS job's slice, where a comment naming the action
 * would read as that job using it; and the next-job regex must tolerate an
 * inline comment on a header (`  foo: # bar`) or the block bleeds into the
 * following job.
 */
function jobBlock(text, jobId) {
  const lines = text.split("\n");
  const key = (l) => l.replace(/\s+$/, "");
  // Quotes are permitted because `"api-tests":` is valid YAML for the same job
  // id. Without them the header is invisible, the previous job's block bleeds
  // through it, and a consumer gets reported as violating the cold-build guard
  // using its neighbour's `uses:` line.
  const isHeader = (l) => /^ {2}["']?[a-zA-Z0-9_-]+["']?:(\s*#.*)?$/.test(key(l));
  const start = lines.findIndex(
    (l) =>
      key(l)
        .replace(/\s*#.*$/, "")
        .replace(/^( {2})["'](.+)["']:$/, "$1$2:") === `  ${jobId}:`,
  );
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (isHeader(lines[i])) {
      end = i;
      break;
    }
  }
  return lines
    .slice(start, end)
    .filter((l) => !/^\s*#/.test(l))
    .join("\n");
}

// Both carry an in-file comment saying a build/cache step silently disarms them:
// `clean-checkout-typecheck` reproduces a bare install on a cold machine, and
// `web-production-build` builds under a production prune. Prebuilt `dist/` on
// disk hides the failure each exists to surface, and a one-line `uses:` is now
// by far the easiest way to add one by accident.
const MUST_NOT_USE = ["clean-checkout-typecheck", "web-production-build"];

describe("turbo-packages-build composite action", () => {
  const ci = () => readFileSync(join(WORKFLOWS, "ci.yml"), "utf8");

  it("stays out of the two jobs that exist to catch a cold build", () => {
    const text = ci();
    for (const jobId of MUST_NOT_USE) {
      const block = jobBlock(text, jobId);
      assert.ok(block, `ci.yml must still define a \`${jobId}\` job`);
      assert.ok(
        !block.split("\n").some((l) => USES_RE.test(l)),
        `${jobId} must NOT use the shared build action -- it exists to fail when ` +
          "shared packages cannot build from a cold tree",
      );
    }
  });
});
