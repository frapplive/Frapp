import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient, TablesInsert } from '../database.types';
import { PG_FOREIGN_KEY_VIOLATION } from '#domain/constants/postgres-error-codes';
import { SupabaseQueryError } from '../supabase-query-error';
import type {
  ChatReactionPushClaim,
  IChatReactionPushRepository,
} from '#domain/repositories/chat-reaction-push.repository.interface';

/**
 * The reaction-notification claim (#7559). Three statements, each atomic on
 * the message's row, so two API instances or two quick reactions can't both
 * win: insert the row (first reaction ever), else take an expired row back
 * (an update whose `where` Postgres re-checks under the row lock), else read
 * the live row to fold into.
 */
@Injectable()
export class SupabaseChatReactionPushRepository implements IChatReactionPushRepository {
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: FrappSupabaseClient,
  ) {}

  async claim(
    messageId: string,
    windowMs: number,
  ): Promise<ChatReactionPushClaim> {
    const now = new Date();
    // `pushed_at` takes the column's default, the database's clock, which is
    // the clock a reaction's `created_at` is on.
    const row: TablesInsert<'chat_reaction_pushes'> = {
      message_id: messageId,
    };
    const inserted = await this.supabase
      .from('chat_reaction_pushes')
      .upsert(row, { onConflict: 'message_id', ignoreDuplicates: true })
      .select('message_id');
    if (inserted.error) {
      if (inserted.error.code === PG_FOREIGN_KEY_VIOLATION) {
        return { outcome: 'gone' };
      }
      throw new SupabaseQueryError(inserted.error);
    }
    if ((inserted.data ?? []).length > 0) return { outcome: 'push' };

    const cutoff = new Date(now.getTime() - windowMs).toISOString();
    const retaken = await this.supabase
      .from('chat_reaction_pushes')
      .update({ pushed_at: now.toISOString(), notification_id: null })
      .eq('message_id', messageId)
      .lt('pushed_at', cutoff)
      .select('message_id');
    if (retaken.error) throw new SupabaseQueryError(retaken.error);
    if ((retaken.data ?? []).length > 0) return { outcome: 'push' };

    const live = await this.supabase
      .from('chat_reaction_pushes')
      .select('pushed_at, notification_id')
      .eq('message_id', messageId)
      .maybeSingle();
    if (live.error) throw new SupabaseQueryError(live.error);
    // Deleted with its message between the statements.
    if (!live.data) return { outcome: 'gone' };
    return {
      outcome: 'fold',
      since: live.data.pushed_at,
      notificationId: live.data.notification_id,
    };
  }

  async release(messageId: string): Promise<void> {
    const { error } = await this.supabase
      .from('chat_reaction_pushes')
      .delete()
      .eq('message_id', messageId);
    if (error) throw new SupabaseQueryError(error);
  }

  async recordNotification(
    messageId: string,
    notificationId: string,
  ): Promise<void> {
    const { error } = await this.supabase
      .from('chat_reaction_pushes')
      .update({ notification_id: notificationId })
      .eq('message_id', messageId);
    if (error) throw new SupabaseQueryError(error);
  }
}
