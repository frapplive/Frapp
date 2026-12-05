import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AppSeen } from '#domain/entities';
import { MEMBER_APP_SEEN_REPOSITORY } from '#domain/repositories/member-app-seen.repository.interface';
import type { IMemberAppSeenRepository } from '#domain/repositories/member-app-seen.repository.interface';
import { logThrowable } from '../../infrastructure/observability/log-throwable';

/** How many member-and-app pairs one process remembers. */
const REMEMBERED = 15_000;

/**
 * Keeps `member_app_seen` saying which app each member last used, on which
 * version and on which day (#6611; `spec/behavior/observability.md` § Which
 * app members use).
 *
 * It runs beside the time-zone record on every request `AuthSyncInterceptor`
 * sees, so it must cost nothing on the common path: a per-process memo of
 * what it last wrote for each member and app answers "already recorded
 * today" without a query. The first request of the day, a new process or a
 * new version writes once, and `record_member_app_seen` leaves a row that
 * already says the same, so a second API instance writes nothing either.
 * The write is fire-and-forget: the request never waits on it, and a failure
 * only means the next request tries again.
 */
@Injectable()
export class AppSeenService {
  private readonly logger = new Logger(AppSeenService.name);
  /** `userId:app` → `day|platform|version|build` last written. */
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
    const value = [day, seen.platform, seen.version, seen.build].join('|');
    if (this.recorded.get(key) === value) return;

    this.remember(key, value);
    this.repo.record(userId, seen).catch((error: unknown) => {
      // Forget it, so the member's next request tries again.
      if (this.recorded.get(key) === value) this.recorded.delete(key);
      logThrowable(
        this.logger,
        'warn',
        `Failed to record the ${seen.app} app for user ${userId}`,
        error,
      );
    });
  }

  private remember(key: string, value: string): void {
    // A Map iterates in insertion order, so re-inserting keeps the most recent
    // at the end and the first key is the one heard from longest ago.
    this.recorded.delete(key);
    this.recorded.set(key, value);
    if (this.recorded.size > REMEMBERED) {
      for (const oldest of this.recorded.keys()) {
        this.recorded.delete(oldest);
        break;
      }
    }
  }
}
