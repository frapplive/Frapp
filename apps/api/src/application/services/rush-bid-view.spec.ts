import type { RushCandidateRow } from '#domain/entities/rush-candidate.entity';
import {
  RETIRED_BID_FIELDS,
  RETIRED_VOTE_FIELDS,
  rushBidPeople,
  rushBidView,
} from './rush-bid-view';

const GIVEN = '2026-12-01T17:00:00.000Z';
const ANSWERED = '2026-12-03T17:00:00.000Z';

const row = (over: Partial<RushCandidateRow>) =>
  ({
    id: 'cand-1',
    bid_state: 'none',
    bid_extended_at: null,
    bid_extended_by: null,
    bid_answered_at: null,
    bid_answered_by: null,
    bid_answered_via: null,
    ...over,
  }) as RushCandidateRow;

const names = new Map([
  ['user-a', 'Alice Member'],
  ['user-b', 'Ben Member'],
]);

const full = {
  bid_extended_at: GIVEN,
  bid_extended_by: 'user-a',
  bid_answered_at: ANSWERED,
  bid_answered_by: 'user-b',
  bid_answered_via: 'member' as const,
};

describe('rushBidView', () => {
  it('names who gave the bid and who marked the answer', () => {
    expect(rushBidView(row({ bid_state: 'declined', ...full }), names)).toEqual(
      {
        ...RETIRED_BID_FIELDS,
        id: 'cand-1',
        bid_state: 'declined',
        bid_extended_at: GIVEN,
        bid_extended_by_name: 'Alice Member',
        bid_answered_at: ANSWERED,
        bid_answered_by_name: 'Ben Member',
        bid_answered_via: 'member',
      },
    );
    expect(rushBidPeople(row(full))).toEqual(['user-a', 'user-b']);
  });

  it('shows only what the state means, whatever an old row still holds', () => {
    expect(
      rushBidView(row({ bid_state: 'extended', ...full }), names),
    ).toMatchObject({
      bid_extended_at: GIVEN,
      bid_answered_at: null,
      bid_answered_by_name: null,
      bid_answered_via: null,
    });
    expect(
      rushBidView(row({ bid_state: 'none', ...full }), names),
    ).toMatchObject({
      bid_extended_at: null,
      bid_extended_by_name: null,
      bid_answered_at: null,
    });
  });

  it('names nobody for someone whose joining marked them', () => {
    expect(
      rushBidView(
        row({
          bid_state: 'accepted',
          bid_answered_at: ANSWERED,
          bid_answered_via: 'pnm',
        }),
        names,
      ),
    ).toMatchObject({ bid_answered_by_name: null, bid_answered_via: 'pnm' });
  });

  it('answers the retired fields with what a shipped phone draws nothing for', () => {
    expect(RETIRED_BID_FIELDS).toEqual({
      bid_expires_at: null,
      bid_acceptance_recorded_at: null,
      bid_acceptance_recorded_by_name: null,
      bid_confirm_emailed: false,
      bid_rescind_reason: null,
      // Null, not false: false draws "No invite went out".
      bid_invite_sent: null,
    });
    // False, not true: true draws "Voted".
    expect(RETIRED_VOTE_FIELDS).toEqual({ viewer_has_voted: false });
  });
});
