import { HeldLookups, REQUEST_CONTEXT_HOLD_MS } from './held-lookups';

describe('HeldLookups (#7465)', () => {
  let clock: number;
  const make = (keep: (answer: string) => boolean = () => true) =>
    new HeldLookups<string>(keep, { holdMs: 5_000, now: () => clock });

  beforeEach(() => {
    clock = 0;
  });

  it('holds five seconds by default', () => {
    expect(REQUEST_CONTEXT_HOLD_MS).toBe(5_000);
  });

  it('shares one call with concurrent callers and with callers inside the hold', async () => {
    const lookups = make();
    const load = jest.fn().mockResolvedValue('answer');
    const first = lookups.run('k', 'chapter-a', load);
    const joined = lookups.run('k', 'chapter-a', load);
    await expect(first).resolves.toBe('answer');
    await expect(joined).resolves.toBe('answer');
    clock = 5_000;
    await expect(lookups.run('k', 'chapter-a', load)).resolves.toBe('answer');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('reads again once the hold has passed', async () => {
    const lookups = make();
    const load = jest.fn().mockResolvedValue('answer');
    await lookups.run('k', 'chapter-a', load);
    clock = 5_001;
    await lookups.run('k', 'chapter-a', load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('forgets a rejected call, so the next caller reads again', async () => {
    const lookups = make();
    const load = jest
      .fn()
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValue('answer');
    await expect(lookups.run('k', 'a', load)).rejects.toThrow('down');
    await expect(lookups.run('k', 'a', load)).resolves.toBe('answer');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('forgets an answer `keep` refuses', async () => {
    const lookups = make((answer) => answer !== 'error');
    const load = jest
      .fn()
      .mockResolvedValueOnce('error')
      .mockResolvedValue('answer');
    await expect(lookups.run('k', 'a', load)).resolves.toBe('error');
    await expect(lookups.run('k', 'a', load)).resolves.toBe('answer');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("drops only the forgotten scope's entries", async () => {
    const lookups = make();
    const load = jest.fn().mockResolvedValue('answer');
    await lookups.run('user-1:a', 'a', load);
    await lookups.run('user-1:b', 'b', load);
    lookups.forget('a');
    await lookups.run('user-1:a', 'a', load);
    await lookups.run('user-1:b', 'b', load);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('drops every entry when no scope is named', async () => {
    const lookups = make();
    const load = jest.fn().mockResolvedValue('answer');
    await lookups.run('user-1:a', 'a', load);
    await lookups.run('user-1:b', 'b', load);
    lookups.forget();
    expect(lookups.size).toBe(0);
  });

  it('a call forgotten while in flight still answers its callers, and is not kept', async () => {
    const lookups = make();
    let resolve!: (value: string) => void;
    const load = jest
      .fn()
      .mockImplementationOnce(
        () => new Promise<string>((done) => (resolve = done)),
      )
      .mockResolvedValue('fresh');
    const pending = lookups.run('k', 'a', load);
    lookups.forget('a');
    await Promise.resolve();
    resolve('stale');
    await expect(pending).resolves.toBe('stale');
    await expect(lookups.run('k', 'a', load)).resolves.toBe('fresh');
  });

  it('sweeps expired entries as new calls start', async () => {
    const lookups = make();
    const load = jest.fn().mockResolvedValue('answer');
    await lookups.run('one', 'a', load);
    clock = 6_000;
    await lookups.run('two', 'a', load);
    expect(lookups.size).toBe(1);
  });
});
