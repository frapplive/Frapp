export interface Invite {
  id: string;
  token: string;
  chapter_id: string;
  /**
   * The role's name when the invite was made. Installed phone builds send and
   * read names, so it stays; the redeem goes by {@link role_id} when it is
   * set, and by this name only when it isn't.
   */
  role: string;
  /**
   * The role the invite grants, by id (#7613), so renaming the role after
   * the invite went out doesn't change what it grants. Null for an invite
   * made before the column existed whose name matched no role then, for one
   * an older API made while the migration was ahead of it, and for one whose
   * role was deleted (`on delete set null`).
   */
  role_id: string | null;
  expires_at: string;
  created_by: string;
  used_at: string | null;
  created_at: string;
  /**
   * The address `POST /v1/invites/email` sent this invite to; null for a
   * share-link invite. Display only: redeem never matches it against the
   * redeemer's account email.
   */
  email: string | null;
  /**
   * When an officer revoked it. A revoke also sets `used_at`, so this is only
   * what tells a revoked invite from a redeemed one.
   */
  revoked_at: string | null;
  /**
   * When the email provider refused this invite's email. Such an invite
   * doesn't count toward the daily emailed-invite ceilings; its token still
   * works when shared by hand.
   */
  email_failed_at: string | null;
  /**
   * The chapter link (#3353): many people join with it until it expires or
   * an officer turns it off, so a redeem leaves `used_at` null. False for
   * every other invite, which works once.
   */
  reusable: boolean;
}
