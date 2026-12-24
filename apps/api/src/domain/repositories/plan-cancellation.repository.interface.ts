import type { PlanCancelReason } from '@repo/validation';

export const PLAN_CANCELLATION_REPOSITORY = 'PLAN_CANCELLATION_REPOSITORY';

/** What an officer said when canceling the chapter's plan. */
export interface PlanCancellation {
  id: string;
  chapter_id: string;
  reason: PlanCancelReason | null;
  comment: string | null;
}

export interface IPlanCancellationRepository {
  record(cancellation: Omit<PlanCancellation, 'id'>): Promise<PlanCancellation>;
  /** The ones since `since` that say something is missing and nobody was told. */
  findUnsent(since: Date): Promise<PlanCancellation[]>;
  /** True for the one caller that gets to email it; false once it is taken. */
  claimEmail(id: string): Promise<boolean>;
  /** Gives it back when no email went, so the next sweep tries again. */
  releaseEmail(id: string): Promise<void>;
}
