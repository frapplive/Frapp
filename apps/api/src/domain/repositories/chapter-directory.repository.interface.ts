import type {
  ChapterDirectoryEntry,
  ChapterDirectoryRequest,
} from '../entities/chapter-directory.entity';

export const CHAPTER_DIRECTORY_REPOSITORY = 'CHAPTER_DIRECTORY_REPOSITORY';

/** A directory entry as onboarding autocomplete returns it. */
export type ChapterDirectorySearchResult = Pick<
  ChapterDirectoryEntry,
  | 'id'
  | 'org_letters'
  | 'org_name'
  | 'archetype'
  | 'chapter_designation'
  | 'university'
  | 'university_short'
  | 'founded_year'
  | 'default_colors'
  | 'website'
>;

/**
 * A search row as the endpoint answers it: whether a chapter on Frapp already
 * links the row (#6562), so nobody founds a second copy.
 */
export type ChapterDirectorySearchRow = ChapterDirectorySearchResult & {
  on_frapp: boolean;
};

/** A backfill candidate raised by onboarding; the table fills the rest. */
export type NewChapterDirectoryRequest = Pick<
  ChapterDirectoryRequest,
  | 'chapter_id'
  | 'requested_by'
  | 'org_letters'
  | 'org_name'
  | 'chapter_designation'
  | 'university'
  | 'university_short'
  | 'founded_year'
  | 'archetype'
>;

/**
 * The curated national directory (`chapter_directory`, global, not
 * chapter-scoped) and the backfill queue onboarding feeds
 * (`chapter_directory_requests`).
 */
export interface IChapterDirectoryRepository {
  /**
   * Word-prefix search with typo tolerance over the directory, optionally
   * narrowed to a school by a word prefix of its name, short name or an
   * alias. An empty `query` with a school lists its chapters; with no school
   * it finds nothing.
   */
  search(
    query: string,
    university: string | undefined,
    limit: number,
  ): Promise<ChapterDirectorySearchResult[]>;
  createRequest(request: NewChapterDirectoryRequest): Promise<void>;
  /**
   * The organization name of one directory row (`org_name`), or null when no
   * row has that id. A chapter created from the directory keeps the row's id
   * in `chapters.directory_id`, so this names its organization however the
   * chapter has been renamed since (#3372).
   */
  findOrgNameById(id: string): Promise<string | null>;
  /**
   * Which of these directory rows a chapter on Frapp already links
   * (`chapters.directory_id`), so Find your chapter can say a chapter is
   * already here (Cutover 4.4, #6562). One nobody is in doesn't count
   * (#8873). Answers row ids only: never which chapter, its name or its size.
   */
  findLinkedIds(ids: readonly string[]): Promise<Set<string>>;
}
