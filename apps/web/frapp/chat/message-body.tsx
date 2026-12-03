"use client";

import { memo } from "react";
import ReactMarkdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import { isSafeHref } from "@repo/chat-core/links";
import {
  MESSAGE_RENDER_ELEMENTS,
  layOutMessageBody,
  remarkBareUrls,
  remarkDepthCap,
  remarkMentionChips,
  remarkMessageTitles,
  remarkTaskMentions,
  skipsMarkdownParse,
  type HastNode,
} from "@repo/chat-core/markdown";
import { cn } from "../ui/cn";

/**
 * A message's words, as today's chat draws them (#6450): the same parse, the
 * same few elements (bold, italic, code, links, a typed title) and the same
 * chips for the people and roles a message really pinged, drawn in the new
 * look. The rules all live in `@repo/chat-core/markdown`, which today's web
 * and the phone read too, so a message reads the same everywhere.
 *
 * A task chip (#6485) draws as its words here; opening the task from chat
 * comes with the cards (#6450, the third slice).
 */

const ALLOWED = new Set(MESSAGE_RENDER_ELEMENTS);

const TITLE_CLASS = "fr:m-0 fr:inline-block fr:w-full fr:align-top";
const MENTION_CLASS =
  "fr:rounded-bar fr:bg-transparent fr:font-semibold fr:text-accent-text";
const CODE_CLASS =
  "fr:rounded-mark fr:bg-fill-active fr:px-1 fr:py-0.5 fr:font-mono fr:text-meta";
const CODE_BLOCK_CLASS =
  "fr:inline-block fr:w-full fr:overflow-x-auto fr:rounded-tile fr:bg-fill-active fr:px-3 fr:py-2 fr:align-top fr:font-mono fr:text-meta fr:whitespace-pre";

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

export const MessageBody = memo(function MessageBody({
  content,
  chips,
}: {
  content: string;
  /** Which `@` words pinged someone (`useMentionChips`). */
  chips: (token: string) => boolean;
}) {
  const flatten = skipsMarkdownParse(content);
  return (
    <ReactMarkdown
      remarkPlugins={[
        [remarkDepthCap, { content, flatten }],
        [remarkMessageTitles, { content }],
        remarkTaskMentions,
        [remarkBareUrls, { content }],
        remarkBreaks,
        [
          remarkMentionChips,
          { content, chips, properties: { className: MENTION_CLASS } },
        ],
      ]}
      rehypePlugins={[[rehypeMessageFlow, { source: flatten ? "" : content }]]}
      allowedElements={MESSAGE_RENDER_ELEMENTS}
      unwrapDisallowed
      components={{
        p: ({ children }) => <p className="fr:m-0 fr:inline">{children}</p>,
        h1: ({ children }) => (
          <h1 className={cn(TITLE_CLASS, "fr:text-heading")}>{children}</h1>
        ),
        h2: ({ children }) => (
          <h2 className={cn(TITLE_CLASS, "fr:text-title")}>{children}</h2>
        ),
        h3: ({ children }) => (
          <h3 className={cn(TITLE_CLASS, "fr:font-semibold")}>{children}</h3>
        ),
        a: ({ href, children }) =>
          href && isSafeHref(href) ? (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="fr:break-words fr:text-accent-text fr:underline fr:underline-offset-2"
            >
              {children}
            </a>
          ) : (
            <>{children}</>
          ),
        code: ({ children }) => (
          <code
            className={
              /\n/.test(String(children)) ? CODE_BLOCK_CLASS : CODE_CLASS
            }
          >
            {children}
          </code>
        ),
        mark: ({ className, children }) => (
          <mark className={className}>{children}</mark>
        ),
        data: ({ children }) => <>{children}</>,
        pre: ({ children }) => <>{children}</>,
      }}
    >
      {flatten ? "" : content}
    </ReactMarkdown>
  );
});
