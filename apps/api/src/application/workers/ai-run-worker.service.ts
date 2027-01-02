import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { randomUUID } from 'node:crypto';
import { CoalescingRunner, laterDate } from './coalescing-runner';
import { ReportedCron } from './reported-cron.decorator';
import { keepLease } from '#domain/utils/keep-lease';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import {
  noteCaughtOnRow,
  noteOnRow,
} from '../../infrastructure/observability/request-trips';
import { runJob } from '../../infrastructure/observability/run-job';
import type {
  AiRun,
  AiRunFailureReason,
  AiRunRef,
} from '#domain/entities/ai-run.entity';
import {
  AI_RUN_REPOSITORY,
  type IAiRunRepository,
} from '#domain/repositories/ai-run.repository.interface';
import {
  LanguageModelError,
  type LanguageModelErrorKind,
} from '#domain/adapters/language-model.interface';
import {
  MEMBER_REPOSITORY,
  type IMemberRepository,
} from '#domain/repositories/member.repository.interface';
import {
  AI_RUN_DEFAULT_TIMEOUT_MS,
  AI_RUN_HEARTBEAT_MS,
  AI_RUN_LEASE_MS,
  AI_RUN_MAX_CONCURRENT,
  AI_RUN_RETENTION_DAYS,
  aiRunRetryDelayMs,
  isAiRunRef,
} from '#domain/utils/ai-runs';
import { isAiEnabled } from '../../config/ai-config';
import {
  AiRunFailure,
  AiRunRegistry,
  type AiRunHandler,
  type AiRunHandlerRun,
} from '../services/ai-run-registry';
import { RbacService } from '../services/rbac.service';

/** Why a try stopped before its handler settled. */
type Stop = 'timeout' | 'lease_lost' | 'shutdown';

const STOP_MESSAGES: Record<Stop, string> = {
  timeout: 'The try ran past its time limit',
  lease_lost: 'Lost the lease',
  shutdown: 'The process is shutting down',
};

class TryStopped extends Error {
  constructor(readonly stop: Stop) {
    super(STOP_MESSAGES[stop]);
  }
}

/** How long shutdown waits for stopped tries to give their runs back. */
const SHUTDOWN_WAIT_MS = 10_000;

/**
 * Runs the AI run queue (#4310): claims runs from `ai_runs` with a lease and
 * hands each to its kind's handler.
 *
 * Like the push worker, it runs in-process on the API. It is
 * woken by `@ReportedCron`, with the database claim (`claim_ai_run`) keeping
 * two replicas off the same run. It runs several runs at
 * once, since a run mostly waits on a model, and it is also woken straight
 * after an enqueue (`wake`), so a member who asks for a draft does not wait
 * for the next tick. What wakes it is not part of the claim: on Google Cloud a
 * Cloud Tasks push can call `drain` instead of the cron.
 *
 * With no AI on the server it does nothing at all, not even a query.
 *
 * Logs carry run ids, kinds and attempt numbers only, never a prompt, an
 * answer or member text. Each try leaves a `job` row of its own (`runJob`),
 * whose code says why it ended without a result.
 */
@Injectable()
export class AiRunWorkerService implements OnApplicationShutdown {
  private readonly logger = new Logger(AiRunWorkerService.name);

  /** This process's name in the lease, for reading logs only. */
  private readonly workerId = `${process.pid}-${randomUUID().slice(0, 8)}`;

  /** Runs this process is working on now. */
  private readonly active = new Set<Promise<void>>();

  /**
   * Stops one process running two claim loops at once (a cron tick landing
   * during a wake). The database claim is what keeps separate processes
   * apart; this keeps the in-process count honest. A wake that arrives while
   * claiming makes the loop claim once more, with the later clock, before it
   * stops.
   */
  private readonly claims = new CoalescingRunner<Date>({ merge: laterDate });

  /** Claims started because a run finished and freed a slot. */
  private readonly refills = new Set<Promise<void>>();

  /** Stops the try in progress, for each run this process holds. */
  private readonly halts = new Set<(why: Stop) => void>();

  /** Set once the process starts shutting down; nothing new is claimed. */
  private stopping = false;

  /** The clock for lease renewals and finish times. A spec replaces it. */
  now: () => Date = () => new Date();

  /** How often a try renews its lease. A spec shortens it. */
  heartbeatMs = AI_RUN_HEARTBEAT_MS;

  constructor(
    @Inject(AI_RUN_REPOSITORY) private readonly runs: IAiRunRepository,
    @Inject(MEMBER_REPOSITORY) private readonly members: IMemberRepository,
    private readonly registry: AiRunRegistry,
    private readonly rbac: RbacService,
  ) {}

  /**
   * A deploy stops each try in progress and gives its run back without using
   * a try, so another replica picks it up at once instead of after the lease,
   * and a run is not failed by deploys landing during its tries.
   */
  async onApplicationShutdown(): Promise<void> {
    this.stopping = true;
    for (const halt of this.halts) halt('shutdown');
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      this.idle(),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, SHUTDOWN_WAIT_MS);
        timer.unref?.();
      }),
    ]);
    clearTimeout(timer);
  }

  /**
   * The fallback tick: picks up runs whose worker died, runs paused for a
   * retry, and anything a wake missed (a restart between enqueue and run).
   */
  @ReportedCron(CronExpression.EVERY_30_SECONDS)
  async handleTick(): Promise<void> {
    if (!isAiEnabled()) return;
    try {
      await this.drain(this.now());
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'ai-run-sweep-tick',
        message: 'AI run sweep failed; skipping this tick',
        error,
      });
    }
  }

  /** Deletes finished runs older than the retention window. */
  @ReportedCron(CronExpression.EVERY_DAY_AT_4AM)
  async handlePrune(): Promise<void> {
    if (!isAiEnabled()) return;
    try {
      const cutoff = new Date(
        this.now().getTime() - AI_RUN_RETENTION_DAYS * 24 * 60 * 60_000,
      );
      const deleted = await this.runs.deleteFinishedBefore(cutoff);
      if (deleted > 0) this.logger.log(`Pruned ${deleted} finished AI runs.`);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'ai-run-prune',
        message: 'AI run prune failed',
        error,
      });
    }
  }

  /** Starts on new work now instead of at the next tick. Never throws. */
  wake(): void {
    if (!isAiEnabled()) return;
    this.drain(this.now()).catch((error: unknown) => {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'ai-run-wake',
        message: 'AI run wake failed; the next tick will claim it',
        error,
      });
    });
  }

  /**
   * Claims runs until this process is at its limit or nothing is claimable,
   * and starts each one. Resolves once the claims are made, not when the
   * runs finish (`idle` waits for those). Takes `now` so a spec drives the
   * claim's clock.
   */
  async drain(now: Date): Promise<number> {
    // Only kinds this build serves: an old replica mid-deploy leaves a new
    // kind to the replicas that know it.
    const kinds = this.registry.kinds();
    if (kinds.length === 0 || this.stopping) return 0;
    let started = 0;
    // A drain that joins one already going returns 0: the loop in progress
    // may already have found nothing, so it looks once more for this one.
    // A rerun at the limit costs nothing: `claimUpTo` reads the queue only
    // while a slot is free.
    await this.claims.run(now, async (at) => {
      started += await this.claimUpTo(at, kinds);
    });
    return started;
  }

  private async claimUpTo(now: Date, kinds: string[]): Promise<number> {
    let started = 0;
    while (this.active.size < AI_RUN_MAX_CONCURRENT && !this.stopping) {
      const run = await this.runs.claimNext(
        this.workerId,
        now,
        AI_RUN_LEASE_MS,
        kinds,
      );
      if (!run) break;
      started += 1;
      // The request or tick that found it is often another chapter's.
      const who = {
        chapterId: run.chapter_id,
        userId: run.acting_user_id ?? undefined,
      };
      // lake/answers/pulse.sql leaves these out by how the name starts.
      const name = `ai-run-${run.kind.replace(/_/g, '-')}`;
      const work: Promise<void> = runJob(name, who, () =>
        this.execute(run).catch((error: unknown) => {
          // `execute` handles the handler's own errors; this is the
          // database failing under it. The lease runs out and the next
          // tick tries again.
          reportCaughtFailure(this.logger, {
            level: 'error',
            site: 'ai-run-execute',
            message: `AI run ${run.id} could not record its outcome`,
            error,
          });
        }),
      ).finally(() => {
        this.active.delete(work);
        this.refill();
      });
      this.active.add(work);
    }
    return started;
  }

  /**
   * A finished run frees a slot: claim the next one now, so a backlog drains
   * at four at a time rather than four per tick.
   */
  private refill(): void {
    if (this.stopping || !isAiEnabled()) return;
    const claim: Promise<void> = this.drain(this.now())
      .then(() => undefined)
      .catch((error: unknown) => {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'ai-run-refill',
          message: 'AI run refill failed; the next tick will claim it',
          error,
        });
      })
      .finally(() => this.refills.delete(claim));
    this.refills.add(claim);
  }

  /** Resolves when every run this process started has settled. */
  async idle(): Promise<void> {
    while (this.active.size > 0 || this.refills.size > 0) {
      await Promise.allSettled([...this.active, ...this.refills]);
    }
  }

  private async execute(run: AiRun): Promise<void> {
    // `claim_ai_run` always sets one; a row without is not this worker's.
    const token = run.lock_token;
    if (!token) return;

    const handler = this.registry.get(run.kind);
    if (!handler) {
      // Another build of the API may know the kind (a deploy in progress),
      // but this one cannot run it, and trying again here would only use the
      // run's tries. End it plainly.
      this.logger.warn(
        `AI run ${run.id} has kind "${run.kind}", which no handler serves`,
      );
      await this.fail(run, token, 'unknown_kind', this.now());
      return;
    }

    if (!isAiEnabled()) {
      // Switched off between the claim and here: give it back for later,
      // without counting this claim as a try.
      noteOnRow({ code: 'ai_unavailable' });
      await this.runs.release(
        run.id,
        token,
        run.attempt_count - 1,
        new Date(this.now().getTime() + AI_RUN_LEASE_MS),
        this.now(),
      );
      return;
    }

    if (!(await this.actingMemberMayRun(handler, run))) {
      await this.fail(run, token, 'not_permitted', this.now());
      return;
    }

    let result: AiRunRef | void;
    try {
      result = await this.runHandler(handler, run, token);
    } catch (error) {
      const ended = await this.afterFailure(run, token, error);
      if (ended) await this.tellFailed(handler, run, ended);
      return;
    }

    if (result !== undefined && result !== null && !isAiRunRef(result)) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'ai-run-invalid-result',
        message: `AI run ${run.id} (${run.kind}) returned a result that is not ids and counts`,
        tags: { kind: run.kind },
      });
      await this.fail(run, token, 'invalid_result', this.now());
      return;
    }

    const recorded = await this.runs.complete(
      run.id,
      token,
      result ?? null,
      this.now(),
    );
    if (!recorded) {
      noteOnRow({ code: 'lease_lost' });
      this.logger.warn(
        `AI run ${run.id} finished but was cancelled or taken over first; its result is dropped`,
      );
    }
  }

  /** Ends the run for good, and says why on this try's row. */
  private async fail(
    run: AiRun,
    token: string,
    reason: AiRunFailureReason,
    now: Date,
  ): Promise<void> {
    noteOnRow({ code: reason, lost: true });
    await this.runs.fail(run.id, token, reason, now);
  }

  /**
   * Checked on every try, so what the member could do when they asked does
   * not carry over: a run that reads as a member checks that the member is
   * still in the chapter and, when the kind names `runPermissions`, still
   * holds one. One that names a member without needing one checks the same,
   * since a run never reads as someone who has left. Whether that member can
   * open each source is the handler's to check as it reads, at that moment.
   */
  private async actingMemberMayRun(
    handler: AiRunHandler,
    run: AiRun,
  ): Promise<boolean> {
    if (!run.acting_user_id) {
      return !handler.actsForMember && !handler.runPermissions?.length;
    }
    const member = await this.members.findByUserAndChapter(
      run.acting_user_id,
      run.chapter_id,
    );
    if (member === null) return false;
    if (!handler.runPermissions?.length) return true;
    return this.rbac.memberHasAnyPermission(
      run.chapter_id,
      run.acting_user_id,
      [...handler.runPermissions],
    );
  }

  /**
   * Runs one try, renewing the lease while it works. Rejects with
   * `TryStopped` when the try runs past its limit, the lease is lost, or the
   * process shuts down, even if the handler ignores its signal, so one stuck
   * handler cannot hold a slot forever.
   *
   * A renewal that errors (the database unreachable) is reported and tried
   * on the next beat. Once the last lease this worker holds for certain has
   * run out, the try stops itself: another worker may have claimed the run
   * by then, and two must never work on it at once.
   */
  private async runHandler(
    handler: AiRunHandler,
    run: AiRun,
    token: string,
  ): Promise<AiRunRef | void> {
    const controller = new AbortController();
    let stopped!: (reason: TryStopped) => void;
    const stop = new Promise<never>((_, reject) => {
      stopped = reject;
    });
    const halt = (why: Stop) => {
      if (controller.signal.aborted) return;
      controller.abort();
      stopped(new TryStopped(why));
    };

    this.halts.add(halt);

    const timeout = setTimeout(
      () => halt('timeout'),
      handler.timeoutMs ?? AI_RUN_DEFAULT_TIMEOUT_MS,
    );
    timeout.unref?.();
    const letGo = keepLease({
      heldUntil: run.lease_expires_at
        ? new Date(run.lease_expires_at).getTime()
        : this.now().getTime() + AI_RUN_LEASE_MS,
      leaseMs: AI_RUN_LEASE_MS,
      beatMs: this.heartbeatMs,
      now: () => this.now(),
      renew: (at) => this.runs.renewLease(run.id, token, at, AI_RUN_LEASE_MS),
      onRenewalFailed: (error) =>
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'ai-run-lease-renewal',
          message: `AI run ${run.id} could not renew its lease`,
          error,
        }),
      onLost: () => halt('lease_lost'),
    });

    try {
      return await Promise.race([
        handler.run({
          run: handlerView(run),
          input: run.input_ref,
          signal: controller.signal,
        }),
        stop,
      ]);
    } finally {
      this.halts.delete(halt);
      clearTimeout(timeout);
      letGo();
      // A handler that settles after `halt` is ignored; keep its rejection
      // from surfacing as unhandled.
      stop.catch(() => undefined);
    }
  }

  /** The handler's `onFailed`, best-effort: the run has already ended. */
  private async tellFailed(
    handler: AiRunHandler,
    run: AiRun,
    reason: AiRunFailureReason,
  ): Promise<void> {
    if (!handler.onFailed) return;
    try {
      await handler.onFailed(handlerView(run), run.input_ref, reason);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'ai-run-on-failed',
        message: `AI run ${run.id} (${run.kind}) failed, and its handler's onFailed threw`,
        error: withoutMessage(error),
        tags: { kind: run.kind },
      });
    }
  }

  /** Retries the try, or ends the run; answers why it ended, when it did. */
  private async afterFailure(
    run: AiRun,
    token: string,
    error: unknown,
  ): Promise<AiRunFailureReason | null> {
    const now = this.now();
    if (error instanceof TryStopped) noteOnRow({ code: error.stop });
    if (error instanceof TryStopped && error.stop === 'lease_lost') {
      this.logger.warn(
        `AI run ${run.id} was cancelled or taken over during try ${run.attempt_count}; stopping`,
      );
      return null;
    }
    if (error instanceof TryStopped && error.stop === 'shutdown') {
      this.logger.log(
        `AI run ${run.id} given back on shutdown, try ${run.attempt_count} not counted`,
      );
      await this.runs.release(run.id, token, run.attempt_count - 1, null, now);
      return null;
    }

    const failure = error instanceof AiRunFailure ? error : null;
    const timedOut = error instanceof TryStopped;
    // A provider error that says the request itself is wrong (a malformed
    // request, a reply format past the provider's limits, a bad key) fails
    // the same way on every try: the run ends now, and is reported as an
    // error, not a warning, because it is ours to fix (2026-12-07: every
    // minutes draft failed for four days in an issue nobody was told of).
    const ours =
      error instanceof LanguageModelError && OUR_FAULT.has(error.kind);
    const retryable =
      !ours && (timedOut || failure === null || failure.retryable);
    const triedAgain = retryable && run.attempt_count < run.max_attempts;

    if (failure) {
      noteOnRow({ code: failure.reason });
      this.logger.warn(
        `AI run ${run.id} (${run.kind}) try ${run.attempt_count} of ${run.max_attempts} ended: ${failure.reason}`,
      );
    } else if (timedOut) {
      this.logger.warn(
        `AI run ${run.id} (${run.kind}) try ${run.attempt_count} of ${run.max_attempts} ran past its time limit`,
      );
    } else {
      const site = 'ai-run-handler-threw';
      const message = `AI run ${run.id} (${run.kind}) threw on try ${run.attempt_count} of ${run.max_attempts}`;
      if (triedAgain) {
        // Nothing is lost while a try is left, so Sentry isn't told: one
        // failed file read, tried again 30 seconds later, rolled a healthy
        // deploy back (#9563). The log and the row still say it.
        logThrowable(this.logger, 'warn', message, withoutMessage(error));
        noteCaughtOnRow(site, false);
      } else {
        reportCaughtFailure(this.logger, {
          level: ours ? 'error' : 'warning',
          site,
          message,
          error: withoutMessage(error),
          tags: { kind: run.kind },
        });
      }
    }

    if (triedAgain) {
      await this.runs.retryLater(
        run.id,
        token,
        new Date(now.getTime() + aiRunRetryDelayMs(run.attempt_count)),
        now,
      );
      return null;
    }
    // A request the provider called wrong ran once, not out of tries: it
    // ends as "Something went wrong", never "stopped after 3 tries".
    const reason: AiRunFailureReason = ours
      ? 'handler_failed'
      : retryable || !failure
        ? 'attempts_exhausted'
        : failure.reason;
    await this.fail(run, token, reason, now);
    if (reason === 'attempts_exhausted') {
      // Every try failed and whoever asked got nothing: say so on its own,
      // keyed by kind, so a feature that starts failing opens an issue of
      // its own (and the new-issue alert) instead of adding events to an
      // old warning nobody watches. Not for `handler_failed`, which handlers
      // also use for outcomes that are nobody's fault (a silent recording,
      // a refused draft); a provider error that is ours was reported above.
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'ai-run-failed',
        message: `AI run ${run.id} (${run.kind}) failed: ${reason}`,
        error: runEnded(run.kind, reason),
        tags: { kind: run.kind, reason },
      });
    }
    return reason;
  }
}

/**
 * A handler's unexpected error with its message left out: the error class and
 * the stack frames, which say where it broke, and nothing a provider or a
 * model said, which can quote the prompt. The log and
 * Sentry both get this copy.
 */
export function withoutMessage(error: unknown): Error {
  const name =
    error instanceof Error
      ? error.constructor.name || error.name || 'Error'
      : typeof error;
  // A provider error's kind and status are codes, never the provider's
  // words: keep them, so one kind of failure is told from another (an
  // invalid request is not an overload) in the message and the grouping. The
  // HTTP status any other service answered with is kept for the same reason.
  const code =
    error instanceof LanguageModelError
      ? [error.kind, error.details.status]
          .filter((p) => p !== undefined)
          .join('.')
      : httpStatusOf(error);
  const safe = new Error(
    `AI run handler threw ${name}${code ? ` (${code})` : ''}`,
  ) as Error & { code?: string };
  safe.name = name;
  if (code) safe.code = code;
  const frames =
    error instanceof Error && typeof error.stack === 'string'
      ? error.stack.split('\n').filter((line) => /^\s+at /.test(line))
      : [];
  safe.stack = [`${name}: ${safe.message}`, ...frames].join('\n');
  return safe;
}

/**
 * The HTTP status another service answered with, when the error carries one.
 * Supabase Storage answers 400 to most of what goes wrong and says what it
 * really was in `statusCode`, so that is read first.
 */
function httpStatusOf(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  const { statusCode, status } = error as Error & {
    statusCode?: unknown;
    status?: unknown;
  };
  return [statusCode, status]
    .filter((said) => typeof said === 'string' || typeof said === 'number')
    .map(String)
    .find((said) => /^[1-5]\d\d$/.test(said));
}

/** Provider errors that mean the request is wrong: no retry fixes them. */
const OUR_FAULT: ReadonlySet<LanguageModelErrorKind> = new Set([
  'invalid_request',
  'auth',
  'unsupported',
]);

/** A run that ended failed, as a reportable error: codes only. */
function runEnded(kind: string, reason: AiRunFailureReason): Error {
  const ended = new Error(`AI run ${kind} ended: ${reason}`) as Error & {
    code?: string;
  };
  ended.name = 'AiRunEnded';
  ended.code = `${kind}.${reason}`;
  return ended;
}

/** What a handler sees of its run: no lease, no dedupe key. */
export function handlerView(run: AiRun): AiRunHandlerRun {
  return {
    id: run.id,
    chapter_id: run.chapter_id,
    kind: run.kind,
    requested_by: run.requested_by,
    acting_user_id: run.acting_user_id,
    attempt_count: run.attempt_count,
    max_attempts: run.max_attempts,
  };
}
