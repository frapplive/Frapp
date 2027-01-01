/**
 * Subscription refusals, told to a member (#2297). A chat only chapter's
 * writes outside chat are refused for good (`ChapterGuard`), so a surface that
 * saves one says who can help instead of asking for another try. Reads are
 * never refused.
 *
 * The copy names no price, plan, purchase path or link: the app sells nothing
 * (`apps/mobile/store/README.md` § Identity and § Review notes), and a button
 * or a link here would break what the store was told.
 */

import { serverMessageOf, statusOf } from "@repo/api-sdk";
import {
  subscriptionRefusalFromServerMessage,
  type SubscriptionRefusal,
} from "@repo/validation";

/**
 * Whether this failure is that refusal: a 403 with one of the guard's own
 * sentences. The status alone isn't enough, because the same routes answer
 * 403 for a missing permission and for a stale chapter, which pass on their
 * own and keep their retry. Reading the code first is #2995.
 */
export function subscriptionRefusalOf(
  error: unknown,
): SubscriptionRefusal | null {
  if (statusOf(error) !== 403) return null;
  return subscriptionRefusalFromServerMessage(serverMessageOf(error));
}

/**
 * Per-surface member copy.
 *
 * `writing.md` §3 (Error copy pattern) wants each message to name what failed, why, and what
 * to do next. The "what next" is always the same actor — an officer — because
 * it is the only one a member has. Deliberately one sentence per surface
 * rather than one shared string: naming the actual blocked action is the
 * difference between an explanation and a shrug.
 */
export const SUBSCRIPTION_REFUSAL_COPY = {
  task: "Your chapter's subscription isn't active, so new tasks can't be saved. An officer can sort this out for the chapter.",
  /**
   * `PATCH /v1/tasks/:id/status`, the s08 board's checkbox (#2710). Says
   * "updates" rather than "new tasks": the member is ticking off a task they
   * already have, and the board stays readable.
   */
  taskStatus:
    "Your chapter's subscription isn't active, so task updates can't be saved. An officer can sort this out for the chapter.",
  /**
   * `POST /v1/service-entries` (#2410). Arguably the refusal a new founder
   * meets first: check-in needs an event, while logging service hours needs
   * nothing set up.
   */
  serviceHours:
    "Your chapter's subscription isn't active, so service hours can't be logged. An officer can sort this out for the chapter.",
  /** `POST /v1/documents/upload-url` and `POST /v1/documents`, s21 (#3399). */
  document:
    "Your chapter's subscription isn't active, so documents can't be uploaded. An officer can sort this out for the chapter.",
  /** `POST /v1/backwork/upload-url` and `POST /v1/backwork`. */
  backwork:
    "Your chapter's subscription isn't active, so backwork can't be uploaded. An officer can sort this out for the chapter.",
} as const;
