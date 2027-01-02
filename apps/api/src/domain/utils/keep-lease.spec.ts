import { keepLease } from './keep-lease';

const BEAT = 60_000;
const LEASE = 5 * BEAT;

describe('keepLease', () => {
  let renew: jest.Mock<Promise<boolean>, [Date]>;
  let onLost: jest.Mock;
  let onRenewalFailed: jest.Mock;
  let letGo: () => void;

  beforeEach(() => {
    jest.useFakeTimers({ now: 0 });
    renew = jest.fn().mockResolvedValue(true);
    onLost = jest.fn();
    onRenewalFailed = jest.fn();
    letGo = keepLease({
      heldUntil: LEASE,
      leaseMs: LEASE,
      beatMs: BEAT,
      now: () => new Date(),
      renew,
      onRenewalFailed,
      onLost,
    });
  });
  afterEach(() => {
    letGo();
    jest.useRealTimers();
  });

  it('renews on every beat until it is let go', async () => {
    await jest.advanceTimersByTimeAsync(10 * BEAT);
    expect(renew).toHaveBeenCalledTimes(10);
    expect(onLost).not.toHaveBeenCalled();

    letGo();
    await jest.advanceTimersByTimeAsync(10 * BEAT);
    expect(renew).toHaveBeenCalledTimes(10);
  });

  it('is lost when the row turns out to be someone else’s', async () => {
    renew.mockResolvedValueOnce(false);
    await jest.advanceTimersByTimeAsync(BEAT);
    expect(onLost).toHaveBeenCalled();
  });

  it('outlasts renewals that fail, until the last one written runs out', async () => {
    await jest.advanceTimersByTimeAsync(BEAT);
    renew.mockRejectedValue(new Error('db down'));
    await jest.advanceTimersByTimeAsync(4 * BEAT);
    expect(onRenewalFailed).toHaveBeenCalledTimes(4);
    expect(onLost).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(BEAT);
    expect(onLost).toHaveBeenCalledTimes(1);
  });
});
