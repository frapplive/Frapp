import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient, TablesInsert } from '../database.types';
import type {
  IDiscordOAuthStateRepository,
  PendingDiscordAuthorLinkInput,
} from '#domain/repositories/discord-oauth-state.repository.interface';
import type {
  DiscordOAuthPurpose,
  DiscordOAuthState,
} from '#domain/entities/discord-author-link.entity';
import { SupabaseQueryError } from '../supabase-query-error';

@Injectable()
export class SupabaseDiscordOAuthStateRepository implements IDiscordOAuthStateRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async createState(input: {
    chapter_id: string;
    purpose: DiscordOAuthPurpose;
    created_by: string | null;
    return_path: string | null;
    expires_at: string;
  }): Promise<DiscordOAuthState> {
    const row: TablesInsert<'discord_oauth_states'> = {
      chapter_id: input.chapter_id,
      purpose: input.purpose,
      created_by: input.created_by,
      return_path: input.return_path,
      expires_at: input.expires_at,
    };
    const { data, error } = await this.supabase
      .from('discord_oauth_states')
      .insert(row)
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async consumeState(id: string, now: Date): Promise<DiscordOAuthState | null> {
    const nowIso = now.toISOString();
    // Both conditions live in the UPDATE, not in a read before it. A
    // read-then-write here would let two callbacks replaying one state each see
    // it unspent; as written, the second matches zero rows and gets null.
    // `expires_at` is compared server-side against our clock rather than
    // `now()` so a test can drive it.
    const { data, error } = await this.supabase
      .from('discord_oauth_states')
      .update({ consumed_at: nowIso })
      .eq('id', id)
      // A row the old import's connect flow left behind reads as expired.
      .eq('purpose', 'author_link')
      .is('consumed_at', null)
      .gt('expires_at', nowIso)
      .select()
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data ?? null;
  }

  async findStateReturnPath(id: string): Promise<string | null> {
    const { data, error } = await this.supabase
      .from('discord_oauth_states')
      .select('return_path')
      .eq('id', id)
      .eq('purpose', 'author_link')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data?.return_path ?? null;
  }

  async attachPendingAuthorLink(
    stateId: string,
    input: PendingDiscordAuthorLinkInput,
  ): Promise<DiscordOAuthState | null> {
    const { data, error } = await this.supabase
      .from('discord_oauth_states')
      .update({
        pending_discord_user_id: input.discord_user_id,
        pending_discord_username: input.discord_username,
        pending_scopes: input.scopes,
        confirm_token: input.confirm_token,
        confirm_expires_at: input.confirm_expires_at,
      })
      .eq('id', stateId)
      .eq('purpose', 'author_link')
      .is('confirm_token', null)
      .select()
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data ?? null;
  }

  async consumeAuthorLinkConfirmToken(
    token: string,
    chapterId: string,
    userId: string,
    now: Date,
  ): Promise<DiscordOAuthState | null> {
    const nowIso = now.toISOString();
    // Every condition in the UPDATE, `created_by` above all: it closes this
    // flow's confused deputy. A member who
    // sends their authorize URL to somebody else gets that person's consent
    // parked on their handshake, but the token lands in the OTHER person's
    // browser, whose session is not `created_by`, so nothing binds.
    const { data, error } = await this.supabase
      .from('discord_oauth_states')
      .update({ confirmed_at: nowIso })
      .eq('confirm_token', token)
      .eq('purpose', 'author_link')
      .eq('chapter_id', chapterId)
      .eq('created_by', userId)
      .is('confirmed_at', null)
      .gt('confirm_expires_at', nowIso)
      .select()
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data ?? null;
  }

  async deleteExpiredStates(before: Date): Promise<number> {
    const { data, error } = await this.supabase
      .from('discord_oauth_states')
      .delete()
      .lt('expires_at', before.toISOString())
      .select('id');
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length;
  }
}
