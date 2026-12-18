import type {
  AiConsentService,
  AiConsentWithdrawnListener,
} from '../services/ai/ai-consent.service';
import { MemberNudgeRetentionService } from './member-nudge-retention.service';

function build() {
  const nudges = {
    deleteWrittenByUser: jest.fn().mockResolvedValue(undefined),
    closeAllShowing: jest.fn().mockResolvedValue(2),
  };
  const listeners: AiConsentWithdrawnListener[] = [];
  const consent = {
    onConsentWithdrawn: jest.fn((listener: AiConsentWithdrawnListener) => {
      listeners.push(listener);
    }),
  };
  const service = new MemberNudgeRetentionService(
    nudges,
    consent as unknown as AiConsentService,
  );
  return { service, nudges, consent, listeners };
}

describe('MemberNudgeRetentionService', () => {
  it('deletes a member’s AI-written cards when they answer No on the AI sheet', async () => {
    const { service, nudges, listeners } = build();
    service.onModuleInit();

    expect(listeners).toHaveLength(1);
    await listeners[0]('user-1');
    // Safe to run twice: a retried No runs it again.
    await listeners[0]('user-1');

    expect(nudges.deleteWrittenByUser).toHaveBeenCalledTimes(2);
    expect(nudges.deleteWrittenByUser).toHaveBeenCalledWith('user-1');
  });

  it('closes every showing card at the tick time and returns the count', async () => {
    const { service, nudges } = build();
    const now = new Date('2026-12-18T16:00:00.000Z');

    await expect(service.sweep(now)).resolves.toBe(2);
    expect(nudges.closeAllShowing).toHaveBeenCalledWith(
      '2026-12-18T16:00:00.000Z',
    );
  });

  it('the hourly handler sweeps at the current time', async () => {
    const { service, nudges } = build();
    nudges.closeAllShowing.mockResolvedValue(0);

    await service.handleMemberNudgeRetentionSweep();

    expect(nudges.closeAllShowing).toHaveBeenCalledWith(expect.any(String));
  });
});
