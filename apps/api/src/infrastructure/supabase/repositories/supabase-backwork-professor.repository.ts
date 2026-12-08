import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type {
  FrappSupabaseClient,
  TablesInsert,
  TablesUpdate,
} from '../database.types';
import type { IBackworkProfessorRepository } from '#domain/repositories/backwork.repository.interface';
import { BackworkProfessor } from '#domain/entities/backwork.entity';
import { SupabaseQueryError } from '../supabase-query-error';
import { fetchAllPages } from '../supabase.utils';

@Injectable()
export class SupabaseBackworkProfessorRepository implements IBackworkProfessorRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async findByChapter(chapterId: string): Promise<BackworkProfessor[]> {
    // Paged: PostgREST cuts a response at 1,000 rows with no error, and
    // `/backwork` joins every file to this list, so a row past the cut would
    // drop out of its search and filters (#3525). `id` makes the order total.
    return fetchAllPages(
      (from, to) =>
        this.supabase
          .from('backwork_professors')
          .select('*')
          .eq('chapter_id', chapterId)
          .order('name', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      { pageSize: 1000 },
    );
  }

  async findByName(
    chapterId: string,
    name: string,
  ): Promise<BackworkProfessor | null> {
    const { data, error } = await this.supabase
      .from('backwork_professors')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('name', name)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findById(
    id: string,
    chapterId: string,
  ): Promise<BackworkProfessor | null> {
    const { data, error } = await this.supabase
      .from('backwork_professors')
      .select('*')
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async create(
    data: TablesInsert<'backwork_professors'>,
  ): Promise<BackworkProfessor> {
    const { data: created, error } = await this.supabase
      .from('backwork_professors')
      .insert(data)
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return created;
  }

  async update(
    id: string,
    chapterId: string,
    data: TablesUpdate<'backwork_professors'>,
  ): Promise<BackworkProfessor | null> {
    // Same chapter-scoped-filter shape as the department repository's update.
    const { data: updated, error } = await this.supabase
      .from('backwork_professors')
      .update(data)
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .select()
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return updated;
  }

  async delete(id: string, chapterId: string): Promise<void> {
    const { error } = await this.supabase
      .from('backwork_professors')
      .delete()
      .eq('id', id)
      .eq('chapter_id', chapterId);
    if (error) throw new SupabaseQueryError(error);
  }
}
