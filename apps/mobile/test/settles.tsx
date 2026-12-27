import { timing } from "@repo/theme/tokens";
import { Profiler, type ReactElement } from "react";
import { act, create } from "react-test-renderer";
import { expect, vi } from "vitest";

/**
 * A screen that has drawn goes quiet (#8114): mounted under React's
 * `Profiler`, given a few rounds to settle, it commits nothing more over a few
 * more, and stays under a small ceiling in all.
 *
 * The suite already fails a test where React warns "Maximum update depth
 * exceeded" (`vitest.setup.ts`), but React counts only updates nested in one
 * synchronous flush. A loop that hops through a timer or a promise, or one
 * that stops short of React's 50, passes that net and is caught here.
 *
 * A screen joins with one test in the spec that already draws it with its
 * fakes: `it("goes quiet once drawn (#8114)", () => expectSettles(<Screen />))`
 * inside its providers. It mounts and unmounts its own tree. What it cannot
 * see: frapp-internal/phone/unit-tests.mdx § Redraw loops.
 */
export async function expectSettles(
  element: ReactElement,
  {
    settleRounds = 3,
    quietRounds = 3,
    maxCommits = 30,
  }: {
    /** Rounds a screen may take to draw what its fakes answer. */
    settleRounds?: number;
    /** Rounds after that in which it must commit nothing. */
    quietRounds?: number;
    /** The most commits it may make in all, mount included. */
    maxCommits?: number;
  } = {},
): Promise<void> {
  let commits = 0;
  // A loop through a promise never lets `act` return: React drains each
  // update the promise queues before it does. Past the ceiling the commit
  // itself throws, which unmounts the tree and ends the `act` with this.
  const count = () => {
    commits += 1;
    if (commits > maxCommits)
      throw new Error(
        `A screen keeps redrawing itself: ${commits} commits, past the ceiling of ${maxCommits}`,
      );
  };
  let tree: ReturnType<typeof create> | undefined;
  try {
    await act(async () => {
      tree = create(
        <Profiler id="settles" onRender={count}>
          {element}
        </Profiler>,
      );
    });
    for (let round = 0; round < settleRounds; round += 1) await flush();
    // No photo loads here, so a face draws its letters once its photo is slow
    // (`use-photo.ts`): one more draw, which a slow machine's quiet rounds
    // reach and a fast one's don't. Waited out, so neither sees it.
    await flush(timing.photoSlow);
    const settled = commits;
    for (let round = 0; round < quietRounds; round += 1) await flush();
    expect(
      commits - settled,
      `still drawing after ${settleRounds} rounds to settle: ${commits - settled} more commits in ${quietRounds} quiet rounds`,
    ).toBe(0);
  } finally {
    act(() => tree?.unmount());
  }
}

// Taken before any spec fakes the clock, so a round always waits real time.
const realSetTimeout = globalThis.setTimeout;

/**
 * One round: what microtasks and timers are due run, and what they set
 * draws. Under fake timers the clock is moved as well; a spec may fake only
 * `Date`, so the real wait comes either way.
 */
async function flush(ms: number = 50) {
  await act(async () => {
    if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(ms);
    await new Promise((resolve) => realSetTimeout(resolve, ms));
  });
}
