import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';
import type { ICouncilChapterInviteRepository } from '#domain/repositories/council-chapter-invite.repository.interface';
import type { CouncilChapter } from '#domain/entities/council-chapter.entity';
import type {
  CouncilChapterInvite,
  CouncilChapterInviteRow,
} from '#domain/entities/council-chapter-invite.entity';

const INVITE_COLUMNS =
  'id, council_id, directory_id, email, invited_by, created_at, sent_at';
/** What a council's own step waits before the sweep takes the email over. */
const FIRST_TRY_MS = 5 * 60_000;

/** `council_chapter_invites` (#9071). */
@Injectable()
export class SupabaseCouncilChapterInviteRepository implements ICouncilChapterInviteRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async findByCouncil(councilId: string): Promise<CouncilChapterInvite[]> {
    const { data, error } = await this.supabase
      .from('council_chapter_invites')
      .select(INVITE_COLUMNS)
      .eq('council_id', councilId)
      .order('created_at', { ascending: false });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findByEmail(email: string): Promise<CouncilChapterInvite[]> {
    const { data, error } = await this.supabase
      .from('council_chapter_invites')
      .select(INVITE_COLUMNS)
      .eq('email', email)
      .order('created_at', { ascending: false });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async save(invite: {
    council_id: string;
    directory_id: string;
    email: string;
    invited_by: string;
  }): Promise<CouncilChapterInvite> {
    const { data, error } = await this.supabase
      .from('council_chapter_invites')
      .upsert(
        {
          ...invite,
          sent_at: null,
          notice_due_at: new Date(Date.now() + FIRST_TRY_MS).toISOString(),
          notice_sent: 0,
          notice_attempts: 0,
        },
        { onConflict: 'council_id,directory_id' },
      )
      .select(INVITE_COLUMNS)
      .single();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async delete(councilId: string, id: string): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('council_chapter_invites')
      .delete()
      .eq('council_id', councilId)
      .eq('id', id)
      .select('id');
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length > 0;
  }

  async acceptForFounder(
    chapterId: string,
    email: string,
  ): Promise<CouncilChapter[]> {
    const { data, error } = await this.supabase.rpc(
      'accept_council_chapter_invites',
      { p_chapter_id: chapterId, p_email: email },
    );
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async claimDue(
    limit: number,
    inviteId?: string,
  ): Promise<CouncilChapterInviteRow[]> {
    const { data, error } = await this.supabase.rpc(
      'claim_council_chapter_invites',
      { p_limit: limit, ...(inviteId ? { p_invite_id: inviteId } : {}) },
    );
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async settleSent(
    claimed: Pick<CouncilChapterInviteRow, 'id' | 'email' | 'notice_sent'>,
    nextDueAt: Date | null,
  ): Promise<void> {
    if (!claimed.email) return;
    const { error } = await this.supabase
      .from('council_chapter_invites')
      .update({
        notice_due_at: nextDueAt?.toISOString() ?? null,
        notice_sent: claimed.notice_sent + 1,
        notice_attempts: 0,
      })
      .eq('id', claimed.id)
      .eq('email', claimed.email)
      .eq('notice_sent', claimed.notice_sent);
    if (error) throw new SupabaseQueryError(error);
  }
}
