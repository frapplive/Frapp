import { AI_MODEL_CATALOG } from '#domain/constants/ai-model-catalog';
import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { assertContentFreeProperties } from '@repo/validation';
import { z } from 'zod';
import type { IAiConsentCheck } from '#domain/adapters/ai-consent-check.interface';
import type { IAiSpendReservation } from '#domain/adapters/ai-spend-reservation.interface';
import type {
  AiUsageRecord,
  IAiUsageRecorder,
} from '#domain/adapters/ai-usage-recorder.interface';
import {
  LanguageModelError,
  type ILanguageModel,
  type ILanguageModelRegistry,
  type LanguageModelRequest,
} from '#domain/adapters/language-model.interface';
import {
  ScriptedLanguageModel,
  type ScriptedReplies,
} from '../../../infrastructure/ai/scripted-language-model';
import { buildSentryOptions } from '../../../infrastructure/observability/sentry-options';
import type { AnalyticsService } from '../analytics.service';
import {
  AiGatewayService,
  type AiAgentStreamEvent,
} from './ai-gateway.service';
import {
  AI_CALL_EVENT,
  AiTelemetryService,
  type IAiTelemetry,
} from './ai-telemetry.service';

const CONTEXT = { chapterId: 'chapter-1', actingUserId: 'user-1' };
const MINUTES = {
  id: 'doc-minutes',
  title: 'Minutes',
  text: 'Formal is April 12.',
};
const DraftSchema = z.object({
  title: z.string(),
  motions: z.array(z.string()),
});
const DRAFT = {
  promptVersion: 'minutes-draft@v1',
  system: 'Draft minutes.',
  messages: [{ role: 'user' as const, content: 'notes' }],
  schema: DraftSchema,
};
const DRAFTED = {
  text: '{}',
  object: { title: 'Chapter', motions: ['Adjourn'] },
};
const TOOL = {
  name: 'search_messages',
  description: 'Finds messages.',
  inputSchema: { type: 'object', properties: {} },
};
const QUESTION = {
  promptVersion: 'ask.agent@v1',
  system: 'You are Frapp Intelligence.',
  messages: [{ role: 'user' as const, content: 'What do I owe?' }],
  tools: [TOOL],
  context: [{ id: 'asker', title: 'The member asking', text: 'Jordan.' }],
  rounds: [],
};
const CALL = { id: 'call-1', name: 'search_messages', input: { q: 'x' } };

/**
 * The settings `isAiEnabled` reads. A spec turns AI on with the scripted
 * adapter, and off by clearing every one, and puts them back afterwards.
 */
const AI_SETTINGS = [
  'AI_PROVIDER',
  'ANTHROPIC_API_KEY',
  'GOOGLE_VERTEX_PROJECT',
  'GOOGLE_VERTEX_CREDENTIALS_JSON',
] as const;

function saveAiSettings(): () => void {
  const saved = AI_SETTINGS.map((name) => [name, process.env[name]] as const);
  return () => {
    for (const [name, value] of saved) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  };
}

function turnAiOff(): void {
  for (const name of AI_SETTINGS) delete process.env[name];
}

interface Harness {
  gateway: AiGatewayService;
  steps: string[];
  records: AiUsageRecord[];
  requests: LanguageModelRequest[];
  consent: jest.Mocked<IAiConsentCheck>;
  spend: jest.Mocked<IAiSpendReservation>;
  recorder: jest.Mocked<IAiUsageRecorder>;
  telemetry: jest.Mocked<IAiTelemetry>;
  registry: jest.Mocked<ILanguageModelRegistry>;
}

function harness(
  scripts: ScriptedReplies = {},
  options: { model?: ILanguageModel | null } = {},
): Harness {
  const steps: string[] = [];
  const records: AiUsageRecord[] = [];
  const requests: LanguageModelRequest[] = [];

  const scripted = new ScriptedLanguageModel(
    Object.fromEntries(
      Object.entries(scripts).map(([task, handler]) => [
        task,
        (request: LanguageModelRequest) => {
          steps.push('model');
          requests.push(request);
          return handler(request);
        },
      ]),
    ),
  );
  const model = options.model === undefined ? scripted : options.model;

  const registry: jest.Mocked<ILanguageModelRegistry> = {
    resolve: jest.fn().mockReturnValue(model),
  };
  const consent: jest.Mocked<IAiConsentCheck> = {
    check: jest.fn().mockImplementation(() => {
      steps.push('consent');
      return Promise.resolve({ allowed: true });
    }),
  };
  const spend: jest.Mocked<IAiSpendReservation> = {
    reserve: jest.fn().mockImplementation(() => {
      steps.push('reserve');
      return Promise.resolve({ granted: true, reservationId: 'res-1' });
    }),
    hasRoom: jest.fn().mockResolvedValue(true),
    isOpen: jest.fn().mockResolvedValue(true),
    release: jest.fn().mockResolvedValue(undefined),
  };
  const recorder: jest.Mocked<IAiUsageRecorder> = {
    record: jest.fn().mockImplementation((record: AiUsageRecord) => {
      steps.push('record');
      records.push(record);
      return Promise.resolve();
    }),
  };
  const telemetry: jest.Mocked<IAiTelemetry> = {
    inSpan: jest
      .fn()
      .mockImplementation((_call, run: () => Promise<unknown>) =>
        run(),
      ) as jest.Mocked<IAiTelemetry>['inSpan'],
    callFinished: jest.fn().mockImplementation(() => {
      steps.push('event');
      return Promise.resolve();
    }),
  };

  return {
    gateway: new AiGatewayService(
      registry,
      consent,
      spend,
      recorder,
      telemetry,
    ),
    steps,
    records,
    requests,
    consent,
    spend,
    recorder,
    telemetry,
    registry,
  };
}

/** The model the harness's registry hands the gateway. */
function modelOf(h: { registry: { resolve: unknown } }): ILanguageModel {
  return (h.registry.resolve as () => ILanguageModel)();
}

async function collect(
  stream: AsyncIterable<AiAgentStreamEvent>,
): Promise<AiAgentStreamEvent[]> {
  const events: AiAgentStreamEvent[] = [];
  for await (const event of stream) events.push(event);
  return events;
}

describe('AiGatewayService', () => {
  let restoreAiSettings: () => void;
  beforeAll(() => {
    restoreAiSettings = saveAiSettings();
  });
  beforeEach(() => {
    process.env.AI_PROVIDER = 'scripted';
  });
  afterAll(() => restoreAiSettings());

  describe('deciding whether a call is made', () => {
    it('makes no call and asks no seam when the server has no AI', async () => {
      turnAiOff();
      const h = harness();

      await expect(
        h.gateway.generateObject('minutes.draft', DRAFT, CONTEXT),
      ).resolves.toEqual({ status: 'unavailable', reason: 'disabled' });
      await expect(
        h.gateway.embed(
          'corpus.embed',
          { texts: ['a'], promptVersion: 'embed@v1' },
          CONTEXT,
        ),
      ).resolves.toEqual({ status: 'unavailable', reason: 'disabled' });
      await expect(
        collect(h.gateway.streamAgentRound('ask.agent', QUESTION, CONTEXT)),
      ).resolves.toEqual([
        {
          type: 'end',
          result: { status: 'unavailable', reason: 'disabled' },
        },
      ]);

      expect(h.registry.resolve).not.toHaveBeenCalled();
      expect(h.steps).toEqual([]);
    });

    it('is not available when the task has no adapter here, before asking any seam', async () => {
      const h = harness({}, { model: null });
      await expect(
        h.gateway.generateObject('minutes.draft', DRAFT, CONTEXT),
      ).resolves.toEqual({ status: 'unavailable', reason: 'not_configured' });
      expect(h.registry.resolve).toHaveBeenCalledWith('anthropic');
      expect(h.steps).toEqual([]);
    });

    it('routes a task to the provider the catalog names', async () => {
      const h = harness();
      await h.gateway.embed(
        'corpus.embed',
        { texts: ['a'], promptVersion: 'embed@v1' },
        CONTEXT,
      );
      expect(h.registry.resolve).toHaveBeenCalledWith('google');
    });

    it.each(['chapter_off', 'member_declined'] as const)(
      'stops at consent (%s): nothing reserved, sent or recorded',
      async (reason) => {
        const h = harness({ 'minutes.draft': () => DRAFTED });
        h.consent.check.mockResolvedValue({ allowed: false, reason });

        await expect(
          h.gateway.generateObject('minutes.draft', DRAFT, CONTEXT),
        ).resolves.toEqual({
          status: 'unavailable',
          reason: 'consent',
          detail: reason,
        });
        expect(h.spend.reserve).not.toHaveBeenCalled();
        expect(h.steps).toEqual([]);
      },
    );

    it.each(['chapter_cap', 'member_cap', 'platform_cap'] as const)(
      'stops at the caps (%s): nothing sent or recorded',
      async (reason) => {
        const h = harness({ 'minutes.draft': () => DRAFTED });
        h.spend.reserve.mockResolvedValue({ granted: false, reason });

        await expect(
          h.gateway.generateObject('minutes.draft', DRAFT, CONTEXT),
        ).resolves.toEqual({
          status: 'unavailable',
          reason: 'spend_cap',
          detail: reason,
        });
        expect(h.steps).toEqual(['consent']);
        expect(h.recorder.record).not.toHaveBeenCalled();
      },
    );

    it('refuses a task asked for the wrong kind of result', async () => {
      const h = harness();
      await expect(
        h.gateway.generateObject('ask.agent' as never, DRAFT, CONTEXT),
      ).rejects.toThrow('AI task ask.agent is agent, not structured');
      expect(h.steps).toEqual([]);
    });
  });

  describe('a call that is made', () => {
    it('runs consent, the reservation, the model, the ledger, then the event', async () => {
      const h = harness({ 'minutes.draft': () => DRAFTED });
      await h.gateway.generateObject('minutes.draft', DRAFT, CONTEXT);
      expect(h.steps).toEqual([
        'consent',
        'reserve',
        'model',
        'record',
        'event',
      ]);
    });

    it('describes the call to each seam from the catalog, with no text', async () => {
      const h = harness({ 'minutes.draft': () => DRAFTED });
      await h.gateway.generateObject('minutes.draft', DRAFT, {
        ...CONTEXT,
        runId: 'run-9',
      });

      const call = {
        chapterId: 'chapter-1',
        actingUserId: 'user-1',
        runId: 'run-9',
        task: 'minutes.draft',
        family: 'meetings',
        // The adapter that answered, which here is the scripted one: a canned
        // reply is not recorded as Anthropic's.
        provider: 'scripted',
        model: 'claude-opus-5-5',
        promptVersion: 'minutes-draft@v1',
      };
      expect(h.consent.check).toHaveBeenCalledWith(call);
      // "Draft minutes." and "notes", at four characters a token; the ceiling
      // is the catalog's 32,000 at $20/M on top of the input at $4/M.
      expect(h.spend.reserve).toHaveBeenCalledWith(call, {
        inputTokens: 5,
        maxOutputTokens: 32_000,
        maxCostMicroUsd: 640_020,
      });
      expect(h.records).toEqual([
        {
          ...call,
          reservationId: 'res-1',
          outcome: 'completed',
          errorKind: null,
          inputTokens: 5,
          outputTokens: 1,
          cachedInputTokens: 0,
          costMicroUsd: 40,
          latencyMs: expect.any(Number) as number,
        },
      ]);
      expect(h.telemetry.callFinished).toHaveBeenCalledWith(h.records[0], {
        kind: 'structured',
        streamed: false,
        citationsKept: 0,
        citationsDropped: 0,
      });
    });

    it('builds the request from the catalog, not from the caller', async () => {
      const h = harness({ 'minutes.draft': () => DRAFTED });
      await h.gateway.generateObject('minutes.draft', DRAFT, CONTEXT);
      expect(h.requests[0]).toEqual({
        kind: 'structured',
        task: 'minutes.draft',
        model: 'claude-opus-5-5',
        system: 'Draft minutes.',
        messages: DRAFT.messages,
        maxOutputTokens: 32_000,
        effort: 'high',
        schema: z.toJSONSchema(DraftSchema),
      });
      expect(h.requests[0]).not.toHaveProperty('cache');
    });

    it('settles cached reads and cache writes at the catalog cache rates', async () => {
      const cached: ILanguageModel = {
        provider: 'anthropic',
        generate: () =>
          Promise.resolve({
            outcome: 'completed',
            text: '{}',
            object: { title: 'Formal', motions: [] },
            citations: [],
            truncated: false,
            usage: {
              // 1,000 uncached ($2/M) + 2,000 write ($2.50/M) + 14,000 read ($0.10/M)
              // + 500 output ($10/M) = 2,000 + 5,000 + 1,400 + 5,000 = 13,400 micro-USD.
              inputTokens: 17_000,
              outputTokens: 500,
              cachedInputTokens: 14_000,
              cacheCreationInputTokens: 2_000,
            },
          }),
        // eslint-disable-next-line require-yield
        stream: async function* () {
          await Promise.resolve();
        },
        embed: () => Promise.reject(new Error('unused')),
      };
      const h = harness({}, { model: cached });

      // A Sonnet task, priced at Sonnet's rates.
      await h.gateway.generateObject('chat.catch-up', DRAFT, CONTEXT);

      expect(h.records[0]).toMatchObject({
        inputTokens: 17_000,
        outputTokens: 500,
        cachedInputTokens: 14_000,
        costMicroUsd: 13_400,
      });
    });
  });

  describe('generateObject', () => {
    it('returns the value the schema parsed, and sends the schema as JSON Schema', async () => {
      const h = harness({
        'minutes.draft': () => ({
          text: '{}',
          object: { title: 'Chapter', motions: ['Adjourn'] },
        }),
      });

      const result = await h.gateway.generateObject(
        'minutes.draft',
        DRAFT,
        CONTEXT,
      );

      expect(result).toEqual({
        status: 'ok',
        value: { title: 'Chapter', motions: ['Adjourn'] },
        usage: expect.any(Object) as unknown,
      });
      expect(h.requests[0]).toMatchObject({
        kind: 'structured',
        system: 'Draft minutes.',
        maxOutputTokens: 32_000,
        effort: 'high',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            motions: { type: 'array', items: { type: 'string' } },
          },
          required: ['title', 'motions'],
        },
      });
      expect(h.requests[0]).not.toHaveProperty('cache');
      expect(h.records[0]).toMatchObject({ outcome: 'completed' });
    });

    it('passes cache: true and reserves estimated input at the write rate for backwork.fill', async () => {
      const h = harness({
        'backwork.fill': () => ({
          text: '{}',
          object: { title: 'Exam 1', motions: [] },
        }),
      });

      await h.gateway.generateObject(
        'backwork.fill',
        {
          promptVersion: 'backwork-fill@v1',
          system: 'a'.repeat(400),
          messages: [{ role: 'user', content: 'b'.repeat(400) }],
          schema: DraftSchema,
        },
        CONTEXT,
      );

      expect(h.requests[0]).toMatchObject({
        kind: 'structured',
        task: 'backwork.fill',
        cache: true,
      });
      // 801 chars ("aaa...\nbbb...") -> ceil(801 / 4) = 201 input tokens at
      // Sonnet's $2.50/M write rate (502.5) + 800 output at $10/M (8,000)
      // = 8,502.5 -> ceil = 8,503 micro-USD.
      expect(h.spend.reserve).toHaveBeenCalledWith(expect.any(Object), {
        inputTokens: 201,
        maxOutputTokens: 800,
        maxCostMicroUsd: 8_503,
      });
    });

    it('answers invalid_output when the value does not match, and still records the cost', async () => {
      const h = harness({
        'minutes.draft': () => ({ text: '{}', object: { title: 7 } }),
      });
      await expect(
        h.gateway.generateObject('minutes.draft', DRAFT, CONTEXT),
      ).resolves.toEqual({ status: 'invalid_output' });
      expect(h.records).toHaveLength(1);
      expect(h.records[0]).toMatchObject({
        outcome: 'invalid_output',
        errorKind: null,
      });
      expect(h.records[0].inputTokens).toBeGreaterThan(0);
    });

    it('answers invalid_output when the adapter could not read the reply as JSON', async () => {
      const h = harness({
        'minutes.draft': () => ({ fail: 'invalid_output' }),
      });
      await expect(
        h.gateway.generateObject('minutes.draft', DRAFT, CONTEXT),
      ).resolves.toEqual({ status: 'invalid_output' });
      expect(h.records[0]).toMatchObject({ outcome: 'invalid_output' });
    });

    it('records what an unreadable reply cost when the adapter says', async () => {
      const billed: ILanguageModel = {
        provider: 'anthropic',
        generate: () =>
          Promise.reject(
            new LanguageModelError('invalid_output', 'anthropic', {
              usage: {
                inputTokens: 900,
                outputTokens: 16_000,
                cachedInputTokens: 0,
                cacheCreationInputTokens: 0,
              },
            }),
          ),
        // eslint-disable-next-line require-yield
        stream: async function* () {
          await Promise.resolve();
        },
        embed: () => Promise.reject(new Error('unused')),
      };
      const h = harness({}, { model: billed });
      await expect(
        h.gateway.generateObject('minutes.draft', DRAFT, CONTEXT),
      ).resolves.toEqual({ status: 'invalid_output' });
      expect(h.records[0]).toMatchObject({
        outcome: 'invalid_output',
        inputTokens: 900,
        outputTokens: 16_000,
        costMicroUsd: 323_600,
      });
    });

    it('reserves nothing for a schema JSON Schema cannot express', async () => {
      const h = harness({
        'minutes.draft': () => ({ text: '{}', object: {} }),
      });
      await expect(
        h.gateway.generateObject(
          'minutes.draft',
          { ...DRAFT, schema: z.object({ heldOn: z.date() }) },
          CONTEXT,
        ),
      ).rejects.toThrow();
      expect(h.steps).toEqual([]);
    });
    it('returns a provider refusal as a result, and records what it cost', async () => {
      const h = harness({
        'minutes.draft': () => ({ refuse: { category: 'policy' } }),
      });
      await expect(
        h.gateway.generateObject('minutes.draft', DRAFT, CONTEXT),
      ).resolves.toEqual({ status: 'refused', category: 'policy' });
      expect(h.records[0]).toMatchObject({
        outcome: 'refused',
        outputTokens: 0,
      });
      expect(h.records[0].inputTokens).toBeGreaterThan(0);
    });

    it('throws a provider failure, after settling the reservation', async () => {
      const h = harness({ 'minutes.draft': () => ({ fail: 'rate_limited' }) });

      const error = await h.gateway
        .generateObject('minutes.draft', DRAFT, CONTEXT)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(LanguageModelError);
      expect(error).toMatchObject({ kind: 'rate_limited', retryable: true });
      expect(h.records).toEqual([
        expect.objectContaining({
          reservationId: 'res-1',
          outcome: 'error',
          errorKind: 'rate_limited',
          inputTokens: 0,
          outputTokens: 0,
          costMicroUsd: 0,
        }),
      ]);
      expect(h.steps).toEqual([
        'consent',
        'reserve',
        'model',
        'record',
        'event',
      ]);
    });

    it('replaces an error that is not the port’s own', async () => {
      const broken: ILanguageModel = {
        provider: 'anthropic',
        generate: () =>
          Promise.reject(new TypeError('prompt was: notes from chapter')),
        stream: () => {
          throw new Error('unused');
        },
        embed: () => Promise.reject(new Error('unused')),
      };
      const h = harness({}, { model: broken });

      const error = await h.gateway
        .generateObject('minutes.draft', DRAFT, CONTEXT)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(LanguageModelError);
      expect(error).toMatchObject({ kind: 'unknown', provider: 'anthropic' });
      expect((error as Error).message).not.toContain('notes');
      expect(h.records[0]).toMatchObject({
        outcome: 'error',
        errorKind: 'unknown',
      });
    });

    it('keeps the sanitized provider error and logs a warning when recording a failed call rejects (#8387)', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const h = harness({ 'minutes.draft': () => ({ fail: 'overloaded' }) });
      h.recorder.record.mockRejectedValue(
        new RangeError('row for user-1 failed'),
      );

      const error = await h.gateway
        .generateObject('minutes.draft', DRAFT, CONTEXT)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(LanguageModelError);
      expect(error).toMatchObject({ kind: 'overloaded', retryable: true });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toBe(
        'AI usage record failed for a failed call (task minutes.draft, RangeError)',
      );
      expect(warn.mock.calls[0][0]).not.toContain('row for user-1 failed');
      warn.mockRestore();
    });

    it('still throws when recording a completed call rejects (#8387)', async () => {
      const h = harness({ 'minutes.draft': () => DRAFTED });
      const dbError = new Error('ledger write failed');
      h.recorder.record.mockRejectedValue(dbError);

      await expect(
        h.gateway.generateObject('minutes.draft', DRAFT, CONTEXT),
      ).rejects.toBe(dbError);
    });
  });

  describe('streamAgentRound', () => {
    const agentEvents = async (stream: AsyncIterable<unknown>) => {
      const events: { type: string; result?: unknown }[] = [];
      for await (const event of stream) events.push(event as never);
      return events;
    };

    it('offers the tools, hands back the calls and what to replay, and runs none', async () => {
      const h = harness({
        'ask.agent': () => ({ text: '', toolCalls: [CALL] }),
      });

      const events = await agentEvents(
        h.gateway.streamAgentRound('ask.agent', QUESTION, CONTEXT),
      );

      expect(h.requests[0]).toMatchObject({
        kind: 'agent',
        tools: [TOOL],
        context: QUESTION.context,
        rounds: [],
        cache: true,
        // From the catalog, not the caller.
        model: AI_MODEL_CATALOG['ask.agent'].model,
        effort: 'medium',
        maxOutputTokens: 4_000,
      });
      expect(events.at(-1)?.result).toMatchObject({
        status: 'ok',
        toolCalls: [CALL],
        replay: { calls: [CALL] },
      });
      // One model call, one ledger row: a round is not a loop.
      expect(h.steps).toEqual([
        'consent',
        'reserve',
        'model',
        'record',
        'event',
      ]);
      // Estimated input is reserved at Sonnet's $2.50/M cache-write rate,
      // plus 4,000 maxOutputTokens at $10/M (40,000 micro-USD).
      const [, reserved] = h.spend.reserve.mock.calls[0] as [
        unknown,
        {
          inputTokens: number;
          maxOutputTokens: number;
          maxCostMicroUsd: number;
        },
      ];
      expect(reserved.maxOutputTokens).toBe(4_000);
      expect(reserved.maxCostMicroUsd).toBe(
        Math.ceil(reserved.inputTokens * 2.5 + 4_000 * 10),
      );
    });

    it('runs a round the member asked more thought of at the catalog’s higher effort', async () => {
      const h = harness({
        'ask.agent': () => ({ text: '', toolCalls: [CALL] }),
      });
      await agentEvents(
        h.gateway.streamAgentRound(
          'ask.agent',
          { ...QUESTION, more: true },
          CONTEXT,
        ),
      );
      // What that means stays the catalog's to say, not the caller's: more
      // effort, and more room, since thinking is spent from the same tokens.
      expect(h.requests[0]).toMatchObject({
        model: AI_MODEL_CATALOG['ask.agent'].model,
        effort: 'high',
        maxOutputTokens: 8_000,
      });
      // And it is reserved at that ceiling, before the call is made.
      expect(h.spend.reserve).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ maxOutputTokens: 8_000 }),
      );
    });

    it('checks a citation against what the rounds returned, and nothing else', async () => {
      const h = harness({
        'ask.agent': () => ({
          text: 'You owe $450.',
          citations: [
            { sourceId: 'message:m1', quote: 'dues are $450' },
            { sourceId: 'message:m1', quote: 'dues are $900' },
            // Read beside the question, never a source.
            { sourceId: 'asker', quote: 'Jordan.' },
          ],
        }),
      });

      const events = await agentEvents(
        h.gateway.streamAgentRound(
          'ask.agent',
          {
            ...QUESTION,
            rounds: [
              {
                replay: { calls: [CALL] },
                results: [
                  {
                    callId: 'call-1',
                    note: null,
                    sources: [
                      {
                        id: 'message:m1',
                        title: '#general',
                        text: 'Sam Park: dues are $450',
                      },
                    ],
                  },
                ],
              },
            ],
          },
          CONTEXT,
        ),
      );

      expect(events.at(-1)?.result).toMatchObject({
        status: 'ok',
        text: 'You owe $450.',
        toolCalls: [],
        citations: [{ sourceId: 'message:m1', quote: 'dues are $450' }],
        droppedCitations: 2,
      });
      expect(h.telemetry.callFinished).toHaveBeenCalledWith(expect.anything(), {
        kind: 'agent',
        streamed: true,
        citationsKept: 1,
        citationsDropped: 2,
      });
    });

    it('keeps a citation whose quote is a whole short line of a returned source', async () => {
      const h = harness({
        'ask.agent': () => ({
          text: 'The front door code is 4821#.',
          citations: [{ sourceId: 'message:m1', quote: '4821#' }],
        }),
      });

      const events = await agentEvents(
        h.gateway.streamAgentRound(
          'ask.agent',
          {
            ...QUESTION,
            rounds: [
              {
                replay: { calls: [CALL] },
                results: [
                  {
                    callId: 'call-1',
                    note: null,
                    sources: [
                      {
                        id: 'message:m1',
                        title: '#house',
                        text: 'Door code:\n4821#\nPlease lock up.',
                      },
                    ],
                  },
                ],
              },
            ],
          },
          CONTEXT,
        ),
      );

      expect(events.at(-1)?.result).toMatchObject({
        status: 'ok',
        text: 'The front door code is 4821#.',
        toolCalls: [],
        citations: [{ sourceId: 'message:m1', quote: '4821#' }],
        droppedCitations: 0,
      });
    });

    it('reserves for everything the round sends: the results so far and the tools', async () => {
      const first = harness({ 'ask.agent': () => ({ text: 'ok' }) });
      await agentEvents(
        first.gateway.streamAgentRound('ask.agent', QUESTION, CONTEXT),
      );
      const later = harness({ 'ask.agent': () => ({ text: 'ok' }) });
      await agentEvents(
        later.gateway.streamAgentRound(
          'ask.agent',
          {
            ...QUESTION,
            rounds: [
              {
                replay: null,
                results: [
                  {
                    callId: 'call-1',
                    note: null,
                    sources: [
                      { id: 's', title: 't', text: 'word '.repeat(2_000) },
                    ],
                  },
                ],
              },
            ],
          },
          CONTEXT,
        ),
      );
      // The model's own earlier turn is sent back too, and is paid for.
      const replayed = harness({ 'ask.agent': () => ({ text: 'ok' }) });
      await agentEvents(
        replayed.gateway.streamAgentRound(
          'ask.agent',
          {
            ...QUESTION,
            rounds: [
              {
                replay: [{ type: 'thinking', thinking: 'word '.repeat(2_000) }],
                results: [{ callId: 'call-1', note: null, sources: [] }],
              },
            ],
          },
          CONTEXT,
        ),
      );

      const reserved = (h: Harness) =>
        (h.spend.reserve.mock.calls[0][1] as { inputTokens: number })
          .inputTokens;
      expect(reserved(later)).toBeGreaterThan(reserved(first) + 1_000);
      expect(reserved(replayed)).toBeGreaterThan(reserved(first) + 1_000);
    });

    it('makes no call past a cap, and says which', async () => {
      const h = harness({ 'ask.agent': () => ({ text: 'never' }) });
      h.spend.reserve.mockResolvedValue({
        granted: false,
        reason: 'member_cap',
      });

      const events = await agentEvents(
        h.gateway.streamAgentRound('ask.agent', QUESTION, CONTEXT),
      );

      expect(events).toEqual([
        {
          type: 'end',
          result: {
            status: 'unavailable',
            reason: 'spend_cap',
            detail: 'member_cap',
          },
        },
      ]);
      expect(h.steps).not.toContain('model');
    });

    it('yields the text as it is written, then the checked result, and records once', async () => {
      const h = harness({
        'ask.agent': () => ({
          text: 'Formal is April 12.',
          citations: [
            { sourceId: 'doc-minutes', quote: 'Formal is April 12.' },
            { sourceId: 'doc-minutes', quote: 'made up' },
          ],
        }),
      });

      const events = await collect(
        h.gateway.streamAgentRound(
          'ask.agent',
          {
            ...QUESTION,
            rounds: [
              {
                replay: { calls: [CALL] },
                results: [{ callId: 'call-1', note: null, sources: [MINUTES] }],
              },
            ],
          },
          CONTEXT,
        ),
      );

      const text = events.flatMap((e) => (e.type === 'text' ? [e.delta] : []));
      expect(text.join('')).toBe('Formal is April 12.');
      expect(events.at(-1)).toEqual({
        type: 'end',
        result: expect.objectContaining({
          status: 'ok',
          citations: [
            { sourceId: 'doc-minutes', quote: 'Formal is April 12.' },
          ],
          droppedCitations: 1,
        }) as unknown,
      });
      expect(h.records).toHaveLength(1);
      expect(h.records[0]).toMatchObject({ outcome: 'completed' });
    });

    it('returns a provider refusal as a result, and records what it cost', async () => {
      const h = harness({
        'ask.agent': () => ({ refuse: { category: 'policy' } }),
      });
      await expect(
        collect(h.gateway.streamAgentRound('ask.agent', QUESTION, CONTEXT)),
      ).resolves.toEqual([
        { type: 'end', result: { status: 'refused', category: 'policy' } },
      ]);
      expect(h.records[0]).toMatchObject({
        outcome: 'refused',
        outputTokens: 0,
      });
      expect(h.records[0].inputTokens).toBeGreaterThan(0);
    });

    it('settles the reservation when the reader leaves before the end', async () => {
      const h = harness({
        'ask.agent': () => ({ text: 'one two three four' }),
      });

      for await (const event of h.gateway.streamAgentRound(
        'ask.agent',
        QUESTION,
        CONTEXT,
      )) {
        expect(event.type).toBe('text');
        break;
      }

      expect(h.records).toEqual([
        expect.objectContaining({
          reservationId: 'res-1',
          outcome: 'error',
          errorKind: 'aborted',
        }),
      ]);
    });

    it('says so, without the error text, when an abandoned stream cannot be recorded', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const h = harness({
        'ask.agent': () => ({ text: 'one two three four' }),
      });
      h.recorder.record.mockRejectedValue(new Error('row for user-1 failed'));

      for await (const event of h.gateway.streamAgentRound(
        'ask.agent',
        QUESTION,
        CONTEXT,
      )) {
        expect(event.type).toBe('text');
        break;
      }

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toBe(
        'AI usage record failed for an abandoned stream (task ask.agent, Error)',
      );
      warn.mockRestore();
    });

    it('marks its event as a streamed agent round, so its counts stay off the request span', async () => {
      const h = harness({ 'ask.agent': () => ({ text: 'ok' }) });
      await collect(h.gateway.streamAgentRound('ask.agent', QUESTION, CONTEXT));
      expect(h.telemetry.inSpan).not.toHaveBeenCalled();
      expect(h.telemetry.callFinished).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ kind: 'agent', streamed: true }),
      );
    });

    it('throws a failure mid-stream, recorded once', async () => {
      const h = harness({ 'ask.agent': () => ({ fail: 'overloaded' }) });
      await expect(
        collect(h.gateway.streamAgentRound('ask.agent', QUESTION, CONTEXT)),
      ).rejects.toMatchObject({ kind: 'overloaded' });
      expect(h.records).toEqual([
        expect.objectContaining({ outcome: 'error', errorKind: 'overloaded' }),
      ]);
    });

    it('keeps the sanitized provider error and logs a warning when recording a failed stream rejects (#8387)', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const h = harness({ 'ask.agent': () => ({ fail: 'overloaded' }) });
      h.recorder.record.mockRejectedValue(
        new TypeError('row for user-1 failed'),
      );

      const error = await collect(
        h.gateway.streamAgentRound('ask.agent', QUESTION, CONTEXT),
      ).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(LanguageModelError);
      expect(error).toMatchObject({ kind: 'overloaded', retryable: true });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toBe(
        'AI usage record failed for a failed call (task ask.agent, TypeError)',
      );
      expect(warn.mock.calls[0][0]).not.toContain('row for user-1 failed');
      warn.mockRestore();
    });

    it('still throws when recording a completed stream rejects (#8387)', async () => {
      const h = harness({ 'ask.agent': () => ({ text: 'ok' }) });
      const dbError = new Error('ledger write failed');
      h.recorder.record.mockRejectedValue(dbError);

      await expect(
        collect(h.gateway.streamAgentRound('ask.agent', QUESTION, CONTEXT)),
      ).rejects.toBe(dbError);
    });

    it('replaces an error that is not the port’s own, mid-stream too', async () => {
      const leaky: ILanguageModel = {
        provider: 'anthropic',
        generate: () => Promise.reject(new Error('unused')),
        // eslint-disable-next-line require-yield
        stream: async function* () {
          await Promise.resolve();
          throw new TypeError('cannot read "What do I owe?"');
        },
        embed: () => Promise.reject(new Error('unused')),
      };
      const h = harness({}, { model: leaky });
      const error = await collect(
        h.gateway.streamAgentRound('ask.agent', QUESTION, CONTEXT),
      ).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(LanguageModelError);
      expect(error).toMatchObject({ kind: 'unknown' });
      expect((error as Error).message).not.toContain('owe');
      expect(h.records).toEqual([
        expect.objectContaining({ outcome: 'error', errorKind: 'unknown' }),
      ]);
    });

    it('treats a stream that ends without its result as a failure', async () => {
      const silent: ILanguageModel = {
        provider: 'anthropic',
        generate: () => Promise.reject(new Error('unused')),
        // eslint-disable-next-line require-yield
        stream: async function* () {
          await Promise.resolve();
        },
        embed: () => Promise.reject(new Error('unused')),
      };
      const h = harness({}, { model: silent });
      await expect(
        collect(h.gateway.streamAgentRound('ask.agent', QUESTION, CONTEXT)),
      ).rejects.toMatchObject({ kind: 'unknown' });
      expect(h.records).toHaveLength(1);
    });
  });

  describe('embed', () => {
    it('returns one vector per text at the catalog’s width', async () => {
      const h = harness();
      const result = await h.gateway.embed(
        'corpus.embed',
        { texts: ['bylaws', 'minutes'], promptVersion: 'embed@v1' },
        CONTEXT,
      );

      expect(result).toMatchObject({
        status: 'ok',
        model: 'gemini-embedding-001',
        dimensions: 1536,
      });
      if (result.status !== 'ok') throw new Error('unreachable');
      expect(result.vectors).toHaveLength(2);
      expect(result.vectors[0]).toHaveLength(1536);
      expect(h.spend.reserve).toHaveBeenCalledWith(
        expect.objectContaining({ task: 'corpus.embed', family: 'corpus' }),
        { inputTokens: 4, maxOutputTokens: 0, maxCostMicroUsd: 1 },
      );
      expect(h.records[0]).toMatchObject({
        outcome: 'completed',
        inputTokens: 4,
        outputTokens: 0,
      });
      expect(h.telemetry.callFinished).toHaveBeenCalledWith(expect.anything(), {
        kind: 'embedding',
        streamed: false,
        citationsKept: 0,
        citationsDropped: 0,
      });
    });

    it('passes the caller’s purpose for the text on to the model', async () => {
      const h = harness();
      const embed = jest.spyOn(modelOf(h), 'embed');
      await h.gateway.embed(
        'ask.embed-query',
        { texts: ['when are dues'], promptVersion: 'q@v1', purpose: 'query' },
        CONTEXT,
      );
      expect(embed).toHaveBeenCalledWith(
        expect.objectContaining({ purpose: 'query', dimensions: 1536 }),
      );
    });

    // #4504: indexing is the chapter's upkeep. The flag rides the call to the
    // spend seam and the ledger record, which charge it to no member's day.
    it('carries the chapter’s-upkeep flag to the spend hold and the record', async () => {
      const h = harness();
      await h.gateway.embed(
        'corpus.embed',
        { texts: ['bylaws'], promptVersion: 'i@v1', purpose: 'document' },
        { ...CONTEXT, runId: 'run-9', chapterUpkeep: true },
      );
      expect(h.spend.reserve).toHaveBeenCalledWith(
        expect.objectContaining({ chapterUpkeep: true, runId: 'run-9' }),
        expect.anything(),
      );
      expect(h.records[0]).toMatchObject({ chapterUpkeep: true });
    });

    // The consent rule (#4308): indexing a chapter's own records needs only
    // the chapter's switch, and a question needs the asker's own Yes. The
    // two embedding tasks sit in different families so that rule can tell
    // them apart from the descriptor alone.
    it('a member who said No gets no question embedded, and indexing still works', async () => {
      const h = harness();
      h.consent.check.mockImplementation((call) =>
        Promise.resolve(
          call.family === 'corpus'
            ? { allowed: true }
            : { allowed: false, reason: 'member_declined' },
        ),
      );
      const embed = jest.spyOn(modelOf(h), 'embed');

      const question = await h.gateway.embed(
        'ask.embed-query',
        { texts: ['when are dues'], promptVersion: 'q@v1', purpose: 'query' },
        CONTEXT,
      );
      expect(question).toMatchObject({
        status: 'unavailable',
        reason: 'consent',
      });
      expect(embed).not.toHaveBeenCalled();

      const indexing = await h.gateway.embed(
        'corpus.embed',
        { texts: ['bylaws'], promptVersion: 'i@v1', purpose: 'document' },
        CONTEXT,
      );
      expect(indexing.status).toBe('ok');
      expect(h.consent.check).toHaveBeenLastCalledWith(
        expect.objectContaining({ task: 'corpus.embed', family: 'corpus' }),
      );
    });
  });
});

/**
 * #4306: no prompt or answer text in any log line, Sentry event or PostHog
 * event, on a call that succeeds and on one that fails.
 *
 * Everything that could carry text is real here: the installed Sentry SDK
 * with the API's own options (so the gateway's span, and the error the
 * caller's exception filter would report, travel the production scrubbers to
 * a transport that keeps them), `AiTelemetryService`, and Nest's `Logger`.
 * The assertion is on what reached each sink, serialized whole.
 */
describe('AiGatewayService leaves no text behind', () => {
  const PROMPT = 'PROMPT-CANARY brother Smith owes the chapter';
  const SOURCE = 'SOURCE-CANARY standards hearing notes';
  const ANSWER = 'ANSWER-CANARY Smith owes $900';
  const CANARIES = ['PROMPT-CANARY', 'SOURCE-CANARY', 'ANSWER-CANARY'];

  let restoreAiSettings: () => void;
  const originalSalt = process.env.ANALYTICS_HMAC_SALT;
  let envelopes: unknown[] = [];
  let logged: unknown[] = [];
  let tracked: unknown[] = [];
  let seamInputs: unknown[] = [];

  beforeAll(() => {
    restoreAiSettings = saveAiSettings();
    process.env.ANALYTICS_HMAC_SALT = 'ai-gateway-spec-salt';
    Sentry.init({
      ...buildSentryOptions('https://fixturekey@o0.ingest.example.invalid/1'),
      tracesSampleRate: 1,
      // The builder's sampler wins over `tracesSampleRate` (#3580), so it is
      // overridden too, or nine runs in ten ship no transaction to read.
      tracesSampler: () => 1,
      // The default set leaks a test environment per worker, and
      // `ContextLines` would attach this file's own source, canaries and all.
      defaultIntegrations: false,
      integrations: [Sentry.linkedErrorsIntegration()],
      transport: () => ({
        send: (envelope: unknown) => {
          envelopes.push(envelope);
          return Promise.resolve({ statusCode: 200 });
        },
        flush: () => Promise.resolve(true),
      }),
    });
  });

  beforeEach(() => {
    process.env.AI_PROVIDER = 'scripted';
    envelopes = [];
    logged = [];
    tracked = [];
    seamInputs = [];
    for (const level of ['log', 'warn', 'error', 'debug', 'verbose'] as const) {
      jest
        .spyOn(Logger.prototype, level)
        .mockImplementation((...args: unknown[]) => void logged.push(args));
      jest
        .spyOn(Logger, level)
        .mockImplementation((...args: unknown[]) => void logged.push(args));
    }
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      jest
        .spyOn(console, level)
        .mockImplementation((...args: unknown[]) => void logged.push(args));
    }
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await Sentry.close(2000);
    restoreAiSettings();
    if (originalSalt === undefined) delete process.env.ANALYTICS_HMAC_SALT;
    else process.env.ANALYTICS_HMAC_SALT = originalSalt;
  });

  function realGateway(model: ILanguageModel): AiGatewayService {
    const analytics = {
      track: (
        name: string,
        userId: string,
        options: { properties?: object },
      ) => {
        // What `AnalyticsService.track` runs before anything else.
        assertContentFreeProperties({
          name,
          properties: options.properties as never,
        });
        tracked.push({ name, userId, options });
        return Promise.resolve();
      },
    } as unknown as AnalyticsService;
    const keep =
      <T>(result: T) =>
      (...args: unknown[]): Promise<T> => {
        seamInputs.push(args);
        return Promise.resolve(result);
      };

    return new AiGatewayService(
      { resolve: () => model },
      { check: keep({ allowed: true as const }) },
      { reserve: keep({ granted: true as const, reservationId: 'res-1' }) },
      { record: keep(undefined) },
      new AiTelemetryService(analytics),
    );
  }

  const prompt = {
    promptVersion: 'minutes-draft@v1',
    system: PROMPT,
    messages: [{ role: 'user' as const, content: PROMPT }],
    schema: DraftSchema,
  };
  const round = {
    promptVersion: 'ask.agent@v1',
    system: PROMPT,
    messages: [{ role: 'user' as const, content: PROMPT }],
    tools: [TOOL],
    context: [],
    rounds: [
      {
        replay: { calls: [CALL] },
        results: [
          {
            callId: 'call-1',
            note: null,
            sources: [{ id: 'doc-1', title: 'Hearing', text: SOURCE }],
          },
        ],
      },
    ],
  };

  async function everythingThatLeft(): Promise<string> {
    await Sentry.flush(2000);
    return JSON.stringify({ envelopes, logged, tracked, seamInputs });
  }

  /** An adapter bug: an error that quotes the request, the worst case. */
  function leakyModel(): ILanguageModel {
    return {
      provider: 'anthropic',
      generate: (request) =>
        Promise.reject(
          new Error(`400 ${JSON.stringify(request)} partial answer ${ANSWER}`),
        ),
      // eslint-disable-next-line require-yield
      stream: async function* (request) {
        await Promise.resolve();
        throw new Error(
          `400 ${JSON.stringify(request)} partial answer ${ANSWER}`,
        );
      },
      embed: () => Promise.reject(new Error('unused')),
    };
  }

  it('on a call that succeeds', async () => {
    const gateway = realGateway(
      new ScriptedLanguageModel({
        'minutes.draft': () => ({
          text: ANSWER,
          object: { title: ANSWER, motions: [ANSWER] },
        }),
      }),
    );

    const result = await Sentry.startSpan({ name: 'POST /v1/minutes' }, () =>
      gateway.generateObject('minutes.draft', prompt, CONTEXT),
    );
    expect(result).toMatchObject({
      status: 'ok',
      value: { title: ANSWER },
    });

    const left = await everythingThatLeft();
    // The sinks were really reached: an event, and a transaction whose
    // gateway span kept its allowlisted keys.
    expect(tracked).toHaveLength(1);
    expect(tracked[0]).toMatchObject({ name: AI_CALL_EVENT });
    expect(left).toContain('ai.gateway.call');
    expect(left).toContain('"ai.task":"minutes.draft"');
    expect(left).toContain('"ai.outcome":"completed"');
    for (const canary of CANARIES) expect(left).not.toContain(canary);
  });

  it('on a round of a tool loop that succeeds, with its sources', async () => {
    const gateway = realGateway(
      new ScriptedLanguageModel({
        'ask.agent': () => ({
          text: ANSWER,
          citations: [{ sourceId: 'doc-1', quote: SOURCE }],
        }),
      }),
    );

    const events = await Sentry.startSpan({ name: 'POST /v1/ask' }, () =>
      collect(gateway.streamAgentRound('ask.agent', round, CONTEXT)),
    );
    expect(events.at(-1)).toMatchObject({
      type: 'end',
      result: {
        status: 'ok',
        citations: [{ sourceId: 'doc-1', quote: SOURCE }],
      },
    });

    const left = await everythingThatLeft();
    expect(tracked).toHaveLength(1);
    expect(tracked[0]).toMatchObject({
      name: AI_CALL_EVENT,
      options: {
        properties: { task: 'ask.agent', kind: 'agent', citations_kept: 1 },
      },
    });
    for (const canary of CANARIES) expect(left).not.toContain(canary);
  });

  it('on a call that fails', async () => {
    const gateway = realGateway(leakyModel());

    const error = await Sentry.startSpan({ name: 'POST /v1/minutes' }, () =>
      gateway.generateObject('minutes.draft', prompt, CONTEXT),
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LanguageModelError);
    // What the API's exception filter does with an error it did not expect.
    Sentry.captureException(error);
    new Logger('AllExceptionsFilter').error(error);

    const left = await everythingThatLeft();
    expect(tracked[0]).toMatchObject({
      options: { properties: { outcome: 'error', error_kind: 'unknown' } },
    });
    expect(left).toContain('AI provider call failed: unknown');
    expect(left).toContain('"ai.outcome":"error"');
    for (const canary of CANARIES) expect(left).not.toContain(canary);
  });

  it('on a round that fails mid-stream', async () => {
    const gateway = realGateway(leakyModel());

    const error = await Sentry.startSpan({ name: 'POST /v1/ask' }, () =>
      collect(gateway.streamAgentRound('ask.agent', round, CONTEXT)),
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LanguageModelError);
    Sentry.captureException(error);
    new Logger('AllExceptionsFilter').error(error);

    const left = await everythingThatLeft();
    expect(tracked[0]).toMatchObject({
      options: { properties: { outcome: 'error', error_kind: 'unknown' } },
    });
    expect(left).toContain('AI provider call failed: unknown');
    for (const canary of CANARIES) expect(left).not.toContain(canary);
  });
});
