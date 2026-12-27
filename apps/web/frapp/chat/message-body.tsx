"use client";

import {
  isValidElement,
  memo,
  useContext,
  type MouseEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import {
  MESSAGE_EMOJI_ELEMENT,
  MESSAGE_RENDER_ELEMENTS,
  emojiOf,
  layOutMessageBody,
  remarkBareUrls,
  remarkDepthCap,
  remarkMentionChips,
  remarkMessageTitles,
  remarkRecordMentions,
  rehypeEmojiImages,
  skipsMarkdownParse,
  type HastNode,
} from "@repo/chat-core/markdown";
import { isSafeHref } from "@repo/validation";
import { OnAccentContext, useOpaqueFill } from "./on-accent";
import { ownOrigins, ownPath } from "./own-link";
import { cn } from "../ui/cn";
import { Emoji } from "@repo/ui/web/emoji";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { RecordPill } from "./record-pill";
import { TaskPill } from "./task-pill";

/**
 * A message's words, as today's chat draws them (#6450): the same parse, the
 * same few elements (bold, italic, code, links, a typed title) and the same
 * chips for the people and roles a message really pinged, drawn in the new
 * look. The rules all live in `@repo/chat-core/markdown`, which today's web
 * and the phone read too, so a message reads the same everywhere.
 *
 * A task a message mentions (#6485) draws as a pill that opens it
 * (`TaskPill`, #6450 step 3e), and so do an event and a document
 * (`RecordPill`, #6843).
 */

const ALLOWED = new Set(MESSAGE_RENDER_ELEMENTS);

/** The words' own elements, and the one an emoji becomes (#6735). */
const RENDERED = [...MESSAGE_RENDER_ELEMENTS, MESSAGE_EMOJI_ELEMENT];

const TITLE_CLASS = "fr:m-0 fr:inline-block fr:w-full fr:align-top";
export const MENTION_CLASS =
  "fr:rounded-bar fr:bg-transparent fr:font-semibold fr:text-accent-text";
/**
 * A mention on the viewer's own bubble: an opaque pair of its own, never the
 * accent's text on the accent (`OnAccentContext`).
 */
const MENTION_ON_ACCENT_CLASS =
  "fr:rounded-bar fr:bg-raised fr:px-0.5 fr:font-semibold fr:text-accent-text";
const CODE_CLASS =
  "fr:rounded-mark fr:px-1 fr:py-0.5 fr:font-mono fr:text-meta";
const CODE_BLOCK_CLASS =
  "fr:inline-block fr:w-full fr:overflow-x-auto fr:rounded-tile fr:px-3 fr:py-2 fr:align-top fr:font-mono fr:text-meta fr:whitespace-pre";

/** Lays the parsed body out the way the shared rules say (`layOutMessageBody`). */
function rehypeMessageFlow({ source }: { source: string }) {
  return (root: HastNode): void => {
    const { children, endsOnOwnLine } = layOutMessageBody(root.children ?? [], {
      allowed: ALLOWED,
      source,
    });
    if (endsOnOwnLine && children.length > 0) {
      children.push({ type: "text", value: "\n" });
    }
    root.children = children;
  };
}

/** Only `rehypeEmojiImages` makes this element: an emoji in the words. */
function EmojiElement({
  node,
  children,
}: {
  node?: unknown;
  children?: ReactNode;
}) {
  const emoji = emojiOf(node as HastNode | undefined);
  return emoji ? <Emoji emoji={emoji} /> : <>{children}</>;
}

/**
 * Code, on its own fill: an opaque one over a chat background
 * (`OverBackgroundContext` says why) and on the viewer's own bubble, where
 * it takes the page's own text too (`OnAccentContext`).
 */
function Code({ children }: { children?: ReactNode }) {
  const opaque = useOpaqueFill();
  const onAccent = useContext(OnAccentContext);
  return (
    <code
      className={cn(
        /\n/.test(String(children)) ? CODE_BLOCK_CLASS : CODE_CLASS,
        opaque ? "fr:bg-raised" : "fr:bg-fill-active",
        // On the accent it takes the page's own text, not the bubble's.
        onAccent && "fr:text-text",
      )}
    >
      {children}
    </code>
  );
}

/**
 * How a paragraph and code draw in a message's words, shared with an Ask
 * answer (`frapp/ask/ask-markdown.tsx`) so the two read alike. A fenced
 * block and inline code both arrive as `code`; only a block holds a line
 * break, and its `pre` adds nothing.
 */
export const WORD_ELEMENTS: Components = {
  p: ({ children }) => <p className="fr:m-0 fr:inline">{children}</p>,
  code: ({ children }) => <Code>{children}</Code>,
  pre: ({ children }) => <>{children}</>,
};

const LINK_CLASS =
  "fr:break-words fr:text-accent-text fr:underline fr:underline-offset-2";
/** A link on the viewer's own bubble keeps the words' colour and its underline. */
const LINK_ON_ACCENT_CLASS =
  "fr:break-words fr:text-inherit fr:underline fr:underline-offset-2";

/** The words a chip draws, for `onChip`: its text, through any emoji. */
function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode; alt?: string }>(node)) {
    return node.props.alt ?? textOf(node.props.children);
  }
  return "";
}

export const MessageBody = memo(function MessageBody({
  content,
  chips,
  onChip,
}: {
  content: string;
  /** Which `@` words pinged someone (`useMentionChips`). */
  chips: (token: string) => boolean;
  /**
   * What a press on an `@` chip does, from its words (`@Alex Brandt`): open
   * who it names (#3726, `mentionedUserId`). `null` for a chip that names
   * no one (a role, someone who left), which stays a plain mark, as does
   * every chip without it.
   */
  onChip?: (
    handle: string,
  ) => ((event: MouseEvent<HTMLButtonElement>) => void) | null;
}) {
  const flatten = skipsMarkdownParse(content);
  const onAccent = useContext(OnAccentContext);
  const linkClass = onAccent ? LINK_ON_ACCENT_CLASS : LINK_CLASS;
  return (
    <ReactMarkdown
      remarkPlugins={[
        [remarkDepthCap, { content, flatten }],
        [remarkMessageTitles, { content }],
        // This dashboard's own address counts as well as production's, so a
        // link copied here draws as its record (#7609).
        [remarkRecordMentions, { origins: ownOrigins() }],
        [remarkBareUrls, { content }],
        remarkBreaks,
        [
          remarkMentionChips,
          { content, chips, properties: { className: MENTION_CLASS } },
        ],
      ]}
      rehypePlugins={[
        [rehypeMessageFlow, { source: flatten ? "" : content }],
        rehypeEmojiImages,
      ]}
      allowedElements={RENDERED}
      unwrapDisallowed
      components={{
        ...WORD_ELEMENTS,
        // Only `remarkRecordMentions` makes a `data`: a mentioned record's
        // pill, its kind in `data-record-mention`.
        data: ({ value, children, ...rest }) => {
          const kind = (rest as Record<string, unknown>)["data-record-mention"];
          if (typeof value !== "string" || !value) return <>{children}</>;
          if (kind === "task") return <TaskPill taskId={value} />;
          if (kind === "event" || kind === "document") {
            return <RecordPill kind={kind} id={value} />;
          }
          return <>{children}</>;
        },
        h1: ({ children }) => (
          <h1 className={cn(TITLE_CLASS, "fr:text-heading")}>{children}</h1>
        ),
        h2: ({ children }) => (
          <h2 className={cn(TITLE_CLASS, "fr:text-title")}>{children}</h2>
        ),
        h3: ({ children }) => (
          <h3 className={cn(TITLE_CLASS, "fr:font-semibold")}>{children}</h3>
        ),
        a: ({ href, children }) => {
          if (!href || !isSafeHref(href)) return <>{children}</>;
          const inPlace = ownPath(href);
          return inPlace ? (
            <Link href={inPlace} prefetch={false} className={linkClass}>
              {children}
            </Link>
          ) : (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className={linkClass}
            >
              {children}
            </a>
          );
        },
        mark: ({ className: given, children, ...rest }) => {
          const attributes = rest as Record<string, unknown>;
          const isChip = given === MENTION_CLASS;
          const className =
            onAccent && isChip ? MENTION_ON_ACCENT_CLASS : given;
          // A saved role pick's chip (#7614): its role's colour when it
          // paints one, and never a press, since a role isn't a person.
          if (attributes["data-role"] !== undefined) {
            const tint = attributes["data-role-color"];
            return (
              <mark
                className={className}
                data-role="true"
                style={typeof tint === "string" ? { color: tint } : undefined}
              >
                {children}
              </mark>
            );
          }
          const open = onChip && isChip ? onChip(textOf(children)) : null;
          return open ? (
            <button
              type="button"
              onClick={open}
              className={cn(
                "fr:cursor-pointer fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:hover:underline",
                FOCUS_CLASS,
              )}
            >
              <mark className={className}>{children}</mark>
            </button>
          ) : (
            <mark className={className}>{children}</mark>
          );
        },
        [MESSAGE_EMOJI_ELEMENT]: EmojiElement,
      }}
    >
      {flatten ? "" : content}
    </ReactMarkdown>
  );
});
