import type {
  ChapterGroup,
  ChapterGroupMembership,
} from '../entities/chapter-group.entity';

export const CHAPTER_GROUP_REPOSITORY = 'CHAPTER_GROUP_REPOSITORY';

/** What an officer may change on a pledge class, class year or major (#6317). */
export type ChapterGroupChanges = Partial<
  Pick<ChapterGroup, 'color' | 'mentionable'>
>;

/**
 * The groups Frapp keeps from member details (#4076, #5778): the database
 * writes them and who is in them; only their color and ping switch are the
 * chapter's to change. Manual groups are gone (#6290), and every read or
 * write here leaves one out.
 */
export interface IChapterGroupRepository {
  /**
   * Change a pledge class's, class year's or major's color or ping switch.
   * `null` when the chapter has no such group (a manual one included).
   */
  update(
    id: string,
    chapterId: string,
    changes: ChapterGroupChanges,
  ): Promise<ChapterGroup | null>;
  /** Every group of the chapter but a manual one, empty ones included. */
  findByChapter(chapterId: string): Promise<ChapterGroup[]>;
  findById(id: string, chapterId: string): Promise<ChapterGroup | null>;
  /**
   * Who is in each group of the chapter, every kind
   * (`chapter_group_memberships`), read whole however many pages it takes.
   */
  findMemberships(chapterId: string): Promise<ChapterGroupMembership[]>;
  /** Who is in one group now, sorted. */
  findMemberIds(chapterId: string, groupId: string): Promise<string[]>;
  /**
   * The groups one member is in that can open a channel: every kind but a
   * class year or a major (`groupKindOpensChannels`). For channel access
   * only.
   */
  findGroupIdsForUser(chapterId: string, userId: string): Promise<string[]>;
  /** Whether any channel's or category's who-can-see or who-can-post names it. */
  isNamedOnChannelList(chapterId: string, groupId: string): Promise<boolean>;
}
