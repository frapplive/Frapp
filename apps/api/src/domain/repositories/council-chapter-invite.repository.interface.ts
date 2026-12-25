import type { CouncilChapter } from '../entities/council-chapter.entity';
import type {
  CouncilChapterInvite,
  CouncilChapterInviteRow,
} from '../entities/council-chapter-invite.entity';

export const COUNCIL_CHAPTER_INVITE_REPOSITORY =
  'COUNCIL_CHAPTER_INVITE_REPOSITORY';

/** Councils' invites to chapters that aren't on Frapp yet (#9071, § 2.4). */
export interface ICouncilChapterInviteRepository {
  /** The council's invites, newest first. */
  findByCouncil(councilId: string): Promise<CouncilChapterInvite[]>;
  /**
   * Every invite sent to an address, newest first: the reader's own, verified
   * by Auth, so this one read isn't keyed by a council.
   */
  findByEmail(email: string): Promise<CouncilChapterInvite[]>;
  /**
   * Invites the chapter at this address. Again for the same chapter, it goes
   * to the new address from the start, and keeps who picked it.
   */
  save(invite: {
    council_id: string;
    directory_id: string;
    email: string;
    invited_by: string;
  }): Promise<CouncilChapterInvite>;
  /** Cancels it, with who picked it. False when the council has no such invite. */
  delete(councilId: string, id: string): Promise<boolean>;
  /**
   * The chapter is on Frapp, set up by whoever reads `email`: its councils'
   * invites to that address become links that wait on its answer. Returns
   * those links.
   */
  acceptForFounder(chapterId: string, email: string): Promise<CouncilChapter[]>;
  /**
   * Invites whose email is due (`claim_council_chapter_invites`), each handed
   * out for one try; with `inviteId`, that one's first, due or not.
   */
  claimDue(
    limit: number,
    inviteId?: string,
  ): Promise<CouncilChapterInviteRow[]>;
  /**
   * The claimed email went. `nextDueAt` is the reminder after it, null for
   * none. One whose address changed meanwhile keeps what it owes now.
   */
  settleSent(
    claimed: Pick<CouncilChapterInviteRow, 'id' | 'email' | 'notice_sent'>,
    nextDueAt: Date | null,
  ): Promise<void>;
}
