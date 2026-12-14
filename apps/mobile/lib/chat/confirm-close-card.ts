import { CLOSE_CARD_FAILED_TITLE } from "@repo/chat-core/card-closing";
import type { ClosableCardKind } from "@repo/chat-core/chat-client";
import { CLOSE_CARD_QUESTION } from "@repo/chat-core/message-menu";
import {
  confirmDestructive,
  type DestructiveConfirmCopy,
} from "./confirm-destructive";

/** The alert a failed close shows; the body is chat-core's classified reason. */
export const CLOSE_SIGNUP_FAILED_TITLE = CLOSE_CARD_FAILED_TITLE.signup;
export const CLOSE_FORM_FAILED_TITLE = CLOSE_CARD_FAILED_TITLE.form;
export const CLOSE_FIND_TIME_FAILED_TITLE = CLOSE_CARD_FAILED_TITLE.find_time;

// The words both apps' new-look menus ask with (`CLOSE_CARD_QUESTION`).
function copyOf(kind: ClosableCardKind): DestructiveConfirmCopy {
  const words = CLOSE_CARD_QUESTION[kind];
  return {
    title: words.title,
    body: words.body,
    confirmLabel: words.confirm,
    failedTitle: words.failed,
  };
}

/**
 * Close sign-ups (#3926), Close form (step 3) and Find a time's Close
 * (#6335) ask first, in a native
 * alert, with the words web's dialogs use: closing stops every claim or
 * answer and can't be undone. Pessimistic, as Close poll is
 * (`confirmClosePoll`): the card draws closed when the server row lands, and
 * a failure gets an alert.
 */
export function confirmCloseCard(
  kind: ClosableCardKind,
  close: () => Promise<void>,
): void {
  confirmDestructive(copyOf(kind), close);
}
