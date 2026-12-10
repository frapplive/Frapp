/**
 * A chapter on the marketing site's waitlist (#7520): `waitlist_signups`.
 * The first 25 by `created_at` are the founding chapters.
 */
export interface WaitlistSignup {
  id: string;
  /** Trimmed and lower case; unique. */
  email: string;
  school: string | null;
  organization: string | null;
  /** The site version the sign-up came from, as its page views carry it. */
  site_version: string;
  /** SHA-256 hex of the token the first join answered; never changes. */
  edit_token_hash: string;
  /**
   * SHA-256 hex of the token the latest join with an address already on the
   * list answered. That token only fills details still empty.
   */
  rejoin_token_hash: string | null;
  confirmation_sent_at: string | null;
  created_at: string;
  updated_at: string;
}
