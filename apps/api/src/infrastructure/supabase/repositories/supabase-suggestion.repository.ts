import { Inject, Injectable } from '@nestjs/common';
import type {
  SuggestionCard,
  SuggestionState,
  SuggestionView,
} from '@repo/validation';
import type {
  ClaimedSuggestionMail,
  SuggestionAudience,
  SuggestionBlockRow,
  SuggestionCommentRow,
  SuggestionListResult,
  SuggestionReadResult,
  SuggestionRow,
  SuggestionViewer,
} from '#domain/entities/suggestion.entity';
import { PG_UNIQUE_VIOLATION } from '#domain/constants/postgres-error-codes';
import type { ISuggestionRepository } from '#domain/repositories/suggestion.repository.interface';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';

const COLUMNS =
  'id, chapter_id, author_id, title, details, state, state_at, built_told_at, merged_into_id, edited_at, mail_due_at, mail_attempts, created_at';
const COMMENT_COLUMNS =
  'id, suggestion_id, chapter_id, author_id, from_team, body, created_at';

const viewerArgs = (viewer: SuggestionViewer) => ({
  p_chapter_id: viewer.chapterId,
  p_user_id: viewer.userId,
  p_team: viewer.team,
});

/**
 * The suggestions board (#8869). Everything a member is shown comes from
 * `suggestion_list`, `suggestion_read` and `suggestion_matches`, which leave
 * out the names this viewer may not see. The rows read here directly (`find`,
 * `findComment`) hold ids and are for deciding a write, never for answering.
 */
@Injectable()
export class SupabaseSuggestionRepository implements ISuggestionRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async list(
    viewer: SuggestionViewer,
    page: {
      view: SuggestionView;
      query: string | null;
      limit: number;
      offset: number;
    },
  ): Promise<SuggestionListResult> {
    const { data, error } = await this.supabase.rpc('suggestion_list', {
      ...viewerArgs(viewer),
      p_view: page.view,
      p_query: page.query,
      p_limit: page.limit,
      p_offset: page.offset,
    });
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async read(
    viewer: SuggestionViewer,
    id: string,
  ): Promise<SuggestionReadResult> {
    const { data, error } = await this.supabase.rpc('suggestion_read', {
      ...viewerArgs(viewer),
      p_id: id,
    });
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async matches(
    viewer: SuggestionViewer,
    text: string,
    limit: number,
  ): Promise<SuggestionCard[]> {
    const { data, error } = await this.supabase.rpc('suggestion_matches', {
      ...viewerArgs(viewer),
      p_text: text,
      p_limit: limit,
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async find(id: string): Promise<SuggestionRow | null> {
    const { data, error } = await this.supabase
      .from('suggestions')
      .select(COLUMNS)
      .eq('id', id)
      .neq('state', 'removed')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async create(
    viewer: SuggestionViewer,
    input: { title: string; details: string | null },
    dailyLimit: number,
  ): Promise<string | null> {
    const { data, error } = await this.supabase.rpc('suggestion_create', {
      p_chapter_id: viewer.chapterId,
      p_user_id: viewer.userId,
      p_title: input.title,
      p_details: input.details,
      p_daily_limit: dailyLimit,
    });
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async edit(
    id: string,
    authorId: string,
    input: { title: string; details: string | null },
  ): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('suggestions')
      .update({ ...input, edited_at: new Date().toISOString() })
      .eq('id', id)
      .eq('author_id', authorId)
      .neq('state', 'merged')
      .neq('state', 'removed')
      .select('id');
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length > 0;
  }

  async delete(id: string, authorId: string): Promise<boolean> {
    const { data, error } = await this.supabase.rpc('suggestion_delete', {
      p_id: id,
      p_author_id: authorId,
    });
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async setState(
    id: string,
    state: SuggestionState | 'removed',
  ): Promise<void> {
    const { error } = await this.supabase
      .from('suggestions')
      .update({ state, state_at: new Date().toISOString() })
      .eq('id', id)
      .neq('state', 'merged');
    if (error) throw new SupabaseQueryError(error);
  }

  async claimBuiltNotice(id: string): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('suggestions')
      .update({ built_told_at: new Date().toISOString() })
      .eq('id', id)
      .is('built_told_at', null)
      .select('id');
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length > 0;
  }

  async merge(id: string, intoId: string): Promise<boolean> {
    const { data, error } = await this.supabase.rpc('suggestion_merge', {
      p_id: id,
      p_into_id: intoId,
    });
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async addUpvote(id: string, viewer: SuggestionViewer): Promise<void> {
    const { error } = await this.supabase.from('suggestion_upvotes').upsert(
      {
        suggestion_id: id,
        user_id: viewer.userId,
        chapter_id: viewer.chapterId,
      },
      { onConflict: 'suggestion_id,user_id', ignoreDuplicates: true },
    );
    if (error) throw new SupabaseQueryError(error);
  }

  async removeUpvote(id: string, userId: string): Promise<void> {
    const { error } = await this.supabase
      .from('suggestion_upvotes')
      .delete()
      .eq('suggestion_id', id)
      .eq('user_id', userId);
    if (error) throw new SupabaseQueryError(error);
  }

  async addComment(
    row: Parameters<ISuggestionRepository['addComment']>[0],
  ): Promise<void> {
    const { error } = await this.supabase
      .from('suggestion_comments')
      .insert(row);
    if (error) throw new SupabaseQueryError(error);
  }

  async findComment(
    suggestionId: string,
    commentId: string,
  ): Promise<SuggestionCommentRow | null> {
    const { data, error } = await this.supabase
      .from('suggestion_comments')
      .select(COMMENT_COLUMNS)
      .eq('id', commentId)
      .eq('suggestion_id', suggestionId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async deleteComment(commentId: string): Promise<void> {
    const { error } = await this.supabase
      .from('suggestion_comments')
      .delete()
      .eq('id', commentId);
    if (error) throw new SupabaseQueryError(error);
  }

  async audience(
    id: string,
    upvoters: boolean,
    exceptId: string,
  ): Promise<SuggestionAudience[]> {
    const { data, error } = await this.supabase.rpc('suggestion_audience', {
      p_id: id,
      p_upvoters: upvoters,
      p_except_id: exceptId,
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async report(
    row: Parameters<ISuggestionRepository['report']>[0],
  ): Promise<string | null> {
    const { data, error } = await this.supabase
      .from('suggestion_reports')
      .insert(row)
      .select('id')
      .single();
    // `suggestion_reports_once`: the same person, about the same words.
    if (error?.code === PG_UNIQUE_VIOLATION) return null;
    if (error) throw new SupabaseQueryError(error);
    return data.id;
  }

  async block(
    blockerId: string,
    blocked: { userId: string; chapterId: string },
  ): Promise<void> {
    const { error } = await this.supabase.from('suggestion_blocks').upsert(
      {
        blocker_user_id: blockerId,
        blocked_user_id: blocked.userId,
        chapter_id: blocked.chapterId,
      },
      {
        onConflict: 'blocker_user_id,blocked_user_id,chapter_id',
        ignoreDuplicates: true,
      },
    );
    if (error) throw new SupabaseQueryError(error);
  }

  async findBlocks(
    blockerId: string,
  ): Promise<Pick<SuggestionBlockRow, 'id' | 'created_at'>[]> {
    const { data, error } = await this.supabase
      .from('suggestion_blocks')
      .select('id, created_at')
      .eq('blocker_user_id', blockerId)
      .order('created_at', { ascending: false });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async unblock(id: string, blockerId: string): Promise<void> {
    const { error } = await this.supabase
      .from('suggestion_blocks')
      .delete()
      .eq('id', id)
      .eq('blocker_user_id', blockerId);
    if (error) throw new SupabaseQueryError(error);
  }

  async claimMail(
    limit: number,
    id?: string,
  ): Promise<ClaimedSuggestionMail[]> {
    const { data, error } = await this.supabase.rpc('claim_suggestion_mail', {
      p_limit: limit,
      ...(id ? { p_id: id } : {}),
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async markMailed(
    mail: Pick<ClaimedSuggestionMail, 'kind' | 'id'>,
  ): Promise<void> {
    const { error } = await this.supabase
      .from(mail.kind === 'report' ? 'suggestion_reports' : 'suggestions')
      .update({ mail_due_at: null })
      .eq('id', mail.id);
    if (error) throw new SupabaseQueryError(error);
  }
}
