import type { PollVote } from '../entities/poll-vote.entity';

export const POLL_VOTE_REPOSITORY = 'POLL_VOTE_REPOSITORY';

/** Per-option vote counts for a batch of poll messages (DB-aggregated). */
export interface PollVoteOptionTotalRow {
  message_id: string;
  option_index: number;
  vote_count: number;
}

export interface IPollVoteRepository {
  /**
   * `GROUP BY message_id, option_index` totals for the given poll message ids.
   * Empty when `messageIds` is empty.
   */
  aggregateOptionTotalsByMessages(
    messageIds: string[],
  ): Promise<PollVoteOptionTotalRow[]>;
  findByMessageAndUser(messageId: string, userId: string): Promise<PollVote[]>;
  create(data: Partial<PollVote>): Promise<PollVote>;
  createMany(data: Partial<PollVote>[]): Promise<PollVote[]>;
  deleteByMessageAndUser(messageId: string, userId: string): Promise<void>;
}
