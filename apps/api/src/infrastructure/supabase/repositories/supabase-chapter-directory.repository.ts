import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient, TablesInsert } from '../database.types';
import type {
  ChapterDirectorySearchResult,
  IChapterDirectoryRepository,
} from '#domain/repositories/chapter-directory.repository.interface';
import { SupabaseQueryError } from '../supabase-query-error';
import type { PagedQueryResult } from '../supabase.utils';
import { chapterWasUsed } from './chapter-was-used';

const SEARCH_COLUMNS =
  'id, org_letters, org_name, archetype, chapter_designation, university, university_short, founded_year, default_colors, website';

/** A chapter that links a directory row, as `findLinkedIds` reads it. */
interface LinkingChapter {
  id: string;
  directory_id: string;
  legal_accepted_by: string | null;
  created_at: string;
  members: { user_id: string }[];
}

@Injectable()
export class SupabaseChapterDirectoryRepository implements IChapterDirectoryRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  /**
   * Onboarding autocomplete through `search_chapter_directory`
   * (20261107043000_chapter_directory_search.sql): every word of the query
   * starts a word of the organization, letters, chapter, school or its
   * aliases ("phi gam rens" finds Tau Nu at Rensselaer), and a longer word
   * may be a close misspelling. The raw query travels as one opaque argument
   * and is never spliced into a filter. `university` narrows by school name,
   * short name or alias; with it and an empty query the call lists that
   * school's chapters, and with neither it finds nothing.
   *
   * The explicit `select` is the autocomplete contract: the generated
   * `search_*` columns and the aliases stay out of the response.
   */
  async search(
    q: string,
    university: string | undefined,
    limit: number,
  ): Promise<ChapterDirectorySearchResult[]> {
    const { data, error } = (await this.supabase
      .rpc('search_chapter_directory', {
        p_query: q,
        p_university: university ?? null,
        p_limit: limit,
      })
      .select(
        SEARCH_COLUMNS,
      )) as PagedQueryResult<ChapterDirectorySearchResult>;

    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findOrgNameById(id: string): Promise<string | null> {
    const { data, error } = await this.supabase
      .from('chapter_directory')
      .select('org_name')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data?.org_name ?? null;
  }

  async findAtUniversity(
    university: string,
  ): Promise<ChapterDirectorySearchResult[]> {
    const { data, error } = await this.supabase
      .from('chapter_directory')
      .select(SEARCH_COLUMNS)
      .eq('university', university)
      .neq('source', 'retired');
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findByIds(
    ids: readonly string[],
  ): Promise<ChapterDirectorySearchResult[]> {
    if (!ids.length) return [];
    const { data, error } = await this.supabase
      .from('chapter_directory')
      .select(SEARCH_COLUMNS)
      .in('id', [...ids]);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findLinkedIds(
    ids: readonly string[],
    except?: { startedBy: string; since: Date },
  ): Promise<Set<string>> {
    const chapters = await this.linkedChapters(ids, except);
    return new Set(chapters.map((chapter) => chapter.directory_id));
  }

  async findLinkedChapters(
    ids: readonly string[],
  ): Promise<Map<string, string>> {
    const chapters = await this.linkedChapters(ids);
    return new Map(
      chapters.map((chapter) => [chapter.directory_id, chapter.id]),
    );
  }

  /**
   * One read of `chapters` by `directory_id`, through the service client: the
   * question crosses chapters by design (is anyone already here?). Synthetic
   * chapters don't count.
   */
  private async linkedChapters(
    ids: readonly string[],
    except?: { startedBy: string; since: Date },
  ): Promise<LinkingChapter[]> {
    const wanted = [...new Set(ids)].filter(Boolean);
    if (wanted.length === 0) return [];
    const { data, error } = await this.supabase
      .from('chapters')
      .select(
        'id, directory_id, legal_accepted_by, created_at, members(user_id)',
      )
      // Two tell a founder on their own from a chapter with others in it.
      .limit(2, { referencedTable: 'members' })
      .in('directory_id', wanted)
      // A synthetic chapter (the walk chapter, #7640) never makes a real
      // chapter's row read as taken.
      .eq('synthetic', false);
    if (error) throw new SupabaseQueryError(error);
    const chapters = (data ?? []) as unknown as LinkingChapter[];
    const linked = await Promise.all(
      chapters.map(async (chapter) => {
        const [first, second] = chapter.members;
        // What a setup that stopped partway leaves has nobody in it, and nor
        // does a chapter whose last member deleted their account (#8873).
        if (!first) return chapterWasUsed(this.supabase, chapter.id);
        const theirsToOpenAgain =
          !!except &&
          !second &&
          first.user_id === except.startedBy &&
          chapter.legal_accepted_by === except.startedBy &&
          Date.parse(chapter.created_at) >= except.since.getTime();
        return !theirsToOpenAgain;
      }),
    );
    return chapters.filter((_, index) => linked[index]);
  }

  async createRequest(
    request: TablesInsert<'chapter_directory_requests'>,
  ): Promise<void> {
    const { error } = await this.supabase
      .from('chapter_directory_requests')
      .insert(request);
    if (error) throw new SupabaseQueryError(error);
  }
}
