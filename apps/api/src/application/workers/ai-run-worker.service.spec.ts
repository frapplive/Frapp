import { Logger } from '@nestjs/common';
import { createClient } from '@supabase/supabase-js';
import { AiRunWorkerService, withoutMessage } from './ai-run-worker.service';
import {
  AiRunFailure,
  AiRunRegistry,
  type AiRunContext,
  type AiRunHandler,
} from '../services/ai-run-registry';
import { FakeAiRunRepository } from '#test/helpers/fake-ai-run.repository';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { RbacService } from '../services/rbac.service';
import type { AiRunRef } from '#domain/entities/ai-run.entity';
import { AI_RUN_LEASE_MS, aiRunFailureMessage } from '#domain/utils/ai-runs';
import { LanguageModelError } from '#domain/adapters/language-model.interface';
import {
  currentTrips,
  runCountingTrips,
} from '../../infrastructure/observability/request-trips';
import {
  pseudonymizeChapterId,
  pseudonymizeUserId,
} from '../../infrastructure/observability/pseudonyms';
import {
  record,
  setRecordingRules,
} from '../../infrastructure/observability/rows';
import { rowsWritten } from '#test/helpers/written-rows';
import * as caught from '../../infrastructure/observability/report-caught-failure';

/**
 * The AI run worker (#4310) against an in-memory queue that keeps the
 * table's rules (`FakeAiRunRepository`), on a fake clock: each claim takes
 * `now` from the spec, and the worker's own clock is pinned to it.
 */

const CHAPTER = '11111111-1111-4111-8111-111111111111';
const OFFICER = '33333333-3333-4333-8333-333333333333';
const MEETING = '0a000000-0000-4000-8000-000000004310';
const DRAFT = '0b000000-0000-4000-8000-000000004310';
const T0 = new Date('2026-11-12T10:00:00.000Z');
const at = (ms: number) => new Date(T0.getTime() + ms);

function handler(overrides: Partial<AiRunHandler> = {}): AiRunHandler {
  return {
    kind: 'minutes_draft',
    label: 'Drafting minutes',
    actsForMember: true,
    run: jest.fn(async () => ({ draft_id: DRAFT })),
    ...overrides,
  };
}

/** A promise the spec settles by hand: a handler stuck mid-try. */
function stuck() {
  let resolve!: (value: AiRunRef) => void;
  const promise = new Promise<AiRunRef>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

/** The settings `isAiEnabled` reads: any one configured turns AI on. */
const AI_PROVIDER_KEYS = [
  'AI_PROVIDER',
  'ANTHROPIC_API_KEY',
  'GOOGLE_VERTEX_PROJECT',
  'GOOGLE_VERTEX_CREDENTIALS_JSON',
] as const;

describe('AiRunWorkerService', () => {
  const env = Object.fromEntries(
    AI_PROVIDER_KEYS.map((key) => [key, process.env[key]]),
  );
  let runs: FakeAiRunRepository;
  let members: jest.Mocked<Pick<IMemberRepository, 'findByUserAndChapter'>>;
  let registry: AiRunRegistry;
  let rbac: { memberHasAnyPermission: jest.Mock };

  const worker = (clock: Date = T0) => {
    const w = new AiRunWorkerService(
      runs,
      members as unknown as IMemberRepository,
      registry,
      rbac as unknown as RbacService,
    );
    w.now = () => clock;
    return w;
  };

  const enqueue = (overrides: Partial<{ actingUserId: string | null }> = {}) =>
    runs.enqueue({
      chapterId: CHAPTER,
      kind: 'minutes_draft',
      dedupeKey: `meeting:${MEETING}`,
      requestedBy: OFFICER,
      actingUserId: OFFICER,
      input: { meeting_id: MEETING },
      maxAttempts: 3,
      ...overrides,
    });

  beforeEach(() => {
    for (const key of AI_PROVIDER_KEYS) delete process.env[key];
    process.env.AI_PROVIDER = 'scripted';
    runs = new FakeAiRunRepository();
    members = {
      findByUserAndChapter: jest.fn().mockResolvedValue({ id: 'member' }),
    };
    registry = new AiRunRegistry();
    rbac = { memberHasAnyPermission: jest.fn().mockResolvedValue(true) };
  });

  afterAll(() => {
    for (const key of AI_PROVIDER_KEYS) {
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
    }
  });

  it('runs a queued run through its handler and records the result', async () => {
    const minutes = handler();
    registry.register(minutes);
    const queued = await enqueue();
    const w = worker();

    await expect(w.drain(T0)).resolves.toBe(1);
    await w.idle();

    const [context] = (minutes.run as jest.Mock).mock.calls[0] as [
      AiRunContext,
    ];
    expect(context.input).toEqual({ meeting_id: MEETING });
    expect(context.run).toEqual(
      expect.objectContaining({
        id: queued.id,
        chapter_id: CHAPTER,
        acting_user_id: OFFICER,
        attempt_count: 1,
      }),
    );
    expect(context.run).not.toHaveProperty('lock_token');
    expect(runs.row(queued.id)).toEqual(
      expect.objectContaining({
        status: 'succeeded',
        result_ref: { draft_id: DRAFT },
        attempt_count: 1,
        lock_token: null,
        finished_at: T0.toISOString(),
      }),
    );
  });

  it('picks up a run whose worker died once its lease runs out, and counts the try', async () => {
    const first = stuck();
    const minutes = handler({
      run: jest
        .fn()
        .mockImplementationOnce(() => first.promise)
        .mockImplementation(async () => ({ draft_id: DRAFT })),
    });
    registry.register(minutes);
    const queued = await enqueue();

    // Worker A claims and hangs, as a process that died mid-job would.
    const dying = worker(T0);
    await dying.drain(T0);
    expect(runs.row(queued.id)).toEqual(
      expect.objectContaining({ status: 'running', attempt_count: 1 }),
    );

    // Worker B, while A's lease still holds: nothing to claim.
    const rescuer = worker(at(AI_RUN_LEASE_MS - 1));
    await expect(rescuer.drain(at(AI_RUN_LEASE_MS - 1))).resolves.toBe(0);

    // After the lease ran out, B takes it over as try 2 and finishes it.
    const later = at(AI_RUN_LEASE_MS);
    const rescued = worker(later);
    await expect(rescued.drain(later)).resolves.toBe(1);
    await rescued.idle();
    expect(runs.row(queued.id)).toEqual(
      expect.objectContaining({ status: 'succeeded', attempt_count: 2 }),
    );

    // A wakes up with an answer, but its token is stale: nothing is written.
    first.resolve({ draft_id: MEETING });
    await dying.idle();
    expect(runs.row(queued.id).result_ref).toEqual({ draft_id: DRAFT });
  });

  it('a run whose workers keep dying fails after its tries, with a reason a person can read', async () => {
    registry.register(
      handler({ run: () => new Promise<never>(() => undefined) }),
    );
    const queued = await enqueue();

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const now = at(attempt * AI_RUN_LEASE_MS);
      await worker(now).drain(now);
      expect(runs.row(queued.id).attempt_count).toBe(attempt + 1);
    }
    const end = at(3 * AI_RUN_LEASE_MS);
    await expect(worker(end).drain(end)).resolves.toBe(0);

    const failed = runs.row(queued.id);
    expect(failed).toEqual(
      expect.objectContaining({
        status: 'failed',
        failure_reason: 'attempts_exhausted',
        attempt_count: 3,
      }),
    );
    expect(aiRunFailureMessage('attempts_exhausted', failed.max_attempts)).toBe(
      'It stopped after 3 tries that did not finish.',
    );
  });

  it('tries a failed try again after a pause, and stops after the last try', async () => {
    const run = jest.fn(async () => {
      throw new AiRunFailure('handler_failed', 'provider answered 529', true);
    });
    registry.register(handler({ run }));
    const queued = await enqueue();

    let now = T0;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const w = worker(now);
      await expect(w.drain(now)).resolves.toBe(1);
      await w.idle();
      if (attempt < 3) {
        const paused = runs.row(queued.id);
        expect(paused).toEqual(
          expect.objectContaining({ status: 'queued', lock_token: null }),
        );
        // Not claimable during the pause.
        await expect(worker(now).drain(now)).resolves.toBe(0);
        now = new Date(paused.lease_expires_at!);
      }
    }

    expect(run).toHaveBeenCalledTimes(3);
    expect(runs.row(queued.id)).toEqual(
      expect.objectContaining({
        status: 'failed',
        failure_reason: 'attempts_exhausted',
        attempt_count: 3,
      }),
    );
  });

  it('a failure the handler says will not clear ends the run at once, with its reason', async () => {
    const run = jest.fn(async () => {
      throw new AiRunFailure('source_gone', 'meeting deleted');
    });
    registry.register(handler({ run }));
    const queued = await enqueue();
    const w = worker();

    await w.drain(T0);
    await w.idle();

    expect(run).toHaveBeenCalledTimes(1);
    expect(runs.row(queued.id)).toEqual(
      expect.objectContaining({
        status: 'failed',
        failure_reason: 'source_gone',
      }),
    );
  });

  it('tells the handler once its run has ended failed, not on a try it retries', async () => {
    const onFailed = jest.fn(async () => {});
    const run = jest.fn(async () => {
      throw new AiRunFailure('handler_failed', 'provider answered 529', true);
    });
    registry.register(handler({ run, onFailed }));
    const queued = await enqueue();

    let now = T0;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const w = worker(now);
      await w.drain(now);
      await w.idle();
      if (attempt < 3) {
        expect(onFailed).not.toHaveBeenCalled();
        now = new Date(runs.row(queued.id).lease_expires_at!);
      }
    }

    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(onFailed).toHaveBeenCalledWith(
      expect.objectContaining({ id: queued.id, chapter_id: CHAPTER }),
      expect.objectContaining({ meeting_id: MEETING }),
      'attempts_exhausted',
    );
  });

  it("a handler's onFailed that throws leaves the run failed", async () => {
    const onFailed = jest.fn(async () => {
      throw new Error('notice down');
    });
    registry.register(
      handler({
        run: jest.fn(async () => {
          throw new AiRunFailure('source_gone', 'meeting deleted');
        }),
        onFailed,
      }),
    );
    const queued = await enqueue();
    const w = worker();

    await w.drain(T0);
    await w.idle();

    expect(onFailed).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'source_gone',
    );
    expect(runs.row(queued.id)).toEqual(
      expect.objectContaining({
        status: 'failed',
        failure_reason: 'source_gone',
      }),
    );
  });

  it('an error the handler did not expect is tried again', async () => {
    registry.register(
      handler({
        run: jest
          .fn()
          .mockRejectedValueOnce(new Error('socket hang up'))
          .mockResolvedValue({ draft_id: DRAFT }),
      }),
    );
    const queued = await enqueue();

    const w = worker();
    await w.drain(T0);
    await w.idle();
    const resume = new Date(runs.row(queued.id).lease_expires_at!);
    const w2 = worker(resume);
    await w2.drain(resume);
    await w2.idle();

    expect(runs.row(queued.id)).toEqual(
      expect.objectContaining({ status: 'succeeded', attempt_count: 2 }),
    );
  });

  it('tells Sentry of an unexpected error only when no try is left, with the status it came with', async () => {
    const report = jest
      .spyOn(caught, 'reportCaughtFailure')
      .mockImplementation(() => undefined);
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    registry.register(
      handler({
        run: jest
          .fn()
          .mockRejectedValue(
            Object.assign(new Error('<html>Bad gateway'), { status: 502 }),
          ),
      }),
    );
    const queued = await enqueue();

    let now = T0;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const w = worker(now);
      await w.drain(now);
      await w.idle();
      if (attempt < 3) {
        expect(report).not.toHaveBeenCalled();
        expect(warn).toHaveBeenLastCalledWith(
          expect.stringMatching(
            new RegExp(
              `threw on try ${attempt} of 3: AI run handler threw Error \\(502\\)$`,
            ),
          ),
        );
        now = new Date(runs.row(queued.id).lease_expires_at!);
      }
    }

    expect(report.mock.calls.map(([, failure]) => failure)).toEqual([
      expect.objectContaining({
        level: 'warning',
        site: 'ai-run-handler-threw',
        error: expect.objectContaining({
          message: 'AI run handler threw Error (502)',
          code: '502',
        }),
      }),
      expect.objectContaining({ level: 'error', site: 'ai-run-failed' }),
    ]);
    report.mockRestore();
    warn.mockRestore();
  });

  it('ends a run at once when the provider says the request is wrong, and reports it as an error (2026-12-07)', async () => {
    const report = jest
      .spyOn(caught, 'reportCaughtFailure')
      .mockImplementation(() => undefined);
    // The minutes draft's reply format grew past the provider's limit: a
    // 400 on every try, which a retry only repeats.
    registry.register(
      handler({
        run: jest.fn().mockRejectedValue(
          new LanguageModelError('invalid_request', 'anthropic', {
            status: 400,
          }),
        ),
      }),
    );
    const queued = await enqueue();

    const w = worker();
    await w.drain(T0);
    await w.idle();

    expect(runs.row(queued.id)).toEqual(
      expect.objectContaining({
        status: 'failed',
        attempt_count: 1,
        failure_reason: 'handler_failed',
      }),
    );
    const sites = report.mock.calls.map(([, failure]) => failure);
    // Its kind and status ride along as codes, so it is not filed with
    // every other AI error of the last month.
    expect(sites).toContainEqual(
      expect.objectContaining({
        level: 'error',
        site: 'ai-run-handler-threw',
        error: expect.objectContaining({
          name: 'LanguageModelError',
          code: 'invalid_request.400',
        }),
      }),
    );
    report.mockRestore();
  });

  it('reports a run whose every try failed on its own, by kind', async () => {
    const report = jest
      .spyOn(caught, 'reportCaughtFailure')
      .mockImplementation(() => undefined);
    registry.register(
      handler({
        run: jest.fn().mockRejectedValue(new Error('socket hang up')),
      }),
    );
    const queued = await runs.enqueue({
      chapterId: CHAPTER,
      kind: 'minutes_draft',
      dedupeKey: `meeting:${MEETING}`,
      requestedBy: OFFICER,
      actingUserId: OFFICER,
      input: { meeting_id: MEETING },
      maxAttempts: 1,
    });

    const w = worker();
    await w.drain(T0);
    await w.idle();

    expect(runs.row(queued.id)).toEqual(
      expect.objectContaining({
        status: 'failed',
        failure_reason: 'attempts_exhausted',
      }),
    );
    expect(report.mock.calls.map(([, failure]) => failure)).toContainEqual(
      expect.objectContaining({
        level: 'error',
        site: 'ai-run-failed',
        tags: { kind: 'minutes_draft', reason: 'attempts_exhausted' },
        error: expect.objectContaining({
          code: 'minutes_draft.attempts_exhausted',
        }),
      }),
    );
    report.mockRestore();
  });

  it('reports a run its handler ended on the last try, after tries that were only logged', async () => {
    const report = jest
      .spyOn(caught, 'reportCaughtFailure')
      .mockImplementation(() => undefined);
    registry.register(
      handler({
        run: jest
          .fn()
          .mockRejectedValueOnce(new Error('socket hang up'))
          .mockRejectedValue(
            new AiRunFailure('attempts_exhausted', 'provider overloaded'),
          ),
      }),
    );
    const queued = await enqueue();

    const w = worker();
    await w.drain(T0);
    await w.idle();
    expect(report).not.toHaveBeenCalled();
    const resume = new Date(runs.row(queued.id).lease_expires_at!);
    const w2 = worker(resume);
    await w2.drain(resume);
    await w2.idle();

    expect(runs.row(queued.id).status).toBe('failed');
    expect(report.mock.calls.map(([, failure]) => failure)).toEqual([
      expect.objectContaining({ level: 'error', site: 'ai-run-failed' }),
    ]);
    report.mockRestore();
  });

  it('stops a try that runs past its time limit and frees the slot', async () => {
    registry.register(
      handler({
        timeoutMs: 1000,
        run: () => new Promise<never>(() => undefined),
      }),
    );
    const queued = await enqueue();
    const w = worker();
    jest.useFakeTimers();

    try {
      await w.drain(T0);
      await jest.advanceTimersByTimeAsync(1000);
      await w.idle();
    } finally {
      jest.useRealTimers();
    }

    expect(runs.row(queued.id)).toEqual(
      expect.objectContaining({
        status: 'queued',
        attempt_count: 1,
        lock_token: null,
      }),
    );
  });

  it('fails a run whose acting member has left the chapter, without running it', async () => {
    const minutes = handler();
    registry.register(minutes);
    const queued = await enqueue();
    members.findByUserAndChapter.mockResolvedValue(null);
    const w = worker();

    await w.drain(T0);
    await w.idle();

    expect(minutes.run).not.toHaveBeenCalled();
    expect(members.findByUserAndChapter).toHaveBeenCalledWith(OFFICER, CHAPTER);
    expect(runs.row(queued.id)).toEqual(
      expect.objectContaining({
        status: 'failed',
        failure_reason: 'not_permitted',
      }),
    );
  });

  it('fails a member-reading run that names no member', async () => {
    const minutes = handler();
    registry.register(minutes);
    const queued = await enqueue({ actingUserId: null });
    const w = worker();

    await w.drain(T0);
    await w.idle();

    expect(minutes.run).not.toHaveBeenCalled();
    expect(runs.row(queued.id).failure_reason).toBe('not_permitted');
  });

  it('leaves a run of a kind this build does not serve to a build that does', async () => {
    // A replica still on the old build during a deploy, say.
    registry.register(handler({ kind: 'document_index' }));
    const queued = await enqueue();
    const claim = jest.spyOn(runs, 'claimNext');
    const w = worker();

    await expect(w.drain(T0)).resolves.toBe(0);
    expect(claim).toHaveBeenCalledWith(
      expect.any(String),
      T0,
      AI_RUN_LEASE_MS,
      ['document_index'],
    );
    expect(runs.row(queued.id)).toEqual(
      expect.objectContaining({ status: 'queued', attempt_count: 0 }),
    );
  });

  it('claims nothing at all with no handler registered', async () => {
    await enqueue();
    const claim = jest.spyOn(runs, 'claimNext');

    await expect(worker().drain(T0)).resolves.toBe(0);
    expect(claim).not.toHaveBeenCalled();
  });

  it('fails a run whose acting member no longer holds the permission the kind needs', async () => {
    const minutes = handler({ runPermissions: ['meetings:manage'] });
    registry.register(minutes);
    const queued = await enqueue();
    rbac.memberHasAnyPermission.mockResolvedValue(false);
    const w = worker();

    await w.drain(T0);
    await w.idle();

    expect(rbac.memberHasAnyPermission).toHaveBeenCalledWith(CHAPTER, OFFICER, [
      'meetings:manage',
    ]);
    expect(minutes.run).not.toHaveBeenCalled();
    expect(runs.row(queued.id).failure_reason).toBe('not_permitted');
  });

  it('gives a run back on shutdown without using a try, for another replica to take at once', async () => {
    registry.register(
      handler({ run: () => new Promise<never>(() => undefined) }),
    );
    const queued = await enqueue();
    const w = worker();
    await w.drain(T0);
    expect(runs.row(queued.id).attempt_count).toBe(1);

    await w.onApplicationShutdown();

    expect(runs.row(queued.id)).toEqual(
      expect.objectContaining({
        status: 'queued',
        attempt_count: 0,
        lock_token: null,
        lease_expires_at: null,
      }),
    );
    // A process shutting down claims nothing more.
    await expect(w.drain(T0)).resolves.toBe(0);
  });

  it('gives a run back for later, without using a try, when AI was switched off after the claim', async () => {
    const minutes = handler();
    registry.register(minutes);
    const queued = await enqueue();
    delete process.env.AI_PROVIDER;
    const w = worker();

    await w.drain(T0);
    await w.idle();

    expect(minutes.run).not.toHaveBeenCalled();
    expect(runs.row(queued.id)).toEqual(
      expect.objectContaining({
        status: 'queued',
        attempt_count: 0,
        lock_token: null,
        lease_expires_at: at(AI_RUN_LEASE_MS).toISOString(),
      }),
    );
  });

  it('stops a try whose lease another worker took, and writes nothing', async () => {
    const slow = stuck();
    registry.register(handler({ run: () => slow.promise }));
    const queued = await enqueue();
    const w = worker();
    w.heartbeatMs = 5;
    jest.spyOn(runs, 'renewLease').mockResolvedValue(false);

    await w.drain(T0);
    await w.idle();
    slow.resolve({ draft_id: DRAFT });

    expect(runs.row(queued.id)).toEqual(
      expect.objectContaining({ status: 'running', result_ref: null }),
    );
  });

  it('stops a try on its own once renewals keep failing and its lease has run out', async () => {
    const slow = stuck();
    let signal: AbortSignal | undefined;
    registry.register(
      handler({
        run: (context) => {
          signal = context.signal;
          return slow.promise;
        },
      }),
    );
    const queued = await enqueue();
    let clock = T0;
    const w = worker();
    w.now = () => clock;
    w.heartbeatMs = 5;
    const renew = jest
      .spyOn(runs, 'renewLease')
      .mockRejectedValue(new Error('connection refused'));

    await w.drain(T0);
    // Renewals fail while the lease still holds: the try keeps going. Wait
    // for a second beat rather than a fixed time, which a loaded runner can
    // outlast: by then the first failure has been handled. Bounded, so a
    // heartbeat that stops after one failure fails here rather than spinning
    // to the suite timeout with its timers left running.
    for (let beat = 0; renew.mock.calls.length < 2 && beat < 400; beat += 1) {
      await new Promise((resolve) => setTimeout(resolve, w.heartbeatMs));
    }
    expect(renew.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(signal?.aborted).toBe(false);
    // AI off so the freed slot is not refilled: the run is claimable again
    // at this instant, and this spec is about the stop, not the next claim.
    delete process.env.AI_PROVIDER;
    clock = at(AI_RUN_LEASE_MS);
    await w.idle();
    slow.resolve({ draft_id: DRAFT });

    expect(signal?.aborted).toBe(true);
    // Nothing written: by now another worker may hold the run.
    expect(runs.row(queued.id)).toEqual(
      expect.objectContaining({
        status: 'running',
        attempt_count: 1,
        result_ref: null,
      }),
    );
  });

  it('refuses a result that is not ids and counts', async () => {
    registry.register(
      handler({
        // Fits the type (a string is a ref value); only a uuid passes the check.
        run: async () => ({ summary: 'The chapter voted to' }),
      }),
    );
    const queued = await enqueue();
    const w = worker();

    await w.drain(T0);
    await w.idle();

    expect(runs.row(queued.id)).toEqual(
      expect.objectContaining({
        status: 'failed',
        failure_reason: 'invalid_result',
        result_ref: null,
      }),
    );
  });

  it('drops the result of a run cancelled while it ran', async () => {
    const slow = stuck();
    registry.register(handler({ run: () => slow.promise }));
    const queued = await enqueue();
    const w = worker();

    await w.drain(T0);
    await runs.cancel(CHAPTER, queued.id, T0);
    slow.resolve({ draft_id: DRAFT });
    await w.idle();

    expect(runs.row(queued.id)).toEqual(
      expect.objectContaining({ status: 'cancelled', result_ref: null }),
    );
  });

  it('runs at most four runs at once in one process', async () => {
    const hold = stuck();
    registry.register(handler({ run: () => hold.promise }));
    for (let i = 0; i < 6; i += 1) {
      await runs.enqueue({
        chapterId: CHAPTER,
        kind: 'minutes_draft',
        dedupeKey: `meeting:${i}`,
        requestedBy: OFFICER,
        actingUserId: OFFICER,
        input: {},
        maxAttempts: 3,
      });
    }
    const w = worker();

    await expect(w.drain(T0)).resolves.toBe(4);
    await expect(w.drain(T0)).resolves.toBe(0);
    expect(runs.rows.filter((row) => row.status === 'running')).toHaveLength(4);
    // Each run that finishes frees a slot, and the worker claims the next
    // straight away rather than at the next tick.
    hold.resolve({ draft_id: DRAFT });
    await w.idle();
    expect(runs.rows.every((row) => row.status === 'succeeded')).toBe(true);
  });

  it('a wake during a claim loop joins it: one loop at a time, and it looks once more (#7101)', async () => {
    registry.register(handler());
    const w = worker();
    const claimNext = runs.claimNext.bind(runs);
    let inFlight = 0;
    let most = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let first = true;
    jest.spyOn(runs, 'claimNext').mockImplementation(async (...args) => {
      inFlight += 1;
      most = Math.max(most, inFlight);
      try {
        if (first) {
          first = false;
          // The first look finds nothing; the run is queued after it read.
          const found = await claimNext(...args);
          await gate;
          return found;
        }
        return await claimNext(...args);
      } finally {
        inFlight -= 1;
      }
    });

    const loop = w.drain(T0);
    await Promise.resolve();
    await enqueue();
    // Joins the loop in progress instead of claiming alongside it.
    await expect(w.drain(T0)).resolves.toBe(0);
    release();
    await expect(loop).resolves.toBe(1);
    await w.idle();
    expect(most).toBe(1);
    expect(runs.rows.every((row) => row.status === 'succeeded')).toBe(true);
  });

  describe('with no AI provider configured', () => {
    it('never touches the queue on a tick, a wake or a prune', async () => {
      delete process.env.AI_PROVIDER;
      const spy = {
        claimNext: jest.spyOn(runs, 'claimNext'),
        deleteFinishedBefore: jest.spyOn(runs, 'deleteFinishedBefore'),
      };
      const w = worker();

      await w.handleTick();
      w.wake();
      await w.handlePrune();

      expect(spy.claimNext).not.toHaveBeenCalled();
      expect(spy.deleteFinishedBefore).not.toHaveBeenCalled();
    });
  });

  it('records a run about its own member and chapter, not whoever’s request found it', async () => {
    process.env.ANALYTICS_HMAC_SALT = 'ai-run-spec-salt';
    setRecordingRules({
      off: new Set(['chapter-off']),
      team: new Set([OFFICER, 'finder']),
    });
    const run = jest.fn(async () => {
      record('drafted', { count: 1 });
      return { draft_id: DRAFT };
    });
    registry.register(handler({ run }));
    await enqueue();
    await runs.enqueue({
      chapterId: 'chapter-off',
      kind: 'minutes_draft',
      dedupeKey: 'meeting:off',
      requestedBy: OFFICER,
      actingUserId: OFFICER,
      input: {},
      maxAttempts: 3,
    });
    const w = worker();

    const rows = await rowsWritten(() =>
      runCountingTrips(async () => {
        const { row } = currentTrips()!;
        row.about = () => ({ userId: 'finder', chapterId: 'finders-chapter' });
        w.wake();
        await new Promise(setImmediate);
        await w.idle();
        expect(row.facts).toEqual({});
      }),
    );

    expect(run).toHaveBeenCalledTimes(2);
    expect(rows).toMatchObject([
      {
        kind: 'job',
        name: 'ai-run-minutes-draft',
        outcome: 'ok',
        facts: '{"drafted":{"count":1}}',
        person: pseudonymizeUserId(OFFICER),
        chapter: pseudonymizeChapterId(CHAPTER),
      },
    ]);
    setRecordingRules(undefined);
    delete process.env.ANALYTICS_HMAC_SALT;
  });

  it.each<[string, () => Promise<AiRunRef>, object]>([
    [
      'a failure that will not clear',
      () => Promise.reject(new AiRunFailure('source_gone', 'gone')),
      { outcome: 'failed', code: 'source_gone' },
    ],
    [
      'a try it makes again',
      () => Promise.reject(new AiRunFailure('spend_limit', 'later', true)),
      { outcome: 'ok', code: 'spend_limit' },
    ],
    [
      'an error nobody expected, and a try after it',
      () => Promise.reject(new Error('boom')),
      { outcome: 'ok', code: 'ai-run-handler-threw' },
    ],
    [
      'a result that is not ids and counts',
      () => Promise.resolve({ text: 'the minutes' }),
      { outcome: 'failed', code: 'invalid_result' },
    ],
  ])('says on its row how it ended: %s', async (_what, run, expected) => {
    registry.register(handler({ run }));
    await enqueue();
    const w = worker();
    const rows = await rowsWritten(async () => {
      await w.drain(T0);
      await w.idle();
    });
    expect(rows).toMatchObject([{ kind: 'job', ...expected }]);
  });

  it('says on its row that whoever asked may no longer', async () => {
    members.findByUserAndChapter.mockResolvedValue(null);
    registry.register(handler());
    await enqueue();
    const w = worker();
    const rows = await rowsWritten(async () => {
      await w.drain(T0);
      await w.idle();
    });
    expect(rows).toMatchObject([{ outcome: 'failed', code: 'not_permitted' }]);
  });

  it('prunes runs that finished more than 90 days ago, and nothing else', async () => {
    registry.register(handler());
    const old = await enqueue();
    const recent = await runs.enqueue({
      chapterId: CHAPTER,
      kind: 'minutes_draft',
      dedupeKey: 'meeting:recent',
      requestedBy: OFFICER,
      actingUserId: OFFICER,
      input: {},
      maxAttempts: 3,
    });
    runs.row(old.id).status = 'succeeded';
    runs.row(old.id).finished_at = '2026-08-01T00:00:00.000Z';
    runs.row(recent.id).status = 'succeeded';
    runs.row(recent.id).finished_at = '2026-11-01T00:00:00.000Z';

    await worker().handlePrune();

    expect(runs.rows.map((row) => row.id)).toEqual([recent.id]);
  });

  it('reports an unexpected error by its class and stack, never its message', () => {
    const thrown = new TypeError('the model answered: Brother Smith moved to');
    const safe = withoutMessage(thrown);

    expect(safe.name).toBe('TypeError');
    expect(safe.message).not.toContain('Smith');
    expect(safe.stack).not.toContain('Smith');
    expect(safe.stack).toContain(' at ');
    expect(withoutMessage('a bare string with text').message).not.toContain(
      'text',
    );
  });

  // Both answers as Storage and a gateway in front of it send them, through
  // the real client. Storage sends 400 whatever went wrong.
  it.each([
    [
      "storage's own answer",
      400,
      '{"statusCode":"403","error":"Unauthorized","message":"no access"}',
      '403',
    ],
    ['a gateway page', 502, '<html>Bad gateway</html>', '502'],
  ])(
    'keeps the status of a failed file read: %s',
    async (_what, status, body, kept) => {
      const client = createClient('http://storage.test', 'key', {
        auth: { persistSession: false },
        global: { fetch: async () => new Response(body, { status }) },
      });
      const { error } = await client.storage.from('documents').download('a');

      const safe = withoutMessage(error);
      expect(safe).toMatchObject({
        message: `AI run handler threw StorageApiError (${kept})`,
        code: kept,
      });
    },
  );
});
