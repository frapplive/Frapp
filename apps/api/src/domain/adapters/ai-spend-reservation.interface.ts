import type { AiCallDescriptor } from './ai-call-context';

export const AI_SPEND_RESERVATION = 'AI_SPEND_RESERVATION';

/** The most this call can cost, worked out before it is made. */
export interface AiSpendEstimate {
  /** Input tokens, estimated from the request's size. Zero for audio. */
  inputTokens: number;
  /** The call's output ceiling, from the catalog. Zero for audio. */
  maxOutputTokens: number;
  /**
   * Both, at the catalog's prices, in millionths of a US dollar. For a
   * transcription, the longest recording the feature takes at the price per hour.
   */
  maxCostMicroUsd: number;
}

export type AiSpendReservationResult =
  | {
      granted: true;
      /**
       * Handed back to the usage recorder with the call's real cost, which is
       * what settles the reservation. `null` when nothing was held.
       */
      reservationId: string | null;
    }
  | {
      granted: false;
      /**
       * Which cap the estimate would cross: the chapter's month, the acting
       * member's day, or the platform's month for the provider.
       */
      reason: 'chapter_cap' | 'member_cap' | 'platform_cap';
    };

/**
 * Seam 2 of 3 in the AI gateway: hold the call's worst-case cost against the
 * caps before it is made (#714).
 *
 * The gateway reserves after consent and before the provider call. A refusal
 * is returned to the caller as `unavailable: spend_cap`; nothing is sent to a
 * provider. Every granted reservation is followed by exactly one
 * `IAiUsageRecorder.record` carrying its id, whether the call completed, was
 * refused or failed, so an implementation settles or releases there.
 *
 * Bound in `modules/ai/ai-spend-seam.module.ts` to the ledger's
 * `AiSpendLedgerService` (#714), which holds the estimate against the
 * chapter's, the member's and the platform's caps.
 */
export interface IAiSpendReservation {
  reserve(
    call: AiCallDescriptor,
    estimate: AiSpendEstimate,
  ): Promise<AiSpendReservationResult>;

  /**
   * Whether `reserve` would grant this hold now, holding nothing: for telling
   * someone before they start. It is not a grant. Never throws, and answers
   * yes when it can't tell, because `reserve` still decides.
   */
  hasRoom(call: AiCallDescriptor, estimate: AiSpendEstimate): Promise<boolean>;

  /** Whether a hold is still open: neither spent nor given back. */
  isOpen(call: AiCallDescriptor, reservationId: string): Promise<boolean>;

  /** Gives back a hold whose call was never made, at no cost. */
  release(call: AiCallDescriptor, reservationId: string): Promise<void>;
}
