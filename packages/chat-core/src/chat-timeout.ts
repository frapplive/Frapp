/**
 * Chat timeouts on the clients (#6006, `spec/behavior/chat/README.md`
 * § Timeouts): how long one has left, which message menus offer Time out,
 * and the words of the officer's form. Web and the phone read these, so the
 * two say and offer the same. The box in the composer's place is
 * `composer-hold.ts`. A timeout carries no reason since #8299 (Paul,
 * 2026-12-19: "get rid of timeout reasons across the app").
 *
 * The rules themselves (the durations, the code, which channels a timeout
 * reaches) live in `@repo/validation`, which the API enforces from.
 */

import { chatTimeoutApplies, isChatTimeoutActive } from "@repo/validation";
import { isBlockableSender } from "./blocks";
import { canReportMessage } from "./message-actions";
import type { ChatMessage } from "./types";

/** A member's own timeout as `GET /v1/chat/timeout` serves it. */
export interface ChatTimeoutState {
  until: string | null;
}

/** The menu entry, the dialog's title and its commit, on both apps. */
export const CHAT_TIMEOUT_COPY = {
  action: "Time out",
  lift: "Lift timeout",
  title: (name: string) => `Time out ${name}`,
  duration: "How long",
  commit: "Time out",
  // What the dialog says about what a timeout does, once, under its title.
  effect: "They can't post in channels.",
  timedOut: "Timed out",
  liftConfirmTitle: (name: string) => `Lift ${name}'s timeout?`,
  liftConfirmBody: "They can post and react in channels again right away.",
  // The profile read says the viewer can't (`viewer_can_timeout`): the
  // server's own rule, said before anything is sent.
  outOfReach: "You can only time out members ranked below you.",
  /** The same, as the greyed button's hover word. */
  outOfReachWord: "Your rank or higher",
  failed: "Couldn't time them out.",
  liftFailed: "Couldn't lift the timeout.",
  /** What a toast says once a timeout or its lift has gone through. */
  done: (name: string) => `${name} is timed out`,
  lifted: (name: string) => `${name}'s timeout is lifted`,
  /** The status mark's word, the composer box's title; the time left goes beside it. */
  word: "Timed out",
} as const;

const MINUTE = 60_000;

const left = (count: number, unit: string) =>
  `${count} ${unit}${count === 1 ? "" : "s"} left`;

/**
 * How long a running timeout has left, to the nearest minute and then up to
 * the largest unit that reads whole: `"42 minutes left"` under an hour,
 * `"3 hours left"` under a day, else `"2 days left"`; `"Less than a minute
 * left"` at the end. `null` once it is over. Counted on the member's own
 * clock, so the box counts down and goes on time without a read. That clock
 * moves every half minute, so one just set reads a little over what was
 * picked: an hour and some seconds is still an hour.
 */
export function timeLeftWords(
  until: string,
  now: Date = new Date(),
): string | null {
  const rest = Date.parse(until) - now.getTime();
  if (!(rest > 0)) return null;
  if (rest < MINUTE) return "Less than a minute left";
  const minutes = Math.round(rest / MINUTE);
  if (minutes < 60) return left(minutes, "minute");
  const hours = Math.ceil(minutes / 60);
  if (hours < 24) return left(hours, "hour");
  return left(Math.ceil(minutes / (24 * 60)), "day");
}

/**
 * The line a profile and the timeout form show while a member is timed out,
 * `"Timed out, 42 minutes left"`, or `null` with none running. The member
 * and whoever can time out read it.
 */
export function runningTimeoutLine(
  until: string | null | undefined,
  now: Date = new Date(),
): string | null {
  if (!until || !isChatTimeoutActive(until, now.getTime())) return null;
  const rest = timeLeftWords(until, now);
  return rest ? `${CHAT_TIMEOUT_COPY.word}, ${rest.toLowerCase()}` : null;
}

/**
 * Whether Time out is offered in this conversation at all: the viewer holds
 * `members:timeout` (or `*`) and it is a channel a timeout reaches, not a DM.
 */
export function timeOutOfferedIn(
  canTimeOutMembers: boolean,
  channel: { type?: string | null } | null | undefined,
): boolean {
  return canTimeOutMembers && !!channel && chatTimeoutApplies(channel);
}

/**
 * Whether a message's menu offers Time out on its sender, where
 * {@link timeOutOfferedIn} says the conversation does: anyone else's
 * confirmed message from a member (not Frapp's own posts, or an imported row
 * nobody linked). The rank rule is the server's: the dialog reads the
 * member's profile and says when they rank too high, before anything is
 * sent.
 */
export function canTimeOutSender(
  message: Pick<ChatMessage, "sender_id" | "_status" | "is_deleted"> &
    Partial<Pick<ChatMessage, "kind" | "payload">>,
  viewerId: string | null,
  offeredHere: boolean,
): boolean {
  return (
    offeredHere &&
    isBlockableSender(message.sender_id) &&
    canReportMessage(message, viewerId)
  );
}
