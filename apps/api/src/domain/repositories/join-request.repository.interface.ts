import type {
  JoinRequestStatus,
  OpenJoinRequest,
  SchoolCouncil,
} from '../entities/join-request.entity';

export const JOIN_REQUEST_REPOSITORY = 'JOIN_REQUEST_REPOSITORY';

/** People asking to join a council that's already on Frapp (#8757). */
export interface IJoinRequestRepository {
  /** A school's councils, oldest first, with where the caller stands. */
  schoolCouncils(schoolId: string, userId: string): Promise<SchoolCouncil[]>;
  /** True when the ask is new, so the council's officers are told. */
  ask(councilId: string, userId: string): Promise<boolean>;
  /** Everyone still asking, the longest wait first. */
  findOpen(councilId: string): Promise<OpenJoinRequest[]>;
  /**
   * Answers an open ask, and says whose it was. Null when it wasn't open:
   * another officer answered first.
   */
  decide(
    councilId: string,
    requestId: string,
    answer: { status: Exclude<JoinRequestStatus, 'open'>; decidedBy: string },
  ): Promise<string | null>;
  /** Puts an ask back: whoever asked couldn't be let in. */
  reopen(councilId: string, requestId: string): Promise<void>;
}
