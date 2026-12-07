import { CoalescingRunner, laterDate } from './coalescing-runner';

/** A pass that waits until the test releases it, recording its options. */
function gatedPasses<O>() {
  const seen: O[] = [];
  const gates: Array<() => void> = [];
  const pass = (options: O) => {
    seen.push(options);
    return new Promise<void>((resolve) => gates.push(resolve));
  };
  const releaseNext = async () => {
    // Let the runner reach its next pass before releasing it.
    for (let i = 0; i < 5 && gates.length === 0; i++) await Promise.resolve();
    gates.shift()?.();
    await Promise.resolve();
  };
  return { seen, pass, releaseNext };
}

const orReap = (w: { reap: boolean }, a: { reap: boolean }) => ({
  reap: w.reap || a.reap,
});

describe('CoalescingRunner (#7101)', () => {
  it('runs one pass when nobody asks meanwhile', async () => {
    const runner = new CoalescingRunner<number>({ merge: (_, a) => a });
    const pass = jest.fn().mockResolvedValue(undefined);
    await expect(runner.run(1, pass)).resolves.toBe(true);
    expect(pass).toHaveBeenCalledTimes(1);
    expect(runner.busy).toBe(false);
  });

  it('a call made mid-run returns at once and reruns once after it', async () => {
    const runner = new CoalescingRunner<number>({ merge: (_, a) => a });
    const { seen, pass, releaseNext } = gatedPasses<number>();
    const first = runner.run(1, pass);
    await expect(runner.run(2, pass)).resolves.toBe(false);
    await expect(runner.run(3, pass)).resolves.toBe(false);
    await releaseNext();
    await releaseNext();
    await first;
    // Two colliding calls make one more pass, not two.
    expect(seen).toEqual([1, 3]);
  });

  it('merges colliding options rather than dropping one', async () => {
    const runner = new CoalescingRunner<{ reap: boolean }>({ merge: orReap });
    const { seen, pass, releaseNext } = gatedPasses<{ reap: boolean }>();
    const first = runner.run({ reap: false }, pass);
    void runner.run({ reap: true }, pass);
    void runner.run({ reap: false }, pass);
    await releaseNext();
    await releaseNext();
    await first;
    expect(seen).toEqual([{ reap: false }, { reap: true }]);
  });

  it('goes again on `again`, merged with any ask, up to the pass cap', async () => {
    const runner = new CoalescingRunner<{ reap: boolean }>({
      merge: orReap,
      maxPasses: 3,
    });
    const seen: Array<{ reap: boolean }> = [];
    await runner.run({ reap: true }, async (options) => {
      seen.push(options);
      if (seen.length === 1) void runner.run({ reap: true }, jest.fn());
      return { again: { reap: false } };
    });
    expect(seen).toEqual([{ reap: true }, { reap: true }, { reap: false }]);
  });

  it('carries an ask made during the capped last pass to the next run', async () => {
    const runner = new CoalescingRunner<{ reap: boolean }>({
      merge: orReap,
      maxPasses: 2,
    });
    const seen: Array<{ reap: boolean }> = [];
    await runner.run({ reap: false }, async (options) => {
      seen.push(options);
      if (seen.length === 2) void runner.run({ reap: true }, jest.fn());
      return { again: { reap: false } };
    });
    expect(seen).toEqual([{ reap: false }, { reap: false }]);
    const next = jest.fn().mockResolvedValue(undefined);
    await runner.run({ reap: false }, next);
    expect(next.mock.calls).toEqual([[{ reap: true }]]);
  });

  it('a throwing pass rejects its caller, frees the runner and keeps the asks for the next run', async () => {
    const runner = new CoalescingRunner<{ reap: boolean }>({ merge: orReap });
    const failing = jest.fn(async () => {
      void runner.run({ reap: true }, failing);
      throw new Error('db down');
    });
    await expect(runner.run({ reap: false }, failing)).rejects.toThrow(
      'db down',
    );
    expect(runner.busy).toBe(false);
    const next = jest.fn().mockResolvedValue(undefined);
    await runner.run({ reap: false }, next);
    expect(next.mock.calls).toEqual([[{ reap: true }]]);
  });

  it("keeps a throwing pass's own options for the next run", async () => {
    const runner = new CoalescingRunner<{ reap: boolean }>({ merge: orReap });
    await expect(
      runner.run({ reap: true }, () => Promise.reject(new Error('db down'))),
    ).rejects.toThrow('db down');
    const next = jest.fn().mockResolvedValue(undefined);
    await runner.run({ reap: false }, next);
    expect(next.mock.calls).toEqual([[{ reap: true }]]);
    // Taken once, not again.
    await runner.run({ reap: false }, next);
    expect(next.mock.calls[1]).toEqual([{ reap: false }]);
  });

  it('laterDate keeps the later clock', () => {
    const a = new Date('2026-12-07T00:00:00Z');
    const b = new Date('2026-12-07T00:00:01Z');
    expect(laterDate(a, b)).toBe(b);
    expect(laterDate(b, a)).toBe(b);
  });
});
