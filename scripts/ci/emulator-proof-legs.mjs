// Which legs the emulator proof runs (#8124), as the matrix
// mobile-emulator-proof.yml's `proof` job takes.
//
// - A dispatch runs one leg with the inputs it was given.
// - A pull request that changes the proof's own files runs both legs: the
//   tree as it is (should pass) and the tree with #8052's fix reverted
//   (should fail). The second leg calibrates the judge; it says nothing about
//   the pull request's own change.
// - Any other pull request that changes `apps/mobile/**` runs the healthy leg
//   only: does the app, with this change, still open channels in time.
//
// Usage (the workflow's `legs` job): EVENT, PROOF_CHANGED ("true"/"false"),
// REVERT and EXPECT in the environment; prints `matrix=<json>` for
// $GITHUB_OUTPUT.

import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

/** The commit whose revert brings the 2026-12-15 channel hang back (#8052). */
export const HANG_FIX = "37c00e4";

/**
 * @param {{ event: string, proofChanged: boolean, revert?: string, expect?: string }} input
 * @returns {Array<{ tree: string, revert: string, expect: string }>}
 */
export function legs({ event, proofChanged, revert = "", expect = "pass" }) {
  if (event === "workflow_dispatch") {
    return [{ tree: "dispatched", revert, expect: expect === "fail" ? "fail" : "pass" }];
  }
  const healthy = { tree: "healthy", revert: "", expect: "pass" };
  if (!proofChanged) return [healthy];
  return [healthy, { tree: "fix-reverted", revert: HANG_FIX, expect: "fail" }];
}

if (isInvokedDirectly(import.meta.url)) {
  const matrix = legs({
    event: process.env.EVENT ?? "",
    proofChanged: process.env.PROOF_CHANGED === "true",
    revert: process.env.REVERT ?? "",
    expect: process.env.EXPECT ?? "pass",
  });
  console.log(`matrix=${JSON.stringify(matrix)}`);
}
