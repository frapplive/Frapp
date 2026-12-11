import type { IInviteRepository } from '#domain/repositories/invite.repository.interface';
import type { Invite, InviteShare } from '#domain/entities/invite.entity';

/** An invite token resolved: the invite it opens, and the copy it came by. */
export type ResolvedInviteToken = {
  invite: Invite;
  /** The member's copy of a chapter link the token was (#6560), or null. */
  share: InviteShare | null;
};

/**
 * The invite behind a token, whichever kind it is (#6560): an invite's own
 * token, or a member's copy of a chapter link (`invite_shares`), which opens
 * its parent. The one place every token route resolves one, so details,
 * funnel, preview, redeem and ask-for-new-link can't disagree.
 *
 * A copy opens only a chapter link in its own chapter: a copy whose parent is
 * gone, is not a chapter link, or sits in another chapter than the copy says
 * answers null, as an unknown token does. Whether the parent still works
 * (expired, turned off) is the caller's question, as for any invite, so a
 * revoked or replaced parent kills every copy.
 */
export async function resolveInviteToken(
  repo: IInviteRepository,
  token: string,
): Promise<ResolvedInviteToken | null> {
  const invite = await repo.findByToken(token);
  if (invite) return { invite, share: null };
  const share = await repo.findShareByToken(token);
  if (!share) return null;
  const parent = await repo.findById(share.invite_id);
  if (!parent || !parent.reusable || parent.chapter_id !== share.chapter_id) {
    return null;
  }
  return { invite: parent, share };
}
