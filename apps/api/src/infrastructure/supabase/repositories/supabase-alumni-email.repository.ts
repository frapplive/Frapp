import { Inject, Injectable } from '@nestjs/common';
import type {
  ConfirmAlumniEmailCodeResult,
  IAlumniEmailRepository,
  StartAlumniEmailCodeInput,
  StartAlumniEmailCodeResult,
} from '#domain/repositories/alumni-email.repository.interface';
import type { AlumniEmailCode } from '#domain/entities/user.entity';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';

@Injectable()
export class SupabaseAlumniEmailRepository implements IAlumniEmailRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async startCode(
    input: StartAlumniEmailCodeInput,
  ): Promise<StartAlumniEmailCodeResult> {
    const { data, error } = await this.supabase.rpc('start_alumni_email_code', {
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
    });
    if (error) throw new SupabaseQueryError(error);
    return data as unknown as StartAlumniEmailCodeResult;
  }

  async findLatestCode(
    userId: string,
  ): Promise<Pick<AlumniEmailCode, 'id' | 'code_salt'> | null> {
    const { data, error } = await this.supabase
      .from('alumni_email_codes')
      .select('id, code_salt')
      .eq('user_id', userId)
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
  }): Promise<ConfirmAlumniEmailCodeResult> {
    const { data, error } = await this.supabase.rpc(
      'confirm_alumni_email_code',
      {
        p_user_id: input.userId,
        p_code_id: input.codeId,
        p_code_hash: input.codeHash,
        p_max_attempts: input.maxAttempts,
      },
    );
    if (error) throw new SupabaseQueryError(error);
    return data as unknown as ConfirmAlumniEmailCodeResult;
  }

  async discardCode(userId: string, codeId: string): Promise<void> {
    const { error } = await this.supabase
      .from('alumni_email_codes')
      .delete()
      .eq('id', codeId)
      .eq('user_id', userId)
      .is('closed_at', null);
    if (error) throw new SupabaseQueryError(error);
  }
}
