import type { IDiscordOAuthStateRepository } from '#domain/repositories/discord-oauth-state.repository.interface';
import { DiscordOAuthStateSweepService } from './discord-oauth-state-sweep.service';

describe('DiscordOAuthStateSweepService', () => {
  afterEach(() => jest.useRealTimers());

  it('keeps a handshake a day past its expiry, so a late return still reads', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-22T17:00:00.000Z') });
    const deleteExpiredStates = jest.fn(async () => 2);
    const sweep = new DiscordOAuthStateSweepService({
      deleteExpiredStates,
    } as unknown as IDiscordOAuthStateRepository);

    await sweep.handleOAuthStateSweep();

    expect(deleteExpiredStates).toHaveBeenCalledWith(
      new Date('2026-12-21T17:00:00.000Z'),
    );
  });
});
