import { Inject, Injectable } from '@nestjs/common';
import type { IBillingReminderRepository } from '#domain/repositories/billing-reminder.repository.interface';
import type { BillingReminder } from '#domain/utils/billing-reminders';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';

type ReminderKey = Pick<BillingReminder, 'kind' | 'due_on'>;

@Injectable()
export class SupabaseBillingReminderRepository implements IBillingReminderRepository {
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: FrappSupabaseClient,
  ) {}

  async claim(
    chapterId: string,
    { kind, due_on }: ReminderKey,
  ): Promise<boolean> {
    // `on conflict do nothing` returns no row to whoever came second.
    const { data, error } = await this.supabase
      .from('billing_reminders')
      .upsert(
        { chapter_id: chapterId, kind, due_on },
        { onConflict: 'chapter_id,kind,due_on', ignoreDuplicates: true },
      )
      .select('chapter_id');
    if (error) throw new SupabaseQueryError(error);
    return data.length > 0;
  }

  async release(
    chapterId: string,
    { kind, due_on }: ReminderKey,
  ): Promise<void> {
    const { error } = await this.supabase
      .from('billing_reminders')
      .delete()
      .eq('chapter_id', chapterId)
      .eq('kind', kind)
      .eq('due_on', due_on);
    if (error) throw new SupabaseQueryError(error);
  }
}
