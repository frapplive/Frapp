import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';
import { PG_UNIQUE_VIOLATION } from '#domain/constants/postgres-error-codes';
import type {
  IWaitlistRepository,
  JoinWaitlistResult,
} from '#domain/repositories/waitlist.repository.interface';

/** `waitlist_signups` (#6138). The API is its only reader and writer. */
@Injectable()
export class SupabaseWaitlistRepository implements IWaitlistRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async join(input: {
    email: string;
    siteVersion: string;
    editTokenHash: string;
  }): Promise<JoinWaitlistResult> {
    const inserted = await this.supabase
      .from('waitlist_signups')
      .insert({
        email: input.email,
        site_version: input.siteVersion,
        edit_token_hash: input.editTokenHash,
      })
      .select('id')
      .single();
    if (!inserted.error) return { id: inserted.data.id, created: true };
    if (inserted.error.code !== PG_UNIQUE_VIOLATION) {
      throw new SupabaseQueryError(inserted.error);
    }
    // Already on the list: only the token changes, so this visitor can add
    // the details. The first sign-up's version and place in line stay.
    const updated = await this.supabase
      .from('waitlist_signups')
      .update({
        edit_token_hash: input.editTokenHash,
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

  async saveDetails(input: {
    editTokenHash: string;
    school: string | null;
    organization: string | null;
  }): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('waitlist_signups')
      .update({
        school: input.school,
        organization: input.organization,
        updated_at: new Date().toISOString(),
      })
      .eq('edit_token_hash', input.editTokenHash)
      .select('id');
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length > 0;
  }
}
