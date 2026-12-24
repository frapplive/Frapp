import type {
  ChapterCouncilMatches,
  CouncilJobRole,
  CouncilOfficerRow,
} from '../entities/council-officer.entity';

export const COUNCIL_OFFICER_REPOSITORY = 'COUNCIL_OFFICER_REPOSITORY';

/** Who a council can write to in its chapters (#8921). */
export interface ICouncilOfficerRepository {
  /** Every job in every chapter in the council now; none while it isn't approved. */
  officers(
    councilId: string,
    jobs: readonly string[],
  ): Promise<CouncilOfficerRow[]>;

  /** How each job stands in one chapter. */
  jobRoles(
    chapterId: string,
    jobs: readonly string[],
  ): Promise<CouncilJobRole[]>;
  /** The same, with the roles the chapter can answer with. */
  matches(
    chapterId: string,
    jobs: readonly string[],
  ): Promise<ChapterCouncilMatches>;
  /** Answers a job. No roles and `none` false takes the answer back. */
  match(
    chapterId: string,
    job: string,
    answer: { role_ids: string[]; none: boolean },
    setBy: string,
  ): Promise<void>;

  /** Whether they do one of these jobs, and share their email with the council. */
  self(
    chapterId: string,
    userId: string,
    jobs: readonly string[],
  ): Promise<{ officer: boolean; email_shared: boolean }>;
  setEmailShared(
    chapterId: string,
    userId: string,
    shared: boolean,
  ): Promise<void>;
}
