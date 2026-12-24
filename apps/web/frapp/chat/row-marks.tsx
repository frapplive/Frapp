import type { ReactNode } from "react";
import {
  messageFlagCaption,
  type MessageFlagView,
} from "@repo/chat-core/flags";
import { showsEditedMarker } from "@repo/chat-core/message-actions";
import type { ChatMessage } from "@repo/chat-core/types";
import { MESSAGE_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";

/** A quiet word that trails a message's words, on the bubble's own colour. */
function TrailingMark({
  own,
  children,
}: {
  own: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "fr:ml-1.5 fr:text-small",
        own ? "fr:text-accent-on-primary" : "fr:text-text-faint",
      )}
    >
      {children}
    </span>
  );
}

/** Edited, after the words of a message that was. */
export function EditedMark({
  message,
  own = false,
}: {
  message: ChatMessage;
  /** On the viewer's own bubble. */
  own?: boolean;
}) {
  return showsEditedMarker(message) ? (
    <TrailingMark own={own}>{MESSAGE_WORDS.edited}</TrailingMark>
  ) : null;
}

/** Whether a row says Pinned: never a deleted one. */
export function showsPinned(message: ChatMessage): boolean {
  return message.is_pinned && !message.is_deleted;
}

/** Bubbles: Pinned trails the bubble's words, as Edited does. */
export function PinnedMark({
  message,
  own,
}: {
  message: ChatMessage;
  own: boolean;
}) {
  return showsPinned(message) ? (
    <TrailingMark own={own}>{MESSAGE_WORDS.pinned}</TrailingMark>
  ) : null;
}

/**
 * Under a card in Cozy and Compact: a card has no last line of words to
 * ride, so its marks take a line of their own, as the phone's wordless row
 * does.
 */
export function MarksUnderCard({
  message,
  flag,
}: {
  message: ChatMessage;
  flag: MessageFlagView | null;
}) {
  if (!showsPinned(message) && !flag) return null;
  return (
    <div
      data-slot="card-marks"
      className="fr:mt-1 fr:flex fr:flex-wrap fr:gap-x-1.5"
    >
      <RowMarks message={message} flag={flag} under />
    </div>
  );
}

/**
 * The marks after a row's last line: Pinned, and the flag's caption
 * ("Important · flagged by Sam"). On words they ride the last line; under a
 * card they take a line of their own.
 */
export function RowMarks({
  message,
  flag,
  under = false,
}: {
  message: ChatMessage;
  flag: MessageFlagView | null;
  /** On a line of its own under a card, where its box spaces the marks. */
  under?: boolean;
}) {
  return (
    <>
      {showsPinned(message) ? (
        <span
          className={cn(
            "fr:text-small fr:text-text-faint",
            !under && "fr:ml-1.5",
          )}
        >
          {MESSAGE_WORDS.pinned}
        </span>
      ) : null}
      {flag ? <FlagCaption flag={flag} under={under} /> : null}
    </>
  );
}

/** A flag's caption: "Important · flagged by Sam". */
export function FlagCaption({
  flag,
  under = false,
}: {
  flag: MessageFlagView;
  under?: boolean;
}) {
  return (
    <span
      data-slot="message-flag"
      className={cn(
        "fr:text-small",
        !under && "fr:ml-1.5",
        // Important reads in red, as today's row does; a lighter flag is
        // only a caption.
        flag.important ? "fr:font-semibold fr:text-bad" : "fr:text-text-faint",
      )}
    >
      {messageFlagCaption(flag)}
    </span>
  );
}
