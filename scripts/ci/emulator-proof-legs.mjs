// Which legs the emulator proof runs (#8124), as the matrix
// mobile-emulator-proof.yml's `proof` job takes.
//
// - A dispatch runs one leg with the inputs it was given: optionally with a
//   commit reverted and `expect: fail`, a hand calibration on a real bug.
// - A pull request that changes the proof's own files runs the healthy leg,
//   strict: a red verdict fails the job. (The fix-reverted calibration leg it
//   also ran was deleted in #8103: the emulator never reproduced the hang it
//   reverted, and the code that fix lived in is gone since the flip, #8157.)
// - Any other pull request that changes `apps/mobile/**` runs the healthy leg
//   only: does the app, with this change, still open channels in time. That
//   leg is advisory: a red verdict warns and the job stays green
//   (mobile-emulator-proof.yml's header says why).
//
// Usage (the workflow's `legs` job): EVENT, PROOF_CHANGED ("true"/"false"),
// REVERT and EXPECT in the environment; prints `matrix=<json>` for
// $GITHUB_OUTPUT.

import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

/**
 * @param {{ event: string, proofChanged: boolean, revert?: string, expect?: string }} input
 * @returns {Array<{ tree: string, revert: string, expect: string, advisory: boolean }>}
 */
export function legs({ event, proofChanged, revert = "", expect = "pass" }) {
  if (event === "workflow_dispatch") {
    return [{ tree: "dispatched", revert, expect: expect === "fail" ? "fail" : "pass", advisory: false }];
  }
  // A change to the proof itself is the proof's own business, so its leg stays red when it misses.
  return [{ tree: "healthy", revert: "", expect: "pass", advisory: !proofChanged }];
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
