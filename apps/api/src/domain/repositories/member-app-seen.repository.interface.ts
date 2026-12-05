import type { AppSeen } from '#domain/entities';

export const MEMBER_APP_SEEN_REPOSITORY = 'MEMBER_APP_SEEN_REPOSITORY';

/**
 * `member_app_seen` (#6611): which app each member last used, its version and
 * the day. Per member, not per chapter. Written only by the API.
 */
export interface IMemberAppSeenRepository {
  /**
   * Record that `userId` used `seen.app` today. A row that already holds
   * today's date and the same platform, version and build is left alone.
   * Resolves to whether a row was written; throws on a failed write.
   */
  record(userId: string, seen: AppSeen): Promise<boolean>;
}
