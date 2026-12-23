import type { SchoolPiece } from '@repo/validation';
import type {
  ClaimedCouncilSchoolMail,
  CouncilSchoolShare,
} from '../entities/council-school-share.entity';
import type { MasterList } from '../entities/pnm.entity';

export const COUNCIL_SCHOOL_SHARE_REPOSITORY =
  'COUNCIL_SCHOOL_SHARE_REPOSITORY';

/** What each council shares with its school (`council_school_shares`, #8827). */
export interface ICouncilSchoolShareRepository {
  /** The council's addresses, first added first. */
  findByCouncil(councilId: string): Promise<CouncilSchoolShare[]>;
  /**
   * Every approved council sharing with an address: the reader's own,
   * verified by Auth, so this one read isn't keyed by a council.
   */
  findByEmail(email: string): Promise<CouncilSchoolShare[]>;
  /** Null when the council already shares with that address. */
  create(row: {
    council_id: string;
    email: string;
    pieces: SchoolPiece[];
    created_by: string;
  }): Promise<string | null>;
  /** False when the council has no such share. */
  setPieces(
    councilId: string,
    id: string,
    pieces: SchoolPiece[],
  ): Promise<boolean>;
  /** False when the council has no such share. */
  delete(councilId: string, id: string): Promise<boolean>;
  markOpened(ids: string[], userId: string): Promise<void>;
  /**
   * The council's list for the season that matters now, logging `fields` as
   * read of each person. Phone numbers come only with the `phone` field.
   */
  readList(
    councilId: string,
    actorUserId: string,
    fields: string[],
  ): Promise<SchoolMasterList | null>;
  /** Emails due, or one new share's first try. */
  claimMail(
    limit: number,
    shareId?: string,
  ): Promise<ClaimedCouncilSchoolMail[]>;
  markMailed(id: string): Promise<void>;
}

/** The council's list, each person with their number when it was asked for. */
export type SchoolMasterList = Omit<MasterList, 'people'> & {
  people: (MasterList['people'][number] & { phone?: string | null })[];
};
