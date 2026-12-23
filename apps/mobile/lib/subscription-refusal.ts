/**
 * Subscription refusals, told to a member rather than to an officer.
 *
 * WHY THIS EXISTS (#2297). Chapter creation is open to any authenticated user
 * and, with chapter billing on, a fresh chapter is `subscription_status
 * 'incomplete'` (while `CHAPTER_BILLING_BETA_OFF` is on it starts `active`),
 * so a founder can reach every screen and then fail every write. `ChapterGuard.enforceSubscription`
 * refuses those writes permanently, and until this module existed the three
 * write surfaces rendered the refusal as an ordinary save failure and invited a
 * retry that can never succeed. That is the Guideline 2.1 finding: the app
 * blamed the save instead of explaining the state.
 *
 * WHAT THE COPY MAY NOT SAY. `apps/mobile/store/README.md` § Identity (the Price row)
 * and § Review notes carry the App Store Connect answers: the app has **no in-app purchases**
 * and takes no payment. So none of this copy names a price,
 * a plan, a purchase path or a link — it points at a chapter officer, who is
 * the actor who can actually resolve it. Adding a Subscribe button or a
 * deep link here trades a 2.1 finding for a 3.1.1 one.
 *
 * This also *removes* purchase-path copy that shipped before: `check-in.tsx`
 * relayed the server's own message on its 403 arm, which for an `incomplete`
 * chapter reads "…complete checkout to use this feature."
 *
 * THE GATE IS WRITES-ONLY. `chapter.guard.ts` returns early for
 * `GET/HEAD/OPTIONS`, so reads are never refused and no read surface needs a
 * branch here. A gate state rendered on a *read* error would be dead code for
 * this issue and actively harmful — the 403s that do reach reads are
 * `PermissionsGuard` denials and the `chapter.context.*` family, which recover
 * on their own and must keep their retry.
 */

import { serverMessageOf, statusOf } from "@repo/api-sdk";
import {
  subscriptionRefusalFromServerMessage,
  type SubscriptionRefusal,
} from "@repo/validation";

/**
 * Is this failure the subscription gate refusing a write?
 *
 * Two conditions, and neither alone is sufficient:
 *
 * - **403.** The guard throws `ForbiddenException`. This narrows the field
 *   cheaply, but it is emphatically *not* the discriminator on its own —
 *   these same write routes 403 for `PermissionsGuard` denials (`No roles
 *   assigned`, a custom role missing `members:view`; both controllers carry a
 *   **class-level** `@RequirePermissions`) and for the `chapter.context.*`
 *   family, which a stale `active_chapter_id` produces for up to the 3600s
 *   JWT lifetime. Every one of those recovers by itself, so treating a bare
 *   403 as a permanent gate would delete the retry from faults that fix
 *   themselves.
 * - **An exact server message.** Written while `AllExceptionsFilter` dropped
 *   the guard's `code`, so the message was all that reached us. The code
 *   arrives since #1020; checking it first, with this match as the fallback,
 *   is #2995. The match lives in `@repo/validation` against the four strings
 *   the guard throws, and a parity test keeps those in step with the guard
 *   source.
 *
 * Returns the refusal (carrying the guard's `code` and its `recoverable`
 * flag) so a caller can tell `canceled` from the recoverable states, or
 * `null` for every other failure.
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
  /** `POST /v1/events`, the New event sheet. */
  event:
    "Your chapter's subscription isn't active, so new events can't be saved. An officer can sort this out for the chapter.",
  task: "Your chapter's subscription isn't active, so new tasks can't be saved. An officer can sort this out for the chapter.",
  /**
   * `PATCH /v1/tasks/:id/status`, the s08 board's checkbox (#2710). Says
   * "updates" rather than "new tasks": the member is ticking off a task they
   * already have, and the board stays readable.
   */
  taskStatus:
    "Your chapter's subscription isn't active, so task updates can't be saved. An officer can sort this out for the chapter.",
  /** `PATCH /v1/service-entries/:id/review`, the Activity sheet (#3897). */
  serviceReview:
    "Your chapter's subscription isn't active, so hours can't be reviewed. An officer can sort this out for the chapter.",
  checkIn:
    "Your chapter's subscription isn't active, so check-in isn't available. An officer can sort this out for the chapter.",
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
  /** A meeting's uploaded minutes (#6313). */
  minutesFile:
    "Your chapter's subscription isn't active, so minutes can't be uploaded. An officer can sort this out for the chapter.",
  /** `POST /v1/google-drive/sync`, the Drive folder's Sync now (#5583). */
  drive:
    "Your chapter's subscription isn't active, so Google Drive can't sync. An officer can sort this out for the chapter.",
} as const;
