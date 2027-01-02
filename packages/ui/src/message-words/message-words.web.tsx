"use client";

import type { ComponentProps, ReactNode } from "react";
import { FOCUS_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import type { MessageWordsLook } from "./message-words.look";
import {
  TITLE_PARTS,
  type MessageMarksProps,
  type MessageWordsProps,
  type TitleLevel,
  wordsPicks,
} from "./message-words.model";
import { OnOwnBubble, useWordsOn } from "./words-on";
import { Link } from "../page-move/page-move.web";

export { OnBackground } from "./words-on";

const uiClass = webLook<MessageWordsLook>("message-words");
const WORDS_CLASS = "fr:break-words fr:whitespace-pre-wrap";
const LED_CLASS = `${WORDS_CLASS} fr:flow-root`;
/**
 * The name's line is taller than the words' own, so it gives that back: the
 * words' second line then starts under it and not beside it.
 */
const LEAD_CLASS = "fr:float-left fr:mr-2 fr:-mb-0.5 fr:max-w-full";
const TITLE_CLASS = "fr:m-0 fr:inline-block fr:w-full fr:align-top";
const LINK_CLASS = `fr:break-words fr:underline-offset-2 ${FOCUS_CLASS}`;
const MENTION_CLASS = "fr:rounded-bar";
const MENTION_ON_OWN_CLASS = "fr:rounded-bar fr:px-0.5";
const PRESSED_CLASS = `fr:cursor-pointer fr:text-left ${FOCUS_CLASS}`;
const CODE_CLASS =
  "fr:rounded-mark fr:px-1 fr:py-0.5 fr:font-mono fr:text-meta";
const CODE_BLOCK_CLASS =
  "fr:inline-block fr:w-full fr:overflow-x-auto fr:rounded-tile fr:px-3 fr:py-2 fr:align-top fr:font-mono fr:text-meta fr:whitespace-pre";

/**
 * A message's words. `lead` is a name before them on their first line, which
 * they flow beside and wrap back under.
 */
export function MessageWords({
  lead,
  children,
  ...props
}: MessageWordsProps & { lead?: ReactNode; children: ReactNode }) {
  return (
    <OnOwnBubble value={props.own ?? false}>
      <div
        className={uiClass(
          "words",
          wordsPicks(props),
          lead ? LED_CLASS : WORDS_CLASS,
        )}
      >
        {lead ? <span className={LEAD_CLASS}>{lead}</span> : null}
        {children}
      </div>
    </OnOwnBubble>
  );
}

/** A title someone typed, on a line of its own. */
export function MessageTitle({
  level,
  children,
}: {
  level: TitleLevel;
  children?: ReactNode;
}) {
  const Heading = `h${level}` as const;
  return (
    <Heading className={uiClass(TITLE_PARTS[level], {}, TITLE_CLASS)}>
      {children}
    </Heading>
  );
}

/** Code, on a fill of its own: a few words of it, or a block. */
export function MessageCode({ children }: { children?: ReactNode }) {
  const block = String(children).includes("\n");
  return (
    <code
      className={uiClass(
        "code",
        useWordsOn(),
        block ? CODE_BLOCK_CLASS : CODE_CLASS,
      )}
    >
      {children}
    </code>
  );
}

/** A link in the words. `inPlace` stays in this window: a page of ours. */
export function MessageLink({
  href,
  inPlace = false,
  children,
}: {
  href: string;
  inPlace?: boolean;
  children?: ReactNode;
}) {
  const className = uiClass("link", useWordsOn(), LINK_CLASS);
  return inPlace ? (
    <Link href={href} prefetch={false} className={className}>
      {children}
    </Link>
  ) : (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
    >
      {children}
    </a>
  );
}

/**
 * Someone the message named, in the chapter's color or their role's. It goes
 * to them where they can be opened: to `href`, telling `onOpen` as it goes,
 * or by `onOpen` alone.
 */
export function MessageMention({
  tint,
  href,
  onOpen,
  onNavigate,
  children,
}: {
  tint?: string | null;
  href?: string;
  onOpen?: ((at: HTMLElement) => void) | null;
  /** For a link that opens somewhere other than where its address does. */
  onNavigate?: ComponentProps<typeof Link>["onNavigate"];
  children?: ReactNode;
}) {
  const { on } = useWordsOn();
  const opens = href !== undefined || !!onOpen;
  const named = (
    <span
      className={uiClass(
        "mention",
        { on, hover: opens ? "line" : undefined },
        on ? MENTION_ON_OWN_CLASS : MENTION_CLASS,
      )}
      style={tint ? { color: tint } : undefined}
    >
      {children}
    </span>
  );
  if (href !== undefined) {
    return (
      <Link
        href={href}
        className={PRESSED_CLASS}
        onClick={onOpen ? (event) => onOpen(event.currentTarget) : undefined}
        onNavigate={onNavigate}
      >
        {named}
      </Link>
    );
  }
  return onOpen ? (
    <button
      type="button"
      onClick={(event) => onOpen(event.currentTarget)}
      className={PRESSED_CLASS}
    >
      {named}
    </button>
  ) : (
    named
  );
}

/** What marks a message, after its last word or on a line of its own. */
export function MessageMarks({
  marks,
  under = false,
  own = false,
}: MessageMarksProps) {
  const { on } = useWordsOn();
  if (marks.length === 0) return null;
  const said = marks.map(({ says, important }) => (
    <span
      key={says}
      className={uiClass(
        "mark",
        { on, ink: important ? "important" : undefined },
        under ? undefined : "fr:ml-1.5",
      )}
    >
      {says}
    </span>
  ));
  return under ? (
    <div className={uiClass("marks", { side: own ? "own" : undefined })}>
      {said}
    </div>
  ) : (
    said
  );
}
