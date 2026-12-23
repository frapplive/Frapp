import { memberLabel } from '@repo/validation';
import type {
  RushCandidateRow,
  RushVoteRetiredFields,
} from '#domain/entities/rush-candidate.entity';
import type {
  RushBidRetiredFields,
  RushBidView,
} from '#domain/entities/rush-pipeline.entity';

/**
 * Always these values. `bid_invite_sent` is null, never false: a phone reads
 * false as "No invite went out".
 *
 * @deprecated Phones on 0.15 to 0.20 require the fields. They go once
 * production's minimum version is above 0.20.0.
 */
export const RETIRED_BID_FIELDS: RushBidRetiredFields = Object.freeze({
  bid_expires_at: null,
  bid_acceptance_recorded_at: null,
  bid_acceptance_recorded_by_name: null,
  bid_confirm_emailed: false,
  bid_rescind_reason: null,
  bid_invite_sent: null,
});

/**
 * What a candidate says of the one-tap vote, which nothing records. False,
 * because true draws "Voted" on a phone that still has the button.
 *
 * @deprecated Phones up to 0.20 require the field. It goes once production's
 * minimum version is above 0.20.0.
 */
export const RETIRED_VOTE_FIELDS: RushVoteRetiredFields = Object.freeze({
  viewer_has_voted: false,
});

/** The member ids a {@link rushBidView} names. */
export function rushBidPeople(row: RushCandidateRow): string[] {
  return [row.bid_extended_by, row.bid_answered_by].filter((id) => id !== null);
}

/**
 * A prospect's bid with its members named. A row can hold a date from before
 * its state was undone, so only what the state means is shown.
 */
export function rushBidView(
  row: RushCandidateRow,
  names: ReadonlyMap<string, string>,
): RushBidView {
  const given = row.bid_state !== 'none';
  const answered = row.bid_state === 'accepted' || row.bid_state === 'declined';
  const nameOf = (id: string | null) =>
    id === null ? null : memberLabel(names.get(id), id);
  return {
    ...RETIRED_BID_FIELDS,
    id: row.id,
    bid_state: row.bid_state,
    bid_extended_at: given ? row.bid_extended_at : null,
    bid_extended_by_name: given ? nameOf(row.bid_extended_by) : null,
    bid_answered_at: answered ? row.bid_answered_at : null,
    bid_answered_by_name: answered ? nameOf(row.bid_answered_by) : null,
    bid_answered_via: answered ? row.bid_answered_via : null,
  };
}
