import type { SeenApp } from './member-app-seen.entity';

/**
 * What a request says about the device it came from, as the API records it in
 * `member_devices` (#6564): the app, the kind of device, and a label a member
 * would recognise ("iPhone 17", "Chrome on Windows"). The label is null when
 * the request names nothing usable.
 */
export interface DeviceSeen {
  app: SeenApp;
  /** `ios` / `android`, `mac` / `windows` / `linux`, or null for the web. */
  platform: string | null;
  label: string | null;
}

/**
 * One of a member's live Auth sessions, as `list_member_devices` returns it.
 * `app`, `platform` and `label` are null for a session the API has not seen
 * since `member_devices` existed; `user_agent` is what Auth itself recorded
 * at sign-in, the fallback for naming it.
 */
export interface MemberDeviceRow {
  session_id: string;
  app: SeenApp | null;
  platform: string | null;
  label: string | null;
  user_agent: string | null;
  signed_in_at: string | null;
  last_seen_at: string | null;
}
