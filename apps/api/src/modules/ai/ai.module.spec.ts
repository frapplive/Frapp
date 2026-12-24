import { Global, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AI_CONSENT_CHECK } from '#domain/adapters/ai-consent-check.interface';
import { AI_SPEND_RESERVATION } from '#domain/adapters/ai-spend-reservation.interface';
import { AI_USAGE_RECORDER } from '#domain/adapters/ai-usage-recorder.interface';
import { AI_CONSENT_SHEET } from '#domain/constants/ai-consent-sheet';
import type {
  ChapterAiSettings,
  UserAiConsent,
} from '#domain/entities/ai-consent.entity';
import { AI_CONSENT_REPOSITORY } from '#domain/repositories/ai-consent.repository.interface';
import { CHAPTER_AUDIT_LOG_REPOSITORY } from '#domain/repositories/chapter-audit-log.repository.interface';
import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import { ROLE_REPOSITORY } from '#domain/repositories/role.repository.interface';
import {
  AiGatewayService,
  type AiAgentRoundResult,
} from '../../application/services/ai/ai-gateway.service';
import { AiSpendLedgerService } from '../../application/services/ai/ai-spend-ledger.service';
import { AnalyticsService } from '../../application/services/analytics.service';
import { AiConsentService } from '../../application/services/ai/ai-consent.service';
import { SUPABASE_CLIENT } from '../../infrastructure/supabase/supabase.provider';
import { AnalyticsModule } from '../analytics/analytics.module';
import { AiConsentSeamModule } from './ai-consent-seam.module';
import { AiSpendSeamModule } from './ai-spend-seam.module';
import { AiUsageSeamModule } from './ai-usage-seam.module';
import { AiModule } from './ai.module';

const track = jest.fn().mockResolvedValue(undefined);

// The consent tables, in memory: chapter `c` with Ask on, and member `u`'s
// answer, which each test sets.
const consentRows: {
  settings: ChapterAiSettings | null;
  consent: UserAiConsent | null;
} = {
  settings: null,
  consent: null,
};
const fakeConsentRepository = {
  findChapterSettings: jest.fn(() => Promise.resolve(consentRows.settings)),
  findConsent: jest.fn(() => Promise.resolve(consentRows.consent)),
};

@Global()
@Module({
  providers: [{ provide: AnalyticsService, useValue: { track } }],
  exports: [AnalyticsService],
})
class FakeAnalyticsModule {}

const RESERVATION = '0c000000-0000-4000-8000-000000000714';
const rpc = jest.fn((fn: string) => {
  if (fn === 'reserve_ai_spend') {
    return Promise.resolve({
      data: [
        {
          reservation_id: RESERVATION,
          refused: null,
          platform_spent_before: 0,
          platform_spent_after: 1,
        },
      ],
      error: null,
    });
  }
  if (fn === 'settle_ai_spend') {
    return Promise.resolve({ data: 'settled', error: null });
  }
  return Promise.resolve({
    data: null,
    error: { message: `unexpected ${fn}` },
  });
});

/**
 * The app's Supabase module is global; this stands in for it. The spend
 * ledger calls its RPCs; the consent routes' guards take it and never call it.
 */
@Global()
@Module({
  providers: [{ provide: SUPABASE_CLIENT, useValue: { rpc } }],
  exports: [SUPABASE_CLIENT],
})
class FakeSupabaseModule {}

/**
 * Everything `isAiEnabled` and the registry read: the scripted switch and
 * each provider's settings, and Cloud Run's marker, which lets Google sign
 * in with a project alone.
 */
const AI_SETTINGS = [
  'AI_PROVIDER',
  'ANTHROPIC_API_KEY',
  'GOOGLE_VERTEX_PROJECT',
  'GOOGLE_VERTEX_CREDENTIALS_JSON',
  'K_SERVICE',
] as const;

/** The process's AI settings set to exactly `env`, at boot and after. */
function useAiSettings(env: Record<string, string>): void {
  for (const name of AI_SETTINGS) delete process.env[name];
  Object.assign(process.env, env);
}

async function compile(env: Record<string, string>) {
  const saved = { ...process.env };
  // Only what the test passes: a key or a switch exported in the shell (or
  // injected by Infisical once a real key exists) must not build the live
  // adapter here and send a unit test's prompt to the provider.
  useAiSettings(env);
  try {
    return await Test.createTestingModule({
      imports: [FakeSupabaseModule, AiModule],
    })
      .overrideModule(AnalyticsModule)
      .useModule(FakeAnalyticsModule)
      .overrideProvider(AI_CONSENT_REPOSITORY)
      .useValue(fakeConsentRepository)
      .overrideProvider(ROLE_REPOSITORY)
      .useValue({})
      .overrideProvider(CHAPTER_REPOSITORY)
      .useValue({ findById: () => Promise.resolve(null) })
      .overrideProvider(CHAPTER_AUDIT_LOG_REPOSITORY)
      .useValue({})
      .compile();
  } finally {
    process.env = saved;
  }
}

/** One round of Ask that must answer, and what it ended with. */
async function askRound(
  gateway: AiGatewayService,
  question?: string,
): Promise<AiAgentRoundResult | undefined> {
  let result: AiAgentRoundResult | undefined;
  for await (const event of gateway.streamAgentRound(
    'ask.agent',
    {
      promptVersion: 'ask.agent@v1',
      messages:
        question === undefined ? [] : [{ role: 'user', content: question }],
      tools: [],
      context: [],
      rounds: [],
      mustAnswer: true,
    },
    { chapterId: 'c', actingUserId: 'u' },
  )) {
    if (event.type === 'end') result = event.result;
  }
  return result;
}

describe('AiModule', () => {
  const original = Object.fromEntries(
    AI_SETTINGS.map((name) => [name, process.env[name]]),
  );
  afterEach(() => {
    for (const name of AI_SETTINGS) {
      if (original[name] === undefined) delete process.env[name];
      else process.env[name] = original[name];
    }
    track.mockClear();
    rpc.mockClear();
    consentRows.settings = null;
    consentRows.consent = null;
  });

  it('binds each seam from its own module: consent to the gates, spend and usage to one ledger', async () => {
    const moduleRef = await compile({});
    expect(
      moduleRef.select(AiConsentSeamModule).get<unknown>(AI_CONSENT_CHECK),
    ).toBeInstanceOf(AiConsentService);
    const spend = moduleRef
      .select(AiSpendSeamModule)
      .get<unknown>(AI_SPEND_RESERVATION);
    const usage = moduleRef
      .select(AiUsageSeamModule)
      .get<unknown>(AI_USAGE_RECORDER);
    expect(spend).toBeInstanceOf(AiSpendLedgerService);
    // One instance: a hold and its settlement go through the same ledger.
    expect(usage).toBe(spend);
  });

  it('boots with nothing configured and answers "not available"', async () => {
    const moduleRef = await compile({});
    useAiSettings({});

    await expect(askRound(moduleRef.get(AiGatewayService))).resolves.toEqual({
      status: 'unavailable',
      reason: 'disabled',
    });
    expect(track).not.toHaveBeenCalled();
    // Nothing was held: a call that is not made touches no ledger.
    expect(rpc).not.toHaveBeenCalled();
  });

  it('answers "not available" for a task whose provider has no credential here', async () => {
    // Google is configured (on Cloud Run, the project alone signs in) and
    // Anthropic is not, so the server has AI but not for Ask.
    const google = {
      GOOGLE_VERTEX_PROJECT: 'unit-test-project',
      K_SERVICE: 'unit-test-service',
    };
    const moduleRef = await compile(google);
    useAiSettings(google);

    await expect(askRound(moduleRef.get(AiGatewayService))).resolves.toEqual({
      status: 'unavailable',
      reason: 'not_configured',
    });
    expect(track).not.toHaveBeenCalled();
    // Nothing was held: a call that is not made touches no ledger.
    expect(rpc).not.toHaveBeenCalled();
  });

  it('refuses a call for a member who has not said yes, or in a chapter with the family off', async () => {
    const moduleRef = await compile({ AI_PROVIDER: 'scripted' });
    useAiSettings({ AI_PROVIDER: 'scripted' });
    const ask = () => askRound(moduleRef.get(AiGatewayService));

    // A chapter's switches start on (#5294): this one's president turned
    // them all off.
    consentRows.settings = {
      chapter_id: 'c',
      ask_enabled: false,
      meeting_notes_enabled: false,
      chat_source_enabled: false,
      nudges_enabled: false,
      updated_by: 'p',
      updated_at: '2026-11-12T00:00:00.000Z',
    };
    await expect(ask()).resolves.toEqual({
      status: 'unavailable',
      reason: 'consent',
      detail: 'chapter_off',
    });

    consentRows.settings = {
      chapter_id: 'c',
      ask_enabled: true,
      meeting_notes_enabled: false,
      chat_source_enabled: false,
      nudges_enabled: true,
      updated_by: 'p',
      updated_at: '2026-11-12T00:00:00.000Z',
    };
    await expect(ask()).resolves.toEqual({
      status: 'unavailable',
      reason: 'consent',
      detail: 'member_declined',
    });
    expect(track).not.toHaveBeenCalled();
  });

  it('serves a call end to end through the scripted adapter', async () => {
    const moduleRef = await compile({ AI_PROVIDER: 'scripted' });
    useAiSettings({ AI_PROVIDER: 'scripted' });
    consentRows.settings = {
      chapter_id: 'c',
      ask_enabled: true,
      meeting_notes_enabled: false,
      chat_source_enabled: false,
      nudges_enabled: true,
      updated_by: 'p',
      updated_at: '2026-11-12T00:00:00.000Z',
    };
    consentRows.consent = {
      user_id: 'u',
      sheet_version: AI_CONSENT_SHEET.version,
      accepted: true,
      answered_at: '2026-11-12T00:00:00.000Z',
    };

    const result = await askRound(
      moduleRef.get(AiGatewayService),
      'When is formal?',
    );

    expect(result).toMatchObject({
      status: 'ok',
      // `scripted-ask.ts`: with no source to quote, it says so.
      text: 'I could not find that in the sources I was given.',
      citations: [],
    });
    expect(track).toHaveBeenCalledTimes(1);

    // Held before the call, settled after it, against the same row, with no
    // text in either.
    expect(rpc.mock.calls.map(([fn]) => fn)).toEqual([
      'reserve_ai_spend',
      'settle_ai_spend',
    ]);
    const [[, held], [, settled]] = rpc.mock.calls as unknown as [
      [string, Record<string, unknown>],
      [string, Record<string, unknown>],
    ];
    expect(held).toMatchObject({
      p_chapter_id: 'c',
      p_user_id: 'u',
      p_task: 'ask.agent',
      p_provider: 'scripted',
      // Scripted replies cost nothing: no platform cap.
      p_platform_cap_micro_usd: null,
    });
    expect(settled).toMatchObject({
      p_reservation_id: RESERVATION,
      p_outcome: 'completed',
      p_bill_reservation: false,
    });
    expect(JSON.stringify(rpc.mock.calls)).not.toContain('When is formal?');
  });
});
