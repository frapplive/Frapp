import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AppSeen } from '#domain/entities';
import { MEMBER_APP_SEEN_REPOSITORY } from '#domain/repositories/member-app-seen.repository.interface';
import type { IMemberAppSeenRepository } from '#domain/repositories/member-app-seen.repository.interface';
import { rememberBounded } from '#domain/utils/bounded-memo';
import { logThrowable } from '../../infrastructure/observability/log-throwable';

/** How many member-and-app pairs one process remembers. */
const REMEMBERED = 15_000;

/**
 * Keeps `member_app_seen` saying which app each member last used, on which
 * version and on which day (#6611; `spec/behavior/observability.md` § Which
 * app members use).
 *
 * It runs beside the time-zone record on every request `AuthSyncInterceptor`
 * sees, so it must cost nothing on the common path. It writes once per
 * member, app and UTC day: the first request of the day names the platform
 * and version recorded, and a second request that day costs no query, even
 * from a second device on another platform or version. Keying on the day
 * alone is what stops two devices on one app from rewriting the row on every
 * request in turn. `record_member_app_seen` applies the same rule, so a
 * second API instance, or a process with an empty memo, writes nothing
 * either. The write is fire-and-forget: the request never waits on it, and a
 * failure only means the next request tries again.
 */
@Injectable()
export class AppSeenService {
  private readonly logger = new Logger(AppSeenService.name);
  /** `userId:app` → the UTC day last recorded, `YYYY-MM-DD`. */
  private readonly recorded = new Map<string, string>();

  constructor(
    @Inject(MEMBER_APP_SEEN_REPOSITORY)
    private readonly repo: IMemberAppSeenRepository,
  ) {}

  /** Record `userId`'s use of `seen.app`, unless already recorded today. */
  record(userId: string, seen: AppSeen | null): void {
    if (!seen) return;
    const key = `${userId}:${seen.app}`;
    const day = new Date().toISOString().slice(0, 10);
    if (this.recorded.get(key) === day) return;

    rememberBounded(this.recorded, key, day, REMEMBERED);
    this.repo.record(userId, seen).catch((error: unknown) => {
      // Forget it, so the member's next request tries again.
      if (this.recorded.get(key) === day) this.recorded.delete(key);
      logThrowable(
        this.logger,
        'warn',
        `Failed to record the ${seen.app} app for user ${userId}`,
        error,
      );
    });
  }
}
