"use client";

import Link from "next/link";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import {
  ASK_RENDER_ELEMENTS,
  askMarkers,
  askPreviewMarkdown,
  remarkAskAnswer,
  remarkAskLists,
  type AskMarker,
} from "@repo/chat-core/ask-markdown";
import { remarkDepthCap, skipsMarkdownParse } from "@repo/chat-core/markdown";
import type { AskCitation, AskEntity } from "@repo/validation";
import {
  CODE_BLOCK_CLASS,
  CODE_CLASS,
  MENTION_CLASS,
  rehypeMessageFlow,
} from "../chat/message-body";
import { chatAddress } from "../shell/open-channel";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";

/**
 * An answer's words as markdown in the new app: bold, italic, code and lists
 * as chat draws a message (`chat/message-body.tsx`), with Ask's numbered
 * markers and the people and channels the server named.
 * `@repo/chat-core/ask-markdown` says how the three are carried through the
 * parse; today's web and the phone read the same passes.
 *
 * The parse depends only on the text, its markers and the listed names, so
 * those are the memo's key; how a marker draws and which channels open
 * reach the elements through context.
 */
interface AskMarkdownContextValue {
  markers: readonly AskMarker[];
  marker: (marker: AskMarker) => ReactNode;
  canOpenChannel: (channelId: string) => boolean;
}

const AskMarkdownContext = createContext<AskMarkdownContextValue | null>(null);

const ALLOWED = new Set(ASK_RENDER_ELEMENTS);

/** A property the parse set, as react-markdown hands it over. */
function propertyOf(props: object, name: string): string | null {
  const value = (props as Record<string, unknown>)[name];
  return typeof value === "string" ? value : null;
}

function Marker(props: object) {
  const context = useContext(AskMarkdownContext);
  const placed = context?.markers[Number(propertyOf(props, "data-ask-marker"))];
  return context && placed ? <>{context.marker(placed)}</> : null;
}

function Entity({ children, ...props }: { children?: ReactNode } & object) {
  const context = useContext(AskMarkdownContext);
  const type = propertyOf(props, "data-ask-entity");
  const id = propertyOf(props, "data-ask-id");
  if (type === "member")
    return <mark className={MENTION_CLASS}>{children}</mark>;
  if (type === "channel" && id && context?.canOpenChannel(id)) {
    return (
      <Link
        href={chatAddress(id)}
        className={cn(MENTION_CLASS, "fr:hover:underline", FOCUS_CLASS)}
      >
        {children}
      </Link>
    );
  }
  return <>{children}</>;
}

const COMPONENTS: Components = {
  p: ({ children }) => <p className="fr:m-0 fr:inline">{children}</p>,
  code: ({ children }) => (
    <code
      className={/\n/.test(String(children)) ? CODE_BLOCK_CLASS : CODE_CLASS}
    >
      {children}
    </code>
  ),
  pre: ({ children }) => <>{children}</>,
  sup: (props) => <Marker {...props} />,
  span: (props) => <Entity {...props} />,
};

function Words({
  text,
  entities,
  markers,
}: {
  text: string;
  entities: readonly AskEntity[];
  markers: readonly AskMarker[];
}) {
  const flatten = skipsMarkdownParse(text);
  return (
    <ReactMarkdown
      remarkPlugins={[
        [remarkDepthCap, { content: text, flatten }],
        [remarkAskAnswer, { entities, markers, source: text }],
        remarkAskLists,
        remarkBreaks,
      ]}
      rehypePlugins={[
        [rehypeMessageFlow, { source: flatten ? "" : text, allowed: ALLOWED }],
      ]}
      allowedElements={ASK_RENDER_ELEMENTS}
      unwrapDisallowed
      components={COMPONENTS}
    >
      {flatten ? "" : text}
    </ReactMarkdown>
  );
}

const NO_CHANNELS = () => false;

/** A finished answer's words, each cited sentence ending in its marker. */
export function AskMarkdown({
  text,
  citations,
  entities,
  marker,
  canOpenChannel = NO_CHANNELS,
}: {
  text: string;
  citations: readonly AskCitation[];
  entities: readonly AskEntity[];
  /** Draws one marker: the number for its source. */
  marker: (marker: AskMarker) => ReactNode;
  canOpenChannel?: (channelId: string) => boolean;
}) {
  // By value: a caller's list is a new array on every render.
  const citationsKey = JSON.stringify(citations);
  const entitiesKey = JSON.stringify(entities);
  const markers = useMemo(
    () =>
      askMarkers({
        text,
        citations: JSON.parse(citationsKey) as AskCitation[],
      }),
    [text, citationsKey],
  );
  const words = useMemo(
    () => (
      <Words
        text={text}
        entities={JSON.parse(entitiesKey) as AskEntity[]}
        markers={markers}
      />
    ),
    [text, entitiesKey, markers],
  );
  const context = useMemo(
    () => ({ markers, marker, canOpenChannel }),
    [markers, marker, canOpenChannel],
  );
  return <AskMarkdownContext value={context}>{words}</AskMarkdownContext>;
}

/** A streaming preview: the same look; an unclosed `**` waits for its close. */
export function AskPreviewMarkdown({ text }: { text: string }) {
  return <Words text={askPreviewMarkdown(text)} entities={[]} markers={[]} />;
}
