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
 * synchronous flush. A loop that hops through a timer, a promise or a frame,
 * or one that stops short of React's 50, passes that net and is caught here.
 *
 * A screen joins with one line in the spec that already draws it with its
 * fakes: `await expectSettles(<FrappUi><Screen /></FrappUi>)`. It mounts and
 * unmounts its own tree, so it sits beside the spec's other tests. What it
 * cannot see: docs/mobile/testing.md § Redraw loops.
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
  const count = () => {
    commits += 1;
  };
  let tree: ReturnType<typeof create> | undefined;
  await act(async () => {
    tree = create(
      <Profiler id="settles" onRender={count}>
        {element}
      </Profiler>,
    );
  });
  try {
    for (let round = 0; round < settleRounds; round += 1) await flush();
    const settled = commits;
    for (let round = 0; round < quietRounds; round += 1) await flush();
    expect(
      commits - settled,
      `still drawing after ${settleRounds} rounds to settle: ${commits - settled} more commits in ${quietRounds} quiet rounds`,
    ).toBe(0);
    expect(
      commits,
      `drew ${commits} times to settle, past the ceiling of ${maxCommits}`,
    ).toBeLessThanOrEqual(maxCommits);
  } finally {
    act(() => tree?.unmount());
  }
}

/**
 * One round: what microtasks, timers and frames are due run, and what they
 * set draws. Under fake timers the clock is moved; otherwise it waits.
 */
async function flush() {
  await act(async () => {
    if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(50);
    else await new Promise((resolve) => setTimeout(resolve, 50));
  });
}
