import type {
  CouncilRecruitmentSeason,
  MasterList,
  Pnm,
  PnmDuplicateDismissal,
  PnmMergeResult,
} from '../entities/pnm.entity';

export const PNM_REPOSITORY = 'PNM_REPOSITORY';

export type SeasonInsert = Pick<
  CouncilRecruitmentSeason,
  'council_id' | 'term' | 'opens_at' | 'closes_at'
> &
  Partial<
    Pick<
      CouncilRecruitmentSeason,
      | 'bid_window_opens_at'
      | 'bid_window_closes_at'
      | 'status'
      | 'pnm_retention_days'
    >
  >;

export type SeasonPatch = Partial<
  Pick<
    CouncilRecruitmentSeason,
    | 'opens_at'
    | 'closes_at'
    | 'bid_window_opens_at'
    | 'bid_window_closes_at'
    | 'status'
    | 'pnm_retention_days'
  >
>;

/** One council read of PNM records, for `council_pnm_access_log`. */
export interface PnmAccessLogEntry {
  pnmId: string;
  fields: string[];
}

/**
 * PNM records (#5974, `school-layer.md` § 2.5). Every council read is keyed
 * by the council (its seasons, registrations, dismissals) and its school
 * (PNMs); every chapter read by the chapter (interests, candidates). A PNM
 * id alone finds nothing (§ 4.2 rule 4).
 */
export interface IPnmRepository {
  findSeason(
    councilId: string,
    term: string,
  ): Promise<CouncilRecruitmentSeason | null>;
  /** The season that opens last, over or not; null before the first. */
  findLatestSeason(councilId: string): Promise<CouncilRecruitmentSeason | null>;
  /** Null when the council already has a season of that term. */
  createSeason(row: SeasonInsert): Promise<CouncilRecruitmentSeason | null>;
  updateSeason(
    councilId: string,
    term: string,
    patch: SeasonPatch,
  ): Promise<CouncilRecruitmentSeason | null>;

  /**
   * The council's Recruitment page in one trip (`council_master_list`): its
   * season (the one named, else the open one, the next, or the last), its
   * chapters' counts and everyone on the list. Each person's read is logged
   * for `actorUserId` before it answers. Null for a term it doesn't have.
   */
  readMasterList(
    councilId: string,
    term: string | null,
    actorUserId: string,
  ): Promise<MasterList | null>;
  /**
   * The same for the season that matters now, for its counts alone: nobody on
   * it is shown to the reader, so nothing is logged. Null for no council.
   */
  readRecruitmentCounts(
    councilId: string,
    actorUserId: string,
  ): Promise<MasterList | null>;
  /** The PNMs among these ids on the council's list (not withdrawn), any term. */
  findRegistrantIds(councilId: string, pnmIds: string[]): Promise<string[]>;
  /** Every PNM id on the council's list (not withdrawn), any term. */
  findAllRegistrantIds(councilId: string): Promise<string[]>;
  /** Live (unmerged) PNMs among these ids, at this school only. */
  findLivePnmsAtSchool(schoolId: string, pnmIds: string[]): Promise<Pnm[]>;
  /** Writes the council's reads to `council_pnm_access_log`. */
  logCouncilAccess(
    councilId: string,
    actorUserId: string,
    entries: PnmAccessLogEntry[],
  ): Promise<void>;

  findDismissals(councilId: string): Promise<PnmDuplicateDismissal[]>;
  /** `a < b` is the caller's to order. Idempotent. */
  dismissDuplicate(
    councilId: string,
    a: string,
    b: string,
    actorUserId: string,
  ): Promise<void>;
  merge(
    councilId: string,
    survivorId: string,
    loserId: string,
    actorUserId: string,
  ): Promise<PnmMergeResult>;

  /** The live PNM, or null. */
  findLivePnm(pnmId: string): Promise<Pnm | null>;
  /** Whether the chapter holds a live interest from, or a candidate linked to, the PNM. */
  isLinkedToChapter(chapterId: string, pnmId: string): Promise<boolean>;

  /** Opens and closes seasons on their dates; the councils with one open. */
  advanceSeasons(now: Date): Promise<string[]>;

  /** The retention sweep: deletes expired records, returns how many. */
  purgeExpired(now: Date): Promise<number>;
}
