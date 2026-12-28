import { CHAPTER_ALREADY_ON_FRAPP_CODE } from "./api-error-codes";
import { COUNCIL_TYPE_TAKEN_CODE } from "./council";
import { inviteJoinFailureReason } from "./invite-funnel";

/**
 * The start funnel (#8874): where people stop between signing in and having
 * a chapter, on web and the phone alike. Someone with an invite link is the
 * invite card funnel's (`invite-funnel.ts`); this follows everyone else.
 *
 * The person is signed in, so each moment goes through
 * `POST /v1/analytics/events` with no chapter: the API keys it by the
 * person and drops it only when every chapter they are in has opted out
 * (`spec/behavior/observability.md` § Start Funnel).
 *
 * Steps are named by what the person is doing, never by a screen, so a
 * rebuilt screen keeps its history.
 */
export const START_FUNNEL_STEPS = [
  /** Signed in, deciding: take an invite, paste a link, start something. */
  "choose-way-in",
  /** Looking for their chapter in the directory. */
  "find-chapter",
  /** Typing in a chapter the directory doesn't list. */
  "describe-chapter",
  /** Its colour and logo. */
  "choose-look",
  /** Asking Frapp to set the chapter up. */
  "open-chapter",
  /** Asked whether it joins the council that invited it (#9071). */
  "join-council",
  /** Proving a school email, which starting a council takes. */
  "verify-school",
  /** Filling in the council. */
  "describe-council",
  /** Asking Frapp to set the council up. */
  "open-council",
] as const;
export type StartFunnelStep = (typeof START_FUNNEL_STEPS)[number];

/**
 * The PostHog event for a step, one per step whatever its outcome, so a
 * funnel over the names alone reads as who got to each step.
 */
export function startFunnelEventName(step: StartFunnelStep): string {
  return `start-${step}`;
}

/** What happened at the step: every event's `outcome`. */
export const START_FUNNEL_OUTCOMES = ["reached", "finished", "failed"] as const;
export type StartFunnelOutcome = (typeof START_FUNNEL_OUTCOMES)[number];

/** The way in someone took, when `choose-way-in` finishes. */
export const START_WAYS = [
  "invite",
  /** Setting up the chapter a council invited (#9071). */
  "council-invite",
  /** A link put in the field. */
  "paste-link",
  /** The phone's Paste button, which is how an invite gets through an install. */
  "paste-button",
  "start-chapter",
  "start-council",
] as const;
export type StartWay = (typeof START_WAYS)[number];

/** How `find-chapter` finished: a row picked, or "Not listed". */
export const START_FIND_WAYS = ["directory", "by-hand"] as const;
export type StartFindWay = (typeof START_FIND_WAYS)[number];

/**
 * Why a step failed, a closed set so no error text reaches analytics:
 * `already_on_frapp` (the chapter, or a council of that type at the school),
 * `wrong_link` (what was pasted isn't an invite, so nothing was asked of the
 * API), `rate_limited` (429), `refused` (any other 4xx, a wrong code
 * included), `offline` (no answer while the device reads offline), `server`
 * (5xx) and `other`.
 */
export const START_FAILURE_REASONS = [
  "already_on_frapp",
  "wrong_link",
  "rate_limited",
  "refused",
  "offline",
  "server",
  "other",
] as const;
export type StartFailureReason = (typeof START_FAILURE_REASONS)[number];

/** Map a failed call to its {@link StartFailureReason}. */
export function startFailureReason({
  status,
  code,
  offline,
}: {
  status: number | undefined;
  code: string | null;
  offline: boolean;
}): StartFailureReason {
  if (
    code === CHAPTER_ALREADY_ON_FRAPP_CODE ||
    code === COUNCIL_TYPE_TAKEN_CODE
  ) {
    return "already_on_frapp";
  }
  // The statuses mean here what they mean for a join. The two it tells
  // apart that a start doesn't (`gone`, `forbidden`) are refusals.
  const reason = inviteJoinFailureReason(status, offline);
  if (
    reason === "rate_limited" ||
    reason === "server" ||
    reason === "offline"
  ) {
    return reason;
  }
  return status !== undefined && status >= 400 ? "refused" : "other";
}

/** What an app says about a step. */
export interface StartFunnelStepInput {
  step: StartFunnelStep;
  outcome: StartFunnelOutcome;
  /** `choose-way-in` finished only. */
  way?: StartWay;
  /**
   * `choose-way-in` only: whether they are already in a chapter, here for
   * another. Left out while that isn't known.
   */
  has_chapter?: boolean;
  /** `find-chapter` finished only. */
  how?: StartFindWay;
  /** Any failed step. */
  reason?: StartFailureReason;
}

/** `value` under `key`, only when it is one of `set`. */
function fromSet(
  key: string,
  set: readonly string[],
  value: string | undefined,
): Record<string, string> {
  return value !== undefined && set.includes(value) ? { [key]: value } : {};
}

/**
 * The properties a step may carry, and only those: a field sent with the
 * wrong step or outcome, or a value outside its closed set, is dropped. The
 * API takes any well-formed event on this route, so this is what keeps
 * typed text out.
 */
export function startFunnelProperties(
  input: StartFunnelStepInput,
): Record<string, string | boolean> {
  const { step, outcome } = input;
  const finished = outcome === "finished";
  return {
    outcome,
    ...(step === "choose-way-in" && finished
      ? fromSet("way", START_WAYS, input.way)
      : {}),
    ...(step === "choose-way-in" && typeof input.has_chapter === "boolean"
      ? { has_chapter: input.has_chapter }
      : {}),
    ...(step === "find-chapter" && finished
      ? fromSet("how", START_FIND_WAYS, input.how)
      : {}),
    ...(outcome === "failed"
      ? fromSet("reason", START_FAILURE_REASONS, input.reason)
      : {}),
  };
}
