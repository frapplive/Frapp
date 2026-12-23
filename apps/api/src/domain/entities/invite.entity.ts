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
  /**
   * Roles the invite grants beside its own and Everyone, by id (#8315):
   * never a base role, Everyone, or a role carrying `*`. Not foreign-keyed,
   * so a deleted role's id can linger; the API drops any id that no longer
   * names a role, and re-checks each against the sender's reach at redeem.
   * `[]` for an invite that gives no others, which every invite made before
   * the column existed reads.
   */
  extra_role_ids: string[];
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
  /**
   * The prospect this invite was sent from (#8823): redeeming it marks them
   * joined. Null for every other invite, and once the prospect is deleted.
   */
  rush_candidate_id: string | null;
}

/**
 * A member's own copy of a chapter link (#6560): a second token that resolves
 * to its parent invite ({@link Invite.reusable}), so the joiner's card can
 * say who shared it. The parent decides everything else: its role, its
 * lifetime, and whether it is turned off, so revoking or replacing the
 * parent kills every copy.
 */
export interface InviteShare {
  id: string;
  /** The parent chapter link. */
  invite_id: string;
  /** The parent's chapter. */
  chapter_id: string;
  /**
   * The membership that shared it, or null once that member has left (the
   * row is deleted, `on delete set null`): the copy keeps working with no
   * sharer on its card.
   */
  shared_by: string | null;
  token: string;
  created_at: string;
}
