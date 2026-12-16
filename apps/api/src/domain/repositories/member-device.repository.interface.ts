import type { DeviceSeen, MemberDeviceRow } from '#domain/entities';

export const MEMBER_DEVICE_REPOSITORY = 'MEMBER_DEVICE_REPOSITORY';

/**
 * `member_devices` and the member's own Auth sessions (#6564). Per member,
 * not per chapter. Every call takes the member's `users.id` and touches only
 * sessions of that member's Auth user; the SQL functions enforce it.
 */
export interface IMemberDeviceRepository {
  /** Record a request from `sessionId`. Resolves to whether a row was written. */
  record(userId: string, sessionId: string, seen: DeviceSeen): Promise<boolean>;
  /** The member's live sessions, most recently used first. */
  list(userId: string): Promise<MemberDeviceRow[]>;
  /** End one of the member's sessions. Resolves to whether one ended. */
  signOut(userId: string, sessionId: string): Promise<boolean>;
  /** End every session of the member's but `keepSessionId`. Resolves to how many. */
  signOutOthers(userId: string, keepSessionId: string): Promise<number>;
}
