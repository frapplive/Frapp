import { Inject, Injectable, Logger } from '@nestjs/common';
import { InvalidInputError, NotFoundError } from '#domain/errors/domain-error';
import type { DeviceSeen, MemberDeviceRow } from '#domain/entities';
import { MEMBER_DEVICE_REPOSITORY } from '#domain/repositories/member-device.repository.interface';
import type { IMemberDeviceRepository } from '#domain/repositories/member-device.repository.interface';
import { rememberBounded } from '#domain/utils/bounded-memo';
import { browserLabel } from '#domain/utils/device-label';
import { forgetSession } from '../../infrastructure/supabase/session-alive';
import { logThrowable } from '../../infrastructure/observability/log-throwable';

/** How many sessions one process remembers recording. */
const REMEMBERED = 15_000;

/**
 * How often one session's `last_seen_at` moves. Signed-in devices shows a
 * day ("Last used November 2"), so a few minutes is far finer than it needs,
 * and it keeps the write off nearly every request.
 */
export const DEVICE_RECORD_EVERY_MS = 5 * 60 * 1000;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One device on the list, as the API answers it. */
export interface MemberDevice {
  session_id: string;
  app: 'web' | 'mobile' | 'desktop' | null;
  platform: string | null;
  /** What to call it: never empty; "Unknown device" when nothing says. */
  label: string;
  /** Whether this is the device asking. */
  current: boolean;
  signed_in_at: string | null;
  last_seen_at: string | null;
}

/**
 * Signed-in devices (#6564; `spec/behavior/onboarding.md` § Signed-in devices):
 * which Auth sessions a member has, what each one is, and signing one out.
 *
 * `record` runs from `AuthSyncInterceptor` on every request that carries a
 * session id, so it must cost nothing on the common path: it writes at most
 * once per session every {@link DEVICE_RECORD_EVERY_MS}, fire-and-forget.
 *
 * A sign-out deletes the Auth session, so its refresh token stops working at
 * once and `auth.getUser` refuses its access token; the auth guard's
 * `sessionIsAlive` refuses it on the reads it verifies locally too.
 */
@Injectable()
export class MemberDeviceService {
  private readonly logger = new Logger(MemberDeviceService.name);
  /** Session id → when its row was last written by this process. */
  private readonly recorded = new Map<string, number>();

  constructor(
    @Inject(MEMBER_DEVICE_REPOSITORY)
    private readonly repo: IMemberDeviceRepository,
  ) {}

  /** Record a request from `sessionId`, unless recorded lately. */
  record(
    userId: string,
    sessionId: string | undefined,
    seen: DeviceSeen | null,
    now: number = Date.now(),
  ): void {
    if (!seen || !sessionId || !UUID_PATTERN.test(sessionId)) return;
    const last = this.recorded.get(sessionId);
    if (last !== undefined && now - last < DEVICE_RECORD_EVERY_MS) return;

    rememberBounded(this.recorded, sessionId, now, REMEMBERED);
    this.repo.record(userId, sessionId, seen).catch((error: unknown) => {
      if (this.recorded.get(sessionId) === now) this.recorded.delete(sessionId);
      logThrowable(
        this.logger,
        'warn',
        `Failed to record session ${sessionId} for user ${userId}`,
        error,
      );
    });
  }

  /** The member's devices, the one asking first, then most recently used. */
  async list(
    userId: string,
    currentSessionId: string | undefined,
  ): Promise<MemberDevice[]> {
    const rows = await this.repo.list(userId);
    const devices = rows.map((row) => toDevice(row, currentSessionId));
    return [
      ...devices.filter((d) => d.current),
      ...devices.filter((d) => !d.current),
    ];
  }

  /**
   * Sign out one of the member's other devices. The device asking can't sign
   * itself out here (the app's own Sign out does that), and a session that
   * isn't the member's, or has already ended, is a 404.
   */
  async signOut(
    userId: string,
    sessionId: string,
    currentSessionId: string | undefined,
  ): Promise<void> {
    if (!UUID_PATTERN.test(sessionId)) {
      throw new NotFoundError('That device is not signed in');
    }
    if (sessionId === currentSessionId) {
      throw new InvalidInputError(
        'This device signs out from its own menu, not from the devices list',
      );
    }
    const ended = await this.repo.signOut(userId, sessionId);
    forgetSession(sessionId);
    this.recorded.delete(sessionId);
    if (!ended) throw new NotFoundError('That device is not signed in');
  }

  /** Sign out every device but the one asking. Resolves to how many. */
  async signOutOthers(
    userId: string,
    currentSessionId: string | undefined,
  ): Promise<number> {
    if (!currentSessionId || !UUID_PATTERN.test(currentSessionId)) {
      // Without the caller's own session id, "every other" would include it.
      throw new InvalidInputError(
        'This session has no id to keep; sign in again and retry',
      );
    }
    const rows = await this.repo.list(userId);
    const count = await this.repo.signOutOthers(userId, currentSessionId);
    for (const row of rows) {
      if (row.session_id !== currentSessionId) {
        forgetSession(row.session_id);
        this.recorded.delete(row.session_id);
      }
    }
    return count;
  }
}

function toDevice(
  row: MemberDeviceRow,
  currentSessionId: string | undefined,
): MemberDevice {
  return {
    session_id: row.session_id,
    app: row.app,
    platform: row.platform,
    label: row.label ?? browserLabel(row.user_agent) ?? 'Unknown device',
    current: row.session_id === currentSessionId,
    signed_in_at: row.signed_in_at,
    last_seen_at: row.last_seen_at,
  };
}
