import {
  BackworkDraftFields,
  BackworkResource,
  BackworkDepartment,
  BackworkProfessor,
  BackworkCourse,
} from '../entities/backwork.entity';

export const BACKWORK_RESOURCE_REPOSITORY = 'BACKWORK_RESOURCE_REPOSITORY';
export const BACKWORK_DEPARTMENT_REPOSITORY = 'BACKWORK_DEPARTMENT_REPOSITORY';
export const BACKWORK_PROFESSOR_REPOSITORY = 'BACKWORK_PROFESSOR_REPOSITORY';
export const BACKWORK_COURSE_REPOSITORY = 'BACKWORK_COURSE_REPOSITORY';

export interface BackworkResourceFilter {
  department_id?: string;
  professor_id?: string;
  course_number?: string;
  year?: number;
  semester?: string;
  assignment_type?: string;
  document_variant?: string;
  search?: string;
}

/** The columns a draft's fields resolve to when it is published. */
export type BackworkPublishedColumns = Pick<
  BackworkResource,
  | 'title'
  | 'department_id'
  | 'course_number'
  | 'professor_id'
  | 'year'
  | 'semester'
  | 'assignment_type'
  | 'assignment_number'
  | 'document_variant'
  | 'tags'
>;

/**
 * Every read here but the `*Draft*` methods and `findByFileHash` leaves drafts
 * out (#5208): a draft is visible only to its uploader, through the draft
 * methods, which take the uploader. `findByFileHash` sees drafts so a file
 * already sitting in someone's drafts is still a duplicate.
 */
/** An AI fill to put on a draft (#5233, merged in SQL since #5237). */
export interface BackworkAiFill {
  fields: BackworkDraftFields;
  outcome: NonNullable<BackworkDraftFields['ai_fill']>;
  /**
   * The draft's fields as the fill read them, before the model ran. The fill
   * chose its department and course number as a pair against these; when
   * either has changed by the write, neither is set.
   */
  readFrom?: BackworkDraftFields;
}

export interface IBackworkResourceRepository {
  /** A published resource. `includeDrafts` also finds a draft, for the admin delete. */
  findById(
    id: string,
    chapterId: string,
    options?: { includeDrafts?: boolean },
  ): Promise<BackworkResource | null>;
  findByChapter(
    chapterId: string,
    filters?: BackworkResourceFilter,
  ): Promise<BackworkResource[]>;
  /** Chapter-scoped: an id from another chapter is simply not returned. */
  findByIds(ids: string[], chapterId: string): Promise<BackworkResource[]>;
  findByFileHash(
    chapterId: string,
    fileHash: string,
  ): Promise<BackworkResource | null>;
  create(data: Partial<BackworkResource>): Promise<BackworkResource>;
  delete(id: string, chapterId: string): Promise<void>;
  /** The uploader's drafts in the chapter, oldest first (upload order). */
  findDrafts(
    chapterId: string,
    uploaderId: string,
  ): Promise<BackworkResource[]>;
  /** The uploader's drafts among `ids`; anything else is simply not returned. */
  findDraftsByIds(
    ids: string[],
    chapterId: string,
    uploaderId: string,
  ): Promise<BackworkResource[]>;
  /**
   * Sets the keys in `set` and removes the keys in `clear` on each of the
   * uploader's drafts among `ids`, and takes every key it touched off
   * `ai_filled`. Merged in one SQL statement per call (#5237), so a fill or
   * another edit that lands meanwhile is kept, not overwritten. Returns the
   * drafts it changed; an id that isn't the uploader's draft is left out.
   */
  editDraftFields(
    ids: string[],
    chapterId: string,
    uploaderId: string,
    change: { set: BackworkDraftFields; clear: string[] },
  ): Promise<BackworkResource[]>;
  /**
   * Puts an AI fill on one of the uploader's drafts, merged in SQL (#5237):
   * each of `fields` lands only where the draft still has no value, those
   * keys join `ai_filled`, and `ai_fill` is set to `outcome`. When `readFrom`
   * is given and the draft's department or course number has changed since
   * it, the fill sets neither of the two. Null when it is no longer the
   * uploader's draft.
   */
  applyAiFill(
    id: string,
    chapterId: string,
    uploaderId: string,
    fill: BackworkAiFill,
  ): Promise<BackworkResource | null>;
  /**
   * Marks one of the uploader's drafts as being AI-filled, only when no other
   * fill holds it: no claim, or one started before `staleBefore`. One
   * conditional update, so of two fills racing for the same draft, on any
   * number of API instances, one wins. Returns the claim's timestamp, which
   * `releaseAiFill` needs; null when another fill holds the draft or it is
   * no longer the uploader's draft.
   */
  claimAiFill(
    id: string,
    chapterId: string,
    uploaderId: string,
    now: Date,
    staleBefore: Date,
  ): Promise<string | null>;
  /**
   * Clears a claim `claimAiFill` returned, unless a later fill has since
   * taken the draft over (its claim went stale).
   */
  releaseAiFill(id: string, chapterId: string, claim: string): Promise<void>;
  /**
   * Rows, drafts included, whose file is at this path: a path already in use
   * is never taken by another row, nor deleted while one still points at it.
   */
  countByStoragePath(chapterId: string, storagePath: string): Promise<number>;
  /**
   * Points a draft at a new, redacted stored file, sets or removes
   * `pages_unchecked` by whether it is `unseen`, and removes `ai_fill`, from
   * its fields as they stand in the database, leaving every other key (#5237),
   * only while it is the uploader's draft. Null when it isn't.
   */
  replaceDraftFile(
    id: string,
    chapterId: string,
    uploaderId: string,
    file: { storage_path: string; file_hash: string; unseen: boolean },
  ): Promise<BackworkResource | null>;
  /**
   * Writes the resolved columns and clears `draft_fields`, only while the row
   * is still the uploader's draft. Null when it isn't (published by another
   * tab, deleted), so a publish never runs twice.
   */
  publishDraft(
    id: string,
    chapterId: string,
    uploaderId: string,
    columns: BackworkPublishedColumns,
  ): Promise<BackworkResource | null>;
  /** Deletes the rows that are still the uploader's drafts, and answers those. */
  deleteDrafts(
    ids: string[],
    chapterId: string,
    uploaderId: string,
  ): Promise<Pick<BackworkResource, 'id' | 'storage_path'>[]>;
  /** Count of resources still tagged with this department, for the delete guard. */
  countByDepartment(chapterId: string, departmentId: string): Promise<number>;
  /** Count of resources still tagged with this professor, for the delete guard. */
  countByProfessor(chapterId: string, professorId: string): Promise<number>;
  /** Reassigns every resource tagged `fromId` to `toId`. Returns the count moved. */
  reassignDepartment(
    chapterId: string,
    fromId: string,
    toId: string,
  ): Promise<number>;
  /** Reassigns every resource tagged `fromId` to `toId`. Returns the count moved. */
  reassignProfessor(
    chapterId: string,
    fromId: string,
    toId: string,
  ): Promise<number>;
}

export interface IBackworkDepartmentRepository {
  findByChapter(chapterId: string): Promise<BackworkDepartment[]>;
  findByCode(
    chapterId: string,
    code: string,
  ): Promise<BackworkDepartment | null>;
  /** Chapter-scoped; resolves to `null` when no department in `chapterId` has `id`. */
  findById(id: string, chapterId: string): Promise<BackworkDepartment | null>;
  create(data: Partial<BackworkDepartment>): Promise<BackworkDepartment>;
  /** Chapter-scoped; resolves to `null` when no department in `chapterId` has `id`. */
  update(
    id: string,
    chapterId: string,
    data: Partial<BackworkDepartment>,
  ): Promise<BackworkDepartment | null>;
  delete(id: string, chapterId: string): Promise<void>;
}

export interface IBackworkProfessorRepository {
  findByChapter(chapterId: string): Promise<BackworkProfessor[]>;
  findByName(
    chapterId: string,
    name: string,
  ): Promise<BackworkProfessor | null>;
  /** Chapter-scoped; resolves to `null` when no professor in `chapterId` has `id`. */
  findById(id: string, chapterId: string): Promise<BackworkProfessor | null>;
  create(data: Partial<BackworkProfessor>): Promise<BackworkProfessor>;
  /** Chapter-scoped; resolves to `null` when no professor in `chapterId` has `id`. */
  update(
    id: string,
    chapterId: string,
    data: Partial<BackworkProfessor>,
  ): Promise<BackworkProfessor | null>;
  delete(id: string, chapterId: string): Promise<void>;
}

/**
 * One write to a course's name and nicknames. `name` applies only when
 * `setName`; with `mayRename` false it only fills an empty name. Nicknames:
 * stored minus `remove` (case-insensitive), plus `add`, de-duplicated.
 */
export interface BackworkCourseWrite {
  departmentId: string;
  courseNumber: string;
  setName: boolean;
  name: string | null;
  mayRename: boolean;
  add: string[];
  remove: string[];
  /**
   * For a department merge, which must not fail on the table's limits: drop
   * any nickname over 60 characters and keep the first 20, stored first.
   */
  clamp?: boolean;
}

export interface IBackworkCourseRepository {
  findByChapter(chapterId: string): Promise<BackworkCourse[]>;
  /** Every course of one department, for the department merge. */
  findByDepartment(
    chapterId: string,
    departmentId: string,
  ): Promise<BackworkCourse[]>;
  /**
   * The course with this department and number, the number compared trimmed
   * and case-insensitively; `null` when none is named yet.
   */
  findByCourse(
    chapterId: string,
    departmentId: string,
    courseNumber: string,
  ): Promise<BackworkCourse | null>;
  /** Chapter-scoped; resolves to `null` when no course in `chapterId` has `id`. */
  findById(id: string, chapterId: string): Promise<BackworkCourse | null>;
  /**
   * Creates or edits a course's entry in one statement (the database's
   * `backwork_course_write`), applied to the row as it is when it runs.
   * Resolves to `null` when the department isn't in `chapterId`.
   */
  write(
    chapterId: string,
    edit: BackworkCourseWrite,
  ): Promise<BackworkCourse | null>;
  delete(id: string, chapterId: string): Promise<void>;
}
