import type { IAiUsageRepository } from '#domain/repositories/ai-usage.repository.interface';
import * as reporting from '../../infrastructure/observability/report-caught-failure';
import {
  AI_SPEND_HOLD_TTL_MS,
  AiSpendSweepService,
} from './ai-spend-sweep.service';

const NOW = Date.parse('2026-11-12T10:00:00Z');

/** The settings `isAiEnabled` reads: any one configured turns AI on. */
const AI_PROVIDER_KEYS = [
  'AI_PROVIDER',
  'ANTHROPIC_API_KEY',
  'GOOGLE_VERTEX_PROJECT',
  'GOOGLE_VERTEX_CREDENTIALS_JSON',
] as const;

describe('AiSpendSweepService', () => {
  const original = Object.fromEntries(
    AI_PROVIDER_KEYS.map((key) => [key, process.env[key]]),
  );
  let report: jest.SpyInstance;
  let ledger: jest.Mocked<IAiUsageRepository>;
  let sweep: AiSpendSweepService;

  beforeEach(() => {
    for (const key of AI_PROVIDER_KEYS) delete process.env[key];
    report = jest
      .spyOn(reporting, 'reportCaughtFailure')
      .mockImplementation(() => undefined);
    ledger = {
      reserve: jest.fn(),
      settle: jest.fn(),
      refusal: jest.fn(),
      isOpen: jest.fn(),
      expireHolds: jest.fn().mockResolvedValue(0),
      chapterUsage: jest.fn(),
    };
    sweep = new AiSpendSweepService(ledger);
  });

  afterEach(() => {
    for (const key of AI_PROVIDER_KEYS) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
    report.mockRestore();
  });

  it('touches nothing with no AI provider configured', async () => {
    await expect(sweep.sweep(NOW)).resolves.toBe(0);
    expect(ledger.expireHolds).not.toHaveBeenCalled();
  });

  it('expires holds older than an hour, quietly when there are none', async () => {
    process.env.AI_PROVIDER = 'scripted';
    await sweep.sweep(NOW);
    expect(ledger.expireHolds).toHaveBeenCalledWith(
      new Date(NOW - AI_SPEND_HOLD_TTL_MS),
    );
    expect(report).not.toHaveBeenCalled();
  });

  it('reports holds that expired', async () => {
    process.env.AI_PROVIDER = 'scripted';
    ledger.expireHolds.mockResolvedValue(2);
    await expect(sweep.sweep(NOW)).resolves.toBe(2);
    expect(report).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        level: 'warning',
        site: 'ai-spend-hold-expired',
      }),
    );
  });
});
