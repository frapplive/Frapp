/**
 * A member muted in one chat channel, or in every channel of the chapter
 * (#6334, `spec/behavior/chat/README.md` § Mutes): until an officer unmutes
 * them, they can't post, reply or react there. They still read, and DMs are
 * never muted. The table is API-only (RLS on, no policy).
 */
export interface ChatMute {
  id: string;
  /** The muted channel, or `null` for every channel in the chapter. */
  channel_id: string | null;
  /** The muted member's `members.id`. */
  member_id: string;
  chapter_id: string;
  /** The officer's optional reason, shown to the member and to officers who can mute. */
  reason: string | null;
  /** The `users.id` of the officer who muted them. */
  muted_by: string | null;
  created_at: string;
}
