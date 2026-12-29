import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { AiConnection } from '#domain/entities/ai-connection.entity';
import type { IAiConnectionRepository } from '#domain/repositories/ai-connection.repository.interface';
import type { FrappSupabaseClient, TablesInsert } from '../database.types';
import { SUPABASE_CLIENT } from '../supabase.provider';
import { SupabaseQueryError } from '../supabase-query-error';

/**
 * Members' connected AI apps (#8039). RLS is on with no client policy, so only
 * the API reaches the table. Every query names the chapter but three:
 * `findById`, where the app's token is the boundary, and `findByClient` and
 * `clientIdsOf`, which read only one member's own rows.
 */
@Injectable()
export class SupabaseAiConnectionRepository implements IAiConnectionRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async findById(id: string): Promise<AiConnection | null> {
    const { data, error } = await this.supabase
      .from('ai_connections')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findByClient(
    userId: string,
    clientId: string,
  ): Promise<AiConnection | null> {
    const { data, error } = await this.supabase
      .from('ai_connections')
      .select('*')
      .eq('user_id', userId)
      .eq('client_id', clientId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findByMember(
    chapterId: string,
    userId: string,
  ): Promise<AiConnection[]> {
    const { data, error } = await this.supabase
      .from('ai_connections')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('user_id', userId);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findLiveByMember(
    chapterId: string,
    userId: string,
  ): Promise<AiConnection[]> {
    const { data, error } = await this.supabase.rpc('live_ai_connections', {
      p_chapter_id: chapterId,
      p_user_id: userId,
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async clientIdsOf(userId: string): Promise<string[]> {
    const { data, error } = await this.supabase
      .from('ai_connections')
      .select('client_id')
      .eq('user_id', userId);
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).map((row) => row.client_id);
  }

  async connect(data: {
    chapter_id: string;
    user_id: string;
    client_id: string;
    app: AiConnection['app'];
  }): Promise<AiConnection> {
    const row: TablesInsert<'ai_connections'> = {
      id: randomUUID(),
      chapter_id: data.chapter_id,
      user_id: data.user_id,
      client_id: data.client_id,
      app: data.app,
      created_at: new Date().toISOString(),
      last_used_at: null,
    };
    const { data: saved, error } = await this.supabase
      .from('ai_connections')
      .upsert(row, { onConflict: 'user_id,client_id' })
      .select('*')
      .single();
    if (error) throw new SupabaseQueryError(error);
    return saved;
  }

  async releaseRequest(userId: string, requestId: string): Promise<boolean> {
    const { data, error } = await this.supabase.rpc(
      'release_app_sign_in_request',
      { p_user_id: userId, p_request_id: requestId },
    );
    if (error) throw new SupabaseQueryError(error);
    return data === true;
  }

  async putBack(
    connection: AiConnection,
    replacement: AiConnection,
  ): Promise<void> {
    const { error } = await this.supabase
      .from('ai_connections')
      .update(connection)
      .eq('id', replacement.id)
      .eq('chapter_id', replacement.chapter_id);
    if (error) throw new SupabaseQueryError(error);
  }

  async markUsed(connection: AiConnection, at: string): Promise<void> {
    const { error } = await this.supabase
      .from('ai_connections')
      .update({ last_used_at: at })
      .eq('id', connection.id)
      .eq('chapter_id', connection.chapter_id);
    if (error) throw new SupabaseQueryError(error);
  }

  async remove(connection: AiConnection): Promise<void> {
    const { error } = await this.supabase
      .from('ai_connections')
      .delete()
      .eq('id', connection.id)
      .eq('chapter_id', connection.chapter_id);
    if (error) throw new SupabaseQueryError(error);
  }
}
