import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';
import { PG_UNIQUE_VIOLATION } from '#domain/constants/postgres-error-codes';
import type {
  IWaitlistRepository,
  JoinWaitlistResult,
  WaitlistDetailsPatch,
} from '#domain/repositories/waitlist.repository.interface';

const DETAIL_COLUMNS = 'id, school, organization, edit_token_hash';

/** `waitlist_signups` (#7520). The API is its only reader and writer. */
@Injectable()
export class SupabaseWaitlistRepository implements IWaitlistRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async join(input: {
    email: string;
    siteVersion: string;
    tokenHash: string;
  }): Promise<JoinWaitlistResult> {
    const inserted = await this.supabase
      .from('waitlist_signups')
      .insert({
        email: input.email,
        site_version: input.siteVersion,
        edit_token_hash: input.tokenHash,
      })
      .select('id')
      .single();
    if (!inserted.error) return { id: inserted.data.id, created: true };
    if (inserted.error.code !== PG_UNIQUE_VIOLATION) {
      throw new SupabaseQueryError(inserted.error);
    }
    // Already on the list. Anyone can type an address, so the first join's
    // token, version and place in line stay; this caller's token can only
    // fill details still empty.
    const updated = await this.supabase
      .from('waitlist_signups')
      .update({
        rejoin_token_hash: input.tokenHash,
        updated_at: new Date().toISOString(),
      })
      .eq('email', input.email)
      .select('id')
      .single();
    if (updated.error) throw new SupabaseQueryError(updated.error);
    return { id: updated.data.id, created: false };
  }

  async markConfirmationSent(id: string): Promise<void> {
    const now = new Date().toISOString();
    const { error } = await this.supabase
      .from('waitlist_signups')
      .update({ confirmation_sent_at: now, updated_at: now })
      .eq('id', id);
    if (error) throw new SupabaseQueryError(error);
  }

  async saveDetails(
    tokenHash: string,
    patch: WaitlistDetailsPatch,
  ): Promise<boolean> {
    const { data: row, error } = await this.supabase
      .from('waitlist_signups')
      .select(DETAIL_COLUMNS)
      .or(`edit_token_hash.eq.${tokenHash},rejoin_token_hash.eq.${tokenHash}`)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    if (!row) return false;
    const first = row.edit_token_hash === tokenHash;
    const changes: { school?: string | null; organization?: string | null } =
      {};
    for (const field of ['school', 'organization'] as const) {
      const value = patch[field];
      if (value === undefined) continue;
      if (first) changes[field] = value;
      else if (row[field] === null && value !== null) changes[field] = value;
    }
    if (Object.keys(changes).length === 0) return true;
    const { error: writeError } = await this.supabase
      .from('waitlist_signups')
      .update({ ...changes, updated_at: new Date().toISOString() })
      .eq('id', row.id);
    if (writeError) throw new SupabaseQueryError(writeError);
    return true;
  }
}
