import { Inject, Injectable } from '@nestjs/common';
import type { RoleEmail } from '#domain/entities/role-email.entity';
import type {
  ConfirmRoleEmailCodeResult,
  IRoleEmailRepository,
} from '#domain/repositories/role-email.repository.interface';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';

@Injectable()
export class SupabaseRoleEmailRepository implements IRoleEmailRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async findByChapter(chapterId: string): Promise<RoleEmail[]> {
    const { data, error } = await this.supabase
      .from('role_emails')
      .select('*')
      .eq('chapter_id', chapterId)
      .order('role_id', { ascending: true });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async find(chapterId: string, roleId: string): Promise<RoleEmail | null> {
    const { data, error } = await this.supabase
      .from('role_emails')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('role_id', roleId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async confirmCode(input: {
    userId: string;
    roleId: string;
    codeId: string;
    codeHash: string;
    maxAttempts: number;
    mailbox: string;
  }): Promise<ConfirmRoleEmailCodeResult> {
    const { data, error } = await this.supabase.rpc('confirm_role_email_code', {
      p_user_id: input.userId,
      p_role_id: input.roleId,
      p_code_id: input.codeId,
      p_code_hash: input.codeHash,
      p_max_attempts: input.maxAttempts,
      p_mailbox: input.mailbox,
    });
    if (error) throw new SupabaseQueryError(error);
    return data as unknown as ConfirmRoleEmailCodeResult;
  }

  async remove(chapterId: string, roleId: string): Promise<RoleEmail | null> {
    const { data, error } = await this.supabase
      .from('role_emails')
      .delete()
      .eq('chapter_id', chapterId)
      .eq('role_id', roleId)
      .select('*')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }
}
