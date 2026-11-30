import type {
  ChapterGroup,
  ChapterGroupMembership,
} from '../entities/chapter-group.entity';

export const CHAPTER_GROUP_REPOSITORY = 'CHAPTER_GROUP_REPOSITORY';

/**
 * The groups Frapp keeps from member details (#4076, #5778), read only:
 * the database writes them. Manual groups are gone (#6290), and every read
 * here leaves one out.
 */
export interface IChapterGroupRepository {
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
