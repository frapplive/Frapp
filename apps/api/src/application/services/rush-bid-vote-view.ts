import type {
  RushBidVoteName,
  RushBidVoteResultView,
} from '#domain/entities/rush-bid-vote.entity';

/**
 * Whether someone reading a name's result may also read who gave each answer:
 * the rule the name opened with, once it is settled. An entered result has no
 * rule and no ballots. The caller has checked that they may read the result
 * at all, which is who `everyone` means.
 */
export function seesWhoVoted(name: RushBidVoteName, runs: boolean): boolean {
  if (name.status !== 'closed') return false;
  if (name.names_seen_by === 'runner') return runs;
  return name.names_seen_by === 'everyone';
}

/**
 * A name's result for one reader. The counts go to whoever may run votes and
 * whoever may read the names, which give them away; before a name is settled
 * they go to nobody.
 */
export function rushBidVoteResultView(
  name: RushBidVoteName,
  runs: boolean,
): RushBidVoteResultView {
  const seesNames = seesWhoVoted(name, runs);
  const { yes_count, no_count, abstain_count } = name;
  const counted =
    name.status === 'closed' &&
    (runs || seesNames) &&
    yes_count !== null &&
    no_count !== null &&
    abstain_count !== null;
  return {
    result: name.result,
    closed_at: name.closed_at,
    ...(counted ? { yes_count, no_count, abstain_count } : {}),
    viewer_sees_names: seesNames,
    names_seen_by: name.names_seen_by,
  };
}
