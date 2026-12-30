"use client";

import { memo, type ReactNode } from "react";
import ReactMarkdown, { type Components, type Options } from "react-markdown";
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
  textOf,
  type HastNode,
} from "@repo/chat-core/markdown";
import { isSafeHref } from "@repo/validation";
import { Emoji } from "@repo/ui/web/emoji";
import {
  MessageCode,
  MessageLink,
  MessageMention,
  MessageTitle,
} from "@repo/ui/web/message-words";
import { ownOrigins, ownPath } from "./own-link";
import { LinkedPill, TaskPill } from "./record-pills";

/**
 * What a message's words say, for `MessageWords` to hold: bold, italic, code,
 * links, a typed title, the people and roles it really pinged, and the records
 * it links. The rules live in `@repo/chat-core/markdown`, which the phone reads
 * too, so a message reads the same everywhere.
 */

const ALLOWED = new Set(MESSAGE_RENDER_ELEMENTS);

/** The words' own elements, and the one an emoji becomes (#6735). */
const RENDERED = [...MESSAGE_RENDER_ELEMENTS, MESSAGE_EMOJI_ELEMENT];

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
 * How a paragraph and code draw in a message's words, shared with an Ask
 * answer (`frapp/ask/ask-markdown.tsx`). A fenced block and inline code both
 * arrive as `code`; only a block holds a line break, and its `pre` adds
 * nothing.
 */
export const WORD_ELEMENTS: Components = {
  p: ({ children }) => <p className="fr:m-0 fr:inline">{children}</p>,
  code: ({ children }) => <MessageCode>{children}</MessageCode>,
  pre: ({ children }) => <>{children}</>,
};

/** What a press on an `@` name does, or `null` for one that opens no one. */
export type OpensMention = (
  handle: string,
) => ((at: HTMLElement) => void) | null;

/**
 * An `@` word that pinged someone. A role someone picked takes its role's
 * color, and never a press, since a role isn't a person.
 */
function Mention({
  onChip,
  node,
  children,
}: {
  onChip?: OpensMention;
  node?: unknown;
  children?: ReactNode;
}) {
  const { properties } = node as HastNode;
  if (properties?.["data-role"] !== undefined) {
    const tint = properties["data-role-color"];
    return (
      <MessageMention tint={typeof tint === "string" ? tint : null}>
        {children}
      </MessageMention>
    );
  }
  return (
    <MessageMention onOpen={onChip?.(textOf(node as HastNode))}>
      {children}
    </MessageMention>
  );
}

/** A record's pill: `remarkRecordMentions` alone makes a `data`. */
function Linked({
  value,
  children,
  ...rest
}: {
  value?: unknown;
  children?: ReactNode;
}) {
  const kind = (rest as Record<string, unknown>)["data-record-mention"];
  if (typeof value === "string" && value) {
    if (kind === "task") return <TaskPill taskId={value} />;
    if (kind === "event" || kind === "document") {
      return <LinkedPill kind={kind} id={value} />;
    }
  }
  return <>{children}</>;
}

function Anchor({ href, children }: { href?: string; children?: ReactNode }) {
  if (!href || !isSafeHref(href)) return <>{children}</>;
  const inPlace = ownPath(href);
  return (
    <MessageLink href={inPlace ?? href} inPlace={!!inPlace}>
      {children}
    </MessageLink>
  );
}

/** A link's words, where nothing opens. */
const LinkWords = ({ children }: { children?: ReactNode }) => <>{children}</>;

export const MessageBody = memo(function MessageBody({
  content,
  chips,
  onChip,
  links = true,
}: {
  content: string;
  /** Which `@` words pinged someone (`useMentionChips`). */
  chips: (token: string) => boolean;
  /**
   * Opens who an `@` chip names, from its words (`@Alex Brandt`). `null` for
   * one that names no one (a role, someone who left).
   */
  onChip?: OpensMention;
  /** Whether what it links opens, a record's pill included. */
  links?: boolean;
}) {
  const flatten = skipsMarkdownParse(content);
  // This dashboard's own address counts as well as production's, so a link
  // copied here draws as its record (#7609).
  const records: NonNullable<Options["remarkPlugins"]> = links
    ? [[remarkRecordMentions, { origins: ownOrigins() }]]
    : [];
  return (
    <ReactMarkdown
      remarkPlugins={[
        [remarkDepthCap, { content, flatten }],
        [remarkMessageTitles, { content }],
        ...records,
        [remarkBareUrls, { content }],
        remarkBreaks,
        [remarkMentionChips, { content, chips }],
      ]}
      rehypePlugins={[
        [rehypeMessageFlow, { source: flatten ? "" : content }],
        rehypeEmojiImages,
      ]}
      allowedElements={RENDERED}
      unwrapDisallowed
      components={{
        ...WORD_ELEMENTS,
        data: Linked,
        h1: ({ children }) => <MessageTitle level={1}>{children}</MessageTitle>,
        h2: ({ children }) => <MessageTitle level={2}>{children}</MessageTitle>,
        h3: ({ children }) => <MessageTitle level={3}>{children}</MessageTitle>,
        a: links ? Anchor : LinkWords,
        mark: ({ node, children }) => (
          <Mention node={node} onChip={onChip}>
            {children}
          </Mention>
        ),
        [MESSAGE_EMOJI_ELEMENT]: EmojiElement,
      }}
    >
      {flatten ? "" : content}
    </ReactMarkdown>
  );
});
