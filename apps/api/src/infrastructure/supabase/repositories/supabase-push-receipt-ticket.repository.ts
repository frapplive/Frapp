import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import type { IPushReceiptTicketRepository } from '#domain/repositories/notification.repository.interface';
import type { PushReceiptTicket } from '#domain/entities/notification.entity';
import { chunkIds } from '#domain/utils/chunk-ids';
import { SupabaseQueryError } from '../supabase-query-error';

/** `push_receipt_tickets` (#1517); the contract is on {@link IPushReceiptTicketRepository}. */
@Injectable()
export class SupabasePushReceiptTicketRepository implements IPushReceiptTicketRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async insertMany(
    tickets: readonly Pick<
      PushReceiptTicket,
      'ticket_id' | 'token' | 'category'
    >[],
  ): Promise<void> {
    if (tickets.length === 0) return;
    // `ignoreDuplicates`: a ticket id is Expo's and unique, so a duplicate can
    // only be the same ticket written twice, never two pushes.
    const { error } = await this.supabase.from('push_receipt_tickets').upsert(
      tickets.map(({ ticket_id, token, category }) => ({
        ticket_id,
        token,
        category,
      })),
      { onConflict: 'ticket_id', ignoreDuplicates: true },
    );
    if (error) throw new SupabaseQueryError(error);
  }

  async findSentBetween(
    from: string,
    to: string,
    limit: number,
  ): Promise<PushReceiptTicket[]> {
    const { data, error } = await this.supabase
      .from('push_receipt_tickets')
      .select('ticket_id, token, category, sent_at')
      .gte('sent_at', from)
      .lt('sent_at', to)
      .order('sent_at', { ascending: true })
      .limit(limit);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async deleteByTicketIds(ticketIds: readonly string[]): Promise<void> {
    for (const chunk of chunkIds([...ticketIds])) {
      const { error } = await this.supabase
        .from('push_receipt_tickets')
        .delete()
        .in('ticket_id', chunk);
      if (error) throw new SupabaseQueryError(error);
    }
  }

  async deleteSentBefore(cutoff: string): Promise<void> {
    const { error } = await this.supabase
      .from('push_receipt_tickets')
      .delete()
      .lt('sent_at', cutoff);
    if (error) throw new SupabaseQueryError(error);
  }
}
