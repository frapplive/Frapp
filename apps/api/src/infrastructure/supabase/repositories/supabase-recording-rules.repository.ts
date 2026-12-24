import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';
import { fetchAllPages } from '../supabase.utils';
import { chunkIds } from '#domain/utils/chunk-ids';
import type { IRecordingRulesRepository } from '#domain/repositories/recording-rules.repository.interface';

const PAGE = 1000;

@Injectable()
export class SupabaseRecordingRulesRepository implements IRecordingRulesRepository {
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: FrappSupabaseClient,
  ) {}

  async findOff(): Promise<Set<string>> {
    const chapters = await fetchAllPages(
      (from, to, withCount) =>
        this.supabase
          .from('chapters')
          .select('id', withCount ? { count: 'exact' } : undefined)
          .eq('analytics_opt_out', true)
          .eq('synthetic', false)
          .order('id')
          .range(from, to),
      { pageSize: PAGE },
    );
    const off = new Set(chapters.map((chapter) => chapter.id));

    const people = new Set<string>();
    for (const member of await this.members('chapter_id', [...off])) {
      people.add(member.user_id);
    }
    for (const member of await this.members('user_id', [...people])) {
      if (!off.has(member.chapter_id)) people.delete(member.user_id);
    }
    return new Set([...off, ...people]);
  }

  async findUserIds(emails: readonly string[]): Promise<Set<string>> {
    if (emails.length === 0) return new Set();
    const { data, error } = await this.supabase
      .from('users')
      .select('id')
      .in('email', emails);
    if (error) throw new SupabaseQueryError(error);
    return new Set(data.map((user) => user.id));
  }

  private async members(column: 'chapter_id' | 'user_id', ids: string[]) {
    const pages = await Promise.all(
      chunkIds(ids).map((chunk) =>
        fetchAllPages(
          (from, to, withCount) =>
            this.supabase
              .from('members')
              .select(
                'user_id, chapter_id',
                withCount ? { count: 'exact' } : undefined,
              )
              .in(column, chunk)
              .order('id')
              .range(from, to),
          { pageSize: PAGE },
        ),
      ),
    );
    return pages.flat();
  }
}
