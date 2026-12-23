import { RushBidVoteSweepService } from './rush-bid-vote-sweep.service';
import type { RushBidVoteService } from '../services/rush-bid-vote.service';

describe('RushBidVoteSweepService', () => {
  it('closes what is due in every chapter', async () => {
    const votes = { settleDue: jest.fn().mockResolvedValue(undefined) };
    await new RushBidVoteSweepService(
      votes as unknown as RushBidVoteService,
    ).handleBidVoteSweep();
    expect(votes.settleDue.mock.calls).toEqual([[null]]);
  });
});
