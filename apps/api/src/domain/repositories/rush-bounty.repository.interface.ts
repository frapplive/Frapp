import type {
  RushBounty,
  RushBountyClaim,
  RushBountySeason,
} from '../entities/rush-bounty.entity';

export const RUSH_BOUNTY_REPOSITORY = 'RUSH_BOUNTY_REPOSITORY';

/** Why `take` started no claim. Each is a `rush_bounty.<reason>` raise. */
export type RushBountyTakeRefusal =
  | 'not_found'
  | 'ended'
  | 'take_first'
  | 'no_seats_to_take'
  | 'limit_reached'
  | 'full'
  /** The member's claim on it changed first: another tab or device. */
  | 'taken';

export type RushBountyTakeOutcome =
  | { ok: true; claim: RushBountyClaim }
  | { ok: false; reason: RushBountyTakeRefusal };

export type NewRushBounty = Pick<
  RushBounty,
  | 'season_id'
  | 'title'
  | 'details'
  | 'points'
  | 'per_member'
  | 'seats'
  | 'needs_prospect'
  | 'ends_on'
  | 'posted_by'
>;

export type RushBountyChanges = Partial<
  Pick<
    RushBounty,
    | 'title'
    | 'details'
    | 'points'
    | 'per_member'
    | 'seats'
    | 'needs_prospect'
    | 'ends_on'
  >
>;

/** A member's rush points earned in one season. */
export interface RushPointsEarned {
  member_id: string;
  earned: number;
}

/** A prospect a claim can name, with the member it is linked to, if any. */
export interface RushBountyProspect {
  id: string;
  display_name: string;
  user_id: string | null;
}

/**
 * The bounty board's tables (#9507). Every method is scoped to one chapter,
 * which comes first.
 */
export interface IRushBountyRepository {
  findOpenSeason(chapterId: string): Promise<RushBountySeason | null>;
  /** Opens the chapter's season, or returns the one another request opened. */
  openSeason(chapterId: string, actorId: string): Promise<RushBountySeason>;

  listBounties(chapterId: string, seasonId: string): Promise<RushBounty[]>;
  findBounty(chapterId: string, bountyId: string): Promise<RushBounty | null>;
  createBounty(chapterId: string, bounty: NewRushBounty): Promise<RushBounty>;
  /** Null when there is no such bounty, or it was ended. */
  updateBounty(
    chapterId: string,
    bountyId: string,
    changes: RushBountyChanges,
  ): Promise<RushBounty | null>;
  /** Null when there is no such bounty, or it was ended already. */
  endBounty(chapterId: string, bountyId: string): Promise<RushBounty | null>;

  /** Every claim on these bounties, oldest first. */
  listClaims(
    chapterId: string,
    bountyIds: readonly string[],
  ): Promise<RushBountyClaim[]>;
  findClaim(
    chapterId: string,
    claimId: string,
  ): Promise<RushBountyClaim | null>;

  /** Starts a claim under a lock on the bounty (`take_rush_bounty`). */
  take(
    chapterId: string,
    bountyId: string,
    memberId: string,
    status: 'working' | 'turned_in',
    proofNote: string | null,
    candidateId: string | null,
  ): Promise<RushBountyTakeOutcome>;
  /** Hands in proof on the member's working or sent-back claim; null if it moved. */
  turnIn(
    chapterId: string,
    claimId: string,
    memberId: string,
    proofNote: string,
    candidateId: string | null,
    pointsDue: number,
  ): Promise<RushBountyClaim | null>;
  /** Frees the member's open claim; null if it was decided or gone. */
  giveBack(
    chapterId: string,
    claimId: string,
    memberId: string,
  ): Promise<RushBountyClaim | null>;
  /** Sends a turned-in claim back; null if it moved or the decider is its member. */
  sendBack(
    chapterId: string,
    claimId: string,
    deciderId: string,
    reason: string,
  ): Promise<RushBountyClaim | null>;
  /** Confirms and pays (`confirm_rush_bounty_claim`); null if it moved. */
  confirm(
    chapterId: string,
    claimId: string,
    deciderId: string,
  ): Promise<RushBountyClaim | null>;

  /** Rush points earned per member in the season, members with none left out. */
  earnedInSeason(
    chapterId: string,
    seasonId: string,
  ): Promise<RushPointsEarned[]>;

  findProspects(
    chapterId: string,
    candidateIds: readonly string[],
  ): Promise<RushBountyProspect[]>;
}
