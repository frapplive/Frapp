import type { PlanCreditReason } from '@repo/validation';

export const PLAN_CREDIT_REPOSITORY = 'PLAN_CREDIT_REPOSITORY';

/** Free months a chapter was given, and why (#8877). */
export interface PlanCredit {
  id: string;
  chapter_id: string;
  months: number;
  reason: PlanCreditReason;
  other_chapter_id: string | null;
  created_at: string;
  /** When Stripe's date was moved for it. */
  applied_at: string | null;
  /** The plan's last day once it was. */
  active_through: string | null;
}

/** A chapter this one brought in. */
export interface ChapterReferral {
  new_chapter_id: string;
  created_at: string;
  earned_at: string | null;
}

/** When a new chapter counts as up and running, from a private setting. */
export interface FreeMonthsRule {
  members: number;
  weeks: number;
  yearly: number;
}

export interface IPlanCreditRepository {
  /** False when the link names no chapter that can bring one in. */
  recordReferral(newChapterId: string, slug: string): Promise<boolean>;
  /** Gives both chapters theirs for each that is up and running now. */
  settleReferrals(rule: FreeMonthsRule, months: number): Promise<number>;
  /** Every credit Stripe hasn't been moved for, oldest first. */
  findUnapplied(): Promise<PlanCredit[]>;
  /** True for the one caller that gets to move Stripe's date for it. */
  claim(id: string): Promise<boolean>;
  /** Gives it back, for the next sweep. */
  release(id: string): Promise<void>;
  markApplied(id: string, activeThrough: string | null): Promise<void>;
  /** Applied, and the chapter's officers not told yet. */
  findUntold(since: Date): Promise<PlanCredit[]>;
  /** True for the one caller that gets to tell them. */
  claimTelling(id: string): Promise<boolean>;
  releaseTelling(id: string): Promise<void>;
  /** The chapter's own, newest first. */
  findByChapter(chapterId: string): Promise<PlanCredit[]>;
  findReferralsFrom(chapterId: string): Promise<ChapterReferral[]>;
}
