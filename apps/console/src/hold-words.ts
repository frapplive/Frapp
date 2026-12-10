/**
 * The words of the owner's hold (#7035), with no reads or writes, so the start paths (starts.ts), the copy's reads
 * (work.ts) and the hold record and sweep (holds.ts) can all say a hold the same way.
 */

import { withoutSecretShapes } from "./secret-shapes.js";

/** A hold as a refusal, a status line or an issue's read says it. `by` is null for one set by hand on GitHub. */
export interface Hold {
  by: string | null;
  at: Date | null;
  reason: string | null;
}

/** The most a hold's reason holds: one line. */
export const REASON_MOST = 300;

/** What a hold set on GitHub, or from the Roadmap with no reason, records. */
export const NO_REASON = "(no reason given)";

/** A reason as it is kept: one line, bounded, and never something shaped like a secret. */
export function holdReason(text: string | null | undefined): string | null {
  const line = withoutSecretShapes((text ?? "").replace(/\s+/g, " ").trim(), "[hidden]").slice(0, REASON_MOST);
  return line || null;
}

const stamp = (at: Date) => `${at.toISOString().slice(0, 16).replace("T", " ")} UTC`;

/** "held by Paul at 2026-12-06 05:07 UTC, "spacing only"", or "held on GitHub". */
export function heldWords(hold: Hold | null | undefined): string {
  if (!hold?.by) return "held on GitHub";
  return `held by ${hold.by}${hold.at ? ` at ${stamp(hold.at)}` : ""}${hold.reason && hold.reason !== NO_REASON ? `, "${hold.reason}"` : ""}`;
}

/** The refusal every start path gives on a held issue (starts.ts `notStartable`). */
export const onHoldWords = (number: number, hold: Hold | null | undefined) => `#${number} is on hold: ${heldWords(hold)}.`;

/** What each agent on a held issue is told, once. */
export function pauseWords(number: number, hold: { by: string | null; reason: string | null }): string {
  const who = hold.by ? `${hold.by} held #${number}` : `#${number} was put on hold on GitHub`;
  const why = hold.reason && hold.reason !== NO_REASON ? `: ${hold.reason}` : "";
  return `${who}${why}. Stop, push your work in progress to your branch, do not queue, and check in as blocked.`;
}

/** What `check_in` on a held issue answers first. */
export const holdBlock = (hold: Hold) => ({
  held_by: hold.by ?? "on GitHub",
  held_at: hold.at?.toISOString() ?? null,
  reason: hold.reason,
  do_now: "Stop. Push nothing new and do not queue. Push your work in progress to your branch and check in as blocked; the owner releases the hold.",
});

/** Who a release taken off on GitHub is said to be by. */
export const ON_GITHUB = "on GitHub";

/** What the agents on an issue are told when its hold is released, so a pause message still waiting for a later session is not taken as current. */
export const releasedWords = (number: number, by: string) => `The hold on #${number} was released${by === ON_GITHUB ? " on GitHub" : ` by ${by}`}. An earlier message telling you to stop no longer stands.`;

/** An issue's status line while it is held (issue-now.ts): "On hold: held by Paul". */
export const holdLine = (hold: { by: string | null } | null | undefined) => `On hold: ${hold?.by ? `held by ${hold.by}` : "held on GitHub"}`;

/** Why a row of the start queue on a held issue has not started: said on it until it is refused at its turn, or the hold is released. */
export const queueHoldReason = (hold: { by: string | null }) => `${holdLine(hold)}.`;
