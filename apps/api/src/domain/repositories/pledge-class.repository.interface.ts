import { Member } from '../entities/member.entity';
import {
  ClassMemberOrder,
  PledgeClass,
  PledgeClassAssignment,
} from '../entities/pledge-class.entity';

export const PLEDGE_CLASS_REPOSITORY = 'PLEDGE_CLASS_REPOSITORY';

export interface IPledgeClassRepository {
  /** The chapter's list, oldest class first. */
  findByChapter(chapterId: string): Promise<PledgeClass[]>;
  findById(id: string, chapterId: string): Promise<PledgeClass | null>;
  /**
   * Resolves to `null` when the chapter already has a class of that name
   * (compared trimmed and case-insensitively by the unique index).
   */
  create(data: Partial<PledgeClass>): Promise<PledgeClass | null>;
  /**
   * `null` when the name is taken, as {@link create}; `undefined` when no such
   * class exists in the chapter.
   */
  rename(
    id: string,
    chapterId: string,
    name: string,
  ): Promise<PledgeClass | null | undefined>;
  /**
   * Sets each listed class's position to its place in `ids`, in one statement
   * (`reorder_chapter_pledge_classes`). Returns the rows it moved.
   */
  reorder(chapterId: string, ids: string[]): Promise<PledgeClass[]>;
  /** Members of the class keep their order number and lose the class. */
  delete(id: string, chapterId: string): Promise<void>;
  /**
   * Sets class and order number on each listed member of the chapter, all or
   * none (`assign_member_pledge_classes`). Resolves to the rows it changed,
   * or to which side was wrong when nothing was written: a listed member who
   * is not in the chapter, or a class that is not one of the chapter's.
   */
  assignMembers(
    chapterId: string,
    assignments: PledgeClassAssignment[],
  ): Promise<Member[] | 'member_not_found' | 'class_not_found'>;
  /**
   * Writes each listed class's members in the order given, moving a member
   * listed under another listed class into it, all or none
   * (`set_fraternal_order`, #6529). `'stale'` when the lists aren't exactly
   * the members of those classes now; `'class_not_found'` when a class isn't
   * the chapter's.
   */
  setFraternalOrder(
    chapterId: string,
    classes: ClassMemberOrder[],
  ): Promise<Member[] | 'stale' | 'class_not_found'>;
  /**
   * Puts `memberIds` at the places their typed order numbers name inside
   * their classes, everyone else keeping the stored order
   * (`rank_pledge_classes_by_order_number`): what a legacy editor's number
   * change means since #6529.
   */
  rankClassesByOrderNumber(
    chapterId: string,
    classIds: string[],
    memberIds: string[],
  ): Promise<void>;
}
