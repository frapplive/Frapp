import { statusOf } from "@repo/api-sdk";
import type { components } from "@repo/api-sdk/types";
import {
  AI_REPORT_COPY,
  BETWEEN_WORDS,
  SHARED_NOTHING_SAID_REFUSAL,
  type ReportReader,
} from "@repo/validation";

/**
 * What a member reporting a message is told, on web and mobile alike (#2687).
 * The officers' queue labels the same reasons more tersely
 * (`CHAT_REPORT_REASON_LABEL` in web chat-admin), deliberately apart.
 */

type ChatReportReason = components["schemas"]["CreateChatReportDto"]["reason"];

/**
 * Member-facing labels for the reasons `POST /v1/chat/reports` accepts, in the
 * order a picker shows them: most specific first, "Something else" last.
 *
 * A `Record` over the SDK's union, so a reason the API adds (or drops) is a
 * compile error here rather than a picker that cannot file it.
 */
const REPORT_REASON_LABELS: Record<ChatReportReason, string> = {
  harassment: "Harassment or bullying",
  hate: "Hate speech",
  violence: "Violence or threats",
  sexual: "Sexual content",
  self_harm: "Self-harm or suicide",
  spam: "Spam",
  other: "Something else",
};

/** The report form's title and prompt, and its submit control. */
export const REPORT_FORM_TITLE = "Report message";
export const REPORT_FORM_PROMPT = "Why are you reporting it?";
/** Web's reason dropdown while it is blank; the phone lists the reasons. */
export const REPORT_REASON_BLANK = "Pick a reason";
/** The box for a few words more, worded as every "Report this" words it. */
export const REPORT_DETAILS_LABEL = AI_REPORT_COPY.note_label;
/** Send's hover word while the reason is blank. */
export const REPORT_REASON_NEEDED = "Reason needed";
export const REPORT_SEND_LABEL = "Send report";

export const REPORT_REASON_OPTIONS = (
  Object.keys(REPORT_REASON_LABELS) as ChatReportReason[]
).map((reason) => ({ reason, label: REPORT_REASON_LABELS[reason] }));

/**
 * Where a report goes, stated as far as it is true in every channel type. The
 * API files it into the chapter's moderation queue, readable by `channels:manage`
 * holders — the chapter's officers — and never tells the reported member. It
 * does not promise a reviewer or a response time, and it does not claim the
 * reporter is hidden from the officers who read the queue.
 */
export const REPORT_SENT_TITLE = "Report sent";
export const REPORT_SENT_BODY =
  "Your chapter's officers can see it. The member isn't told.";
/** The same, by who the API says reads it: Frapp, for a message between chapters. */
export const reportSentBody = (to: ReportReader): string =>
  to === "frapp" ? BETWEEN_WORDS.reportSent : REPORT_SENT_BODY;

/**
 * The API keeps one open report per member per message and hands the first one
 * back to a second attempt, so nothing new was filed (`alreadyReported` from
 * `useReportMessage`). "Report sent" would claim a second report.
 */
export const REPORT_ALREADY_TITLE = "Already reported";
export const REPORT_ALREADY_BODY = "You already reported this message.";

export const REPORT_FAILED_TITLE = "Couldn't send your report";

/**
 * A refusal that trying again cannot change. `POST /v1/chat/reports` authorizes
 * a report as a read of the message's channel (`ChatReportService.fileReport`):
 * 403 when the member can no longer read that channel (removed from a private
 * channel or a DM), 404 when the message is gone or is not in their chapter,
 * and 409 when it has been deleted (its only 409 — `messageDeletedConflict`).
 * Offering Try again would send them round a loop that cannot succeed.
 */
const REPORT_UNAVAILABLE_BODY =
  "This message can't be reported anymore. It may have been deleted, or you may no longer have access to where it was posted.";

/**
 * What a failed report says, by status: a permanent refusal (403 / 404 / 409) gets
 * {@link REPORT_UNAVAILABLE_BODY}; anything else — no response at all, a 5xx —
 * is worth another try and gets `null`: the error says why.
 */
export function reportFailureBody(error: unknown): string | null {
  const status = statusOf(error);
  return status === 403 || status === 404 || status === 409
    ? REPORT_UNAVAILABLE_BODY
    : null;
}

/** A conversation reported whole, or a request, to Frapp: the words that differ. */
export const REPORT_CONVERSATION_ALREADY_BODY =
  "You already reported this conversation.";
export const REPORT_REQUEST_ALREADY_BODY = "You already reported this request.";
const CONVERSATION_UNAVAILABLE_BODY =
  "This conversation can't be reported anymore.";
const REQUEST_UNAVAILABLE_BODY = "This request can't be reported anymore.";

/** {@link reportFailureBody} for one: its only 409 is that they never wrote. */
export function outsideReportFailureBody(
  error: unknown,
  of: "conversation" | "request",
): string | null {
  const status = statusOf(error);
  if (status === 409) return SHARED_NOTHING_SAID_REFUSAL;
  if (status !== 403 && status !== 404) return null;
  return of === "request"
    ? REQUEST_UNAVAILABLE_BODY
    : CONVERSATION_UNAVAILABLE_BODY;
}
