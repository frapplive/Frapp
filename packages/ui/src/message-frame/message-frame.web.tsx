import { size, space } from "@repo/theme/tokens";
import type { ComponentProps, ReactNode } from "react";
import { webLook } from "../look/web";
import type { ReplyQuoteProps } from "../reply-quote/reply-quote.model";
import { ReplyLine } from "../reply-quote/reply-quote.web";
import type { MessageFrameLook } from "./message-frame.look";
import {
  framePicks,
  type MessageFrameProps,
  type MessageLeadProps,
  replyAnchor,
} from "./message-frame.model";

const uiClass = webLook<MessageFrameLook>("message-frame");

/** Its fill reaches past the words on both sides; what hovers with it is a `group`. */
const ROW_CLASS = "fr:group fr:relative fr:-mx-2.5";
/** With the row, by opacity, so a screen reader hears when each was sent. */
const FOLLOWS_CLASS =
  "fr:opacity-hidden fr:whitespace-nowrap fr:group-hover:opacity-shown fr:group-focus-visible-within:opacity-shown fr:pointer-coarse:opacity-shown";
const LEAD_CLASS = "fr:whitespace-nowrap";

/** One row of a conversation: a message, or a line that is no one's. */
export function MessageFrame({
  density,
  startsRun,
  quiet,
  pinged,
  lit,
  held,
  still,
  children,
  ...row
}: MessageFrameProps & Omit<ComponentProps<"div">, "className">) {
  const picks = framePicks(
    { density, startsRun, quiet, pinged, lit, held, still },
    "pointer",
  );
  return (
    <div role="listitem" {...row} className={uiClass("row", picks, ROW_CLASS)}>
      {children}
    </div>
  );
}

/** A run's first row while it loads: at its own measures, and nothing answers. */
export function MessageShape({
  density,
  children,
}: Pick<MessageFrameProps, "density"> & { children: ReactNode }) {
  return (
    <MessageFrame density={density} startsRun still aria-hidden="true">
      {children}
    </MessageFrame>
  );
}

/** What leads it: the sender's face or Compact's time, or the room for one. */
export function MessageLead({
  density,
  quiet,
  follows,
  children,
}: MessageLeadProps & {
  /** Compact's time on a run's other rows: drawn with the row's hover. */
  follows?: boolean;
  children?: ReactNode;
}) {
  const picks = { density, space: quiet ? "quiet" : undefined } as const;
  return (
    <span
      className={uiClass("lead", picks, follows ? FOLLOWS_CLASS : LEAD_CLASS)}
    >
      {children}
    </span>
  );
}

/**
 * A message with the quote it answers over the whole row, so the quote's line
 * can rise from the face into it. `children` are its lead and its words.
 */
export function QuotedMessage({
  density,
  quote,
  onOpen,
  children,
}: Pick<MessageFrameProps, "density"> &
  ReplyQuoteProps & { children: ReactNode }) {
  const { from, to } = replyAnchor(density, {
    face: size.faceLarge,
    gap: space[3.5],
    words: space[14] + space[2],
  });
  const line = density === "bubbles" ? undefined : density;
  return (
    <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col">
      <ReplyLine quote={quote} from={from} to={to} onOpen={onOpen} />
      <div className={uiClass("line", { density: line })}>{children}</div>
    </div>
  );
}
