import { Inject, Injectable } from '@nestjs/common';
import type {
  ConfirmContactEmailCodeResult,
  IContactEmailRepository,
  StartContactEmailCodeInput,
  StartContactEmailCodeResult,
} from '#domain/repositories/contact-email.repository.interface';
import type {
  ContactEmailCode,
  ContactEmails,
} from '#domain/entities/user.entity';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';

@Injectable()
export class SupabaseContactEmailRepository implements IContactEmailRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async startCode(
    input: StartContactEmailCodeInput,
  ): Promise<StartContactEmailCodeResult> {
    const { data, error } = await this.supabase.rpc(
      'start_contact_email_code',
      {
        p_user_id: input.userId,
        p_email: input.email,
        p_code_salt: input.codeSalt,
        p_code_hash: input.codeHash,
        p_ip_hash: input.ipHash,
        p_ttl_seconds: input.ttlSeconds,
        p_window_seconds: input.windowSeconds,
        p_max_per_address: input.maxPerAddress,
        p_max_per_ip: input.maxPerIp,
        p_max_per_account: input.maxPerAccount,
        p_cooldown_seconds: input.cooldownSeconds,
        p_role_id: input.roleId,
      },
    );
    if (error) throw new SupabaseQueryError(error);
    return data as unknown as StartContactEmailCodeResult;
  }

  async findLatestCode(
    userId: string,
    roleId: string | null,
  ): Promise<Pick<ContactEmailCode, 'id' | 'code_salt' | 'email'> | null> {
    const codes = this.supabase
      .from('contact_email_codes')
      .select('id, code_salt, email')
      .eq('user_id', userId);
    const { data, error } = await (
      roleId === null ? codes.is('role_id', null) : codes.eq('role_id', roleId)
    )
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async confirmCode(input: {
    userId: string;
    codeId: string;
    codeHash: string;
    maxAttempts: number;
    maxEmails: number;
  }): Promise<ConfirmContactEmailCodeResult> {
    const { data, error } = await this.supabase.rpc(
      'confirm_contact_email_code',
      {
        p_user_id: input.userId,
        p_code_id: input.codeId,
        p_code_hash: input.codeHash,
        p_max_attempts: input.maxAttempts,
        p_max_emails: input.maxEmails,
      },
    );
    if (error) throw new SupabaseQueryError(error);
    return data as unknown as ConfirmContactEmailCodeResult;
  }

  async discardCode(userId: string, codeId: string): Promise<void> {
    const { error } = await this.supabase
      .from('contact_email_codes')
      .delete()
      .eq('id', codeId)
      .eq('user_id', userId)
      .is('closed_at', null);
    if (error) throw new SupabaseQueryError(error);
  }

  async remove(userId: string, email: string): Promise<ContactEmails | null> {
    const { data, error } = await this.supabase.rpc('remove_contact_email', {
      p_user_id: userId,
      p_email: email,
    });
    if (error) throw new SupabaseQueryError(error);
    return data?.[0] ?? null;
  }

  async prefer(
    userId: string,
    email: string | null,
  ): Promise<ContactEmails | null> {
    const { data, error } = await this.supabase.rpc('prefer_contact_email', {
      p_user_id: userId,
      p_email: email,
    });
    if (error) throw new SupabaseQueryError(error);
    return data?.[0] ?? null;
  }
}
