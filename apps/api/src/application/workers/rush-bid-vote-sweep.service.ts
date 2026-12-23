import { Injectable } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { ReportedCron } from './reported-cron.decorator';
import { RushBidVoteService } from '../services/rush-bid-vote.service';

/**
 * Closes the votes on bids whose time is up and that nobody has opened since
 * (`spec/behavior/rush.md` § Voting on bids), so whoever started one hears
 * within five minutes. Safe on every replica, and beside a read doing the
 * same: `settle_due_rush_bid_votes` skips a vote another call holds and
 * answers each one it closed once.
 */
@Injectable()
export class RushBidVoteSweepService {
  constructor(private readonly votes: RushBidVoteService) {}

  @ReportedCron(CronExpression.EVERY_5_MINUTES)
  async handleBidVoteSweep(): Promise<void> {
    await this.votes.settleDue(null);
  }
}
