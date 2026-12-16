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
      'ticket_id' | 'push_token_id' | 'category'
    >[],
  ): Promise<void> {
    if (tickets.length === 0) return;
    // `ignoreDuplicates`: a ticket id is Expo's and unique, so a duplicate can
    // only be the same ticket written twice, never two pushes.
    const { error } = await this.supabase.from('push_receipt_tickets').upsert(
      tickets.map(({ ticket_id, push_token_id, category }) => ({
        ticket_id,
        push_token_id,
        category,
      })),
      { onConflict: 'ticket_id', ignoreDuplicates: true },
    );
    if (error) throw new SupabaseQueryError(error);
  }

  async findPageSentBefore(
    from: string,
    to: string,
    after: Pick<PushReceiptTicket, 'sent_at' | 'ticket_id'> | null,
    limit: number,
  ): Promise<PushReceiptTicket[]> {
    let query = this.supabase
      .from('push_receipt_tickets')
      .select('ticket_id, push_token_id, category, sent_at')
      .gte('sent_at', from)
      .lt('sent_at', to);
    if (after) {
      // Keyset on (sent_at, ticket_id): a ticket left unread (no receipt yet)
      // stays in the table, so an offset or a bare `sent_at` cursor would
      // read it again or skip its ties. Values are quoted for PostgREST's
      // `or` grammar; a ticket id is Expo's and never holds a quote.
      query = query.or(
        `sent_at.gt."${after.sent_at}",and(sent_at.eq."${after.sent_at}",ticket_id.gt."${after.ticket_id}")`,
      );
    }
    const { data, error } = await query
      .order('sent_at', { ascending: true })
      .order('ticket_id', { ascending: true })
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

  async deleteSentBefore(cutoff: string): Promise<number> {
    const { error, count } = await this.supabase
      .from('push_receipt_tickets')
      .delete({ count: 'exact' })
      .lt('sent_at', cutoff);
    if (error) throw new SupabaseQueryError(error);
    return count ?? 0;
  }
}
