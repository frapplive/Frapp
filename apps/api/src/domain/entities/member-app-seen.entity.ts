/** The apps a member can use Frapp through (#6611). */
export type SeenApp = 'web' | 'mobile' | 'desktop';

/**
 * Which app sent a request, its kind of device and its version, as the API
 * records it in `member_app_seen` (#6611). The web dashboard names neither a
 * platform nor a version, so both are null for it; only the phone app sends
 * a build number.
 */
export interface AppSeen {
  app: SeenApp;
  /** `ios` / `android`, or `mac` / `windows` / `linux` for the desktop app. */
  platform: string | null;
  /** As the client sent it, digits and dots: `0.13`, `0.4.1`. */
  version: string | null;
  build: number | null;
}

/** A row of `member_app_seen`: one member's latest use of one app. */
export interface MemberAppSeen extends AppSeen {
  user_id: string;
  /** The UTC day of the latest request recorded, `YYYY-MM-DD`. */
  last_seen_on: string;
}
