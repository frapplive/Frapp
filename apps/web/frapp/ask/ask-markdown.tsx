"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import {
  ASK_BLOCK_ELEMENTS,
  ASK_LIST_LEAD,
  ASK_WORD_SOURCE,
  askLinkSource,
  askMarkers,
  askMarkersOf,
  askMessageChannels,
  askPreviewMarkdown,
  rehypeAskBlocks,
  remarkAskAnswer,
  remarkAskBlocks,
  remarkAskChannelMessages,
  remarkAskMarkersAtEnd,
  type AskMarker,
} from "@repo/chat-core/ask-markdown";
import { remarkDepthCap, skipsMarkdownParse } from "@repo/chat-core/markdown";
import type {
  AskCitation,
  AskEntity,
  AskLink,
  AskSource,
} from "@repo/validation";
import { WORD_ELEMENTS } from "../chat/message-body";
import { chatAddress } from "../shell/open-channel";
import { MessageMention } from "@repo/ui/web/message-words";
import { AskLinkPill } from "./ask-link";
import { SourceMention } from "./ask-sources";

/**
 * An answer's words as markdown in the new app: bold, italic and code as chat
 * draws a message (`chat/message-body.tsx`), with Ask's numbered markers, the
 * people and channels the server named, and the links it listed (#8555). Unlike a message, an answer is
 * laid out in blocks (Paul, 2026-12-15): each paragraph and list spaced
 * apart, each list item its own row with its bullet in a gutter, and each
 * line's or item's markers at its end, one per source.
 * `@repo/chat-core/ask-markdown` says how the three are carried through the
 * parse; the phone's Ask reads the same passes.
 *
 * The parse depends only on the text, its markers and the listed names and
 * links, so those are the memo's key; how a marker draws and which channels open
 * reach the elements through context.
 */
interface AskMarkdownContextValue {
  markers: readonly AskMarker[];
  marker: AskMarkerDraw;
  canOpenChannel: (channelId: string) => boolean;
  links: readonly AskLink[];
  sources: readonly AskSource[];
}

const AskMarkdownContext = createContext<AskMarkdownContextValue | null>(null);

/**
 * Draws one marker: the number for its source. `also` are the other
 * citations of that source it stands for (`remarkAskMarkersAtEnd`).
 */
export type AskMarkerDraw = (
  marker: AskMarker,
  also: readonly AskMarker[],
) => ReactNode;

const ALLOWED = new Set(ASK_BLOCK_ELEMENTS);

/** A property the parse set, as react-markdown hands it over. */
function propertyOf(props: object, name: string): string | null {
  const value = (props as Record<string, unknown>)[name];
  return typeof value === "string" ? value : null;
}

function Marker(props: object) {
  const context = useContext(AskMarkdownContext);
  if (!context) return null;
  const [placed, ...also] = askMarkersOf(
    context.markers,
    props as Record<string, unknown>,
  );
  // A marker is an inline box, and a line may break before one; the word
  // joiner keeps it on the line of the word it follows.
  return placed ? (
    <>
      {WORD_JOINER}
      {context.marker(placed, also)}
    </>
  ) : null;
}

const WORD_JOINER = "\u2060";

/** A list item: its bullet or number in a gutter, its words beside it. */
function Item({ children, ...props }: { children?: ReactNode } & object) {
  return (
    <li className="fr:flex">
      <span
        aria-hidden="true"
        className="fr:min-w-5 fr:shrink-0 fr:pr-1.5 fr:text-house-gold"
      >
        {propertyOf(props, ASK_LIST_LEAD) ?? "•"}
      </span>
      <div className="fr:min-w-0 fr:flex-1">{children}</div>
    </li>
  );
}

const LIST_CLASS = "fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-3 fr:p-0";

function Entity({ children, ...props }: { children?: ReactNode } & object) {
  const context = useContext(AskMarkdownContext);
  const link = context?.links[Number(propertyOf(props, "data-ask-link") ?? -1)];
  if (link) return <AskLinkPill link={link} />;
  const type = propertyOf(props, "data-ask-entity");
  const id = propertyOf(props, "data-ask-id");
  if (type === "member") return <MessageMention>{children}</MessageMention>;
  if (type === "channel" && id && context?.canOpenChannel(id)) {
    const said =
      context.sources[Number(propertyOf(props, ASK_WORD_SOURCE) ?? -1)];
    if (said) return <SourceMention source={said}>{children}</SourceMention>;
    return <MessageMention href={chatAddress(id)}>{children}</MessageMention>;
  }
  return <>{children}</>;
}

const COMPONENTS: Components = {
  ...WORD_ELEMENTS,
  p: ({ children }) => <p className="fr:m-0">{children}</p>,
  // `list-none` drops the list from VoiceOver's reading in Safari; the role
  // puts it back.
  ul: ({ children }) => (
    <ul role="list" className={LIST_CLASS}>
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol role="list" className={LIST_CLASS}>
      {children}
    </ol>
  ),
  li: (props) => <Item {...props} />,
  sup: (props) => <Marker {...props} />,
  span: (props) => <Entity {...props} />,
};

function Words({
  text,
  entities,
  links,
  markers,
  channels,
}: {
  text: string;
  entities: readonly AskEntity[];
  links: readonly AskLink[];
  markers: readonly AskMarker[];
  /** The channel each source's message is in (`askMessageChannels`). */
  channels: readonly (string | null)[];
}) {
  const source = askLinkSource(text, links);
  const flatten = skipsMarkdownParse(source);
  return (
    <ReactMarkdown
      remarkPlugins={[
        [remarkDepthCap, { content: source, flatten }],
        [remarkAskAnswer, { entities, links, markers, source }],
        [remarkAskChannelMessages, { markers, channels }],
        remarkAskBlocks,
        [remarkAskMarkersAtEnd, { markers }],
        remarkBreaks,
      ]}
      rehypePlugins={[[rehypeAskBlocks, { allowed: ALLOWED }]]}
      allowedElements={ASK_BLOCK_ELEMENTS}
      unwrapDisallowed
      components={COMPONENTS}
    >
      {flatten ? "" : source}
    </ReactMarkdown>
  );
}

const NO_CHANNELS = () => false;
const NO_LINKS: readonly AskLink[] = [];
const NO_SOURCES: readonly AskSource[] = [];

/** A finished answer's words, each cited line or item ending in its markers. */
export function AskMarkdown({
  text,
  citations,
  entities,
  links = NO_LINKS,
  sources = NO_SOURCES,
  marker,
  canOpenChannel = NO_CHANNELS,
}: {
  text: string;
  citations: readonly AskCitation[];
  entities: readonly AskEntity[];
  /** `answer.links`, under the names they read by (`useAskLinks`). */
  links?: readonly AskLink[];
  /** `answer.sources`: a channel named beside a message cited from it opens there. */
  sources?: readonly AskSource[];
  marker: AskMarkerDraw;
  canOpenChannel?: (channelId: string) => boolean;
}) {
  // By value: a caller's list is a new array on every render.
  const citationsKey = JSON.stringify(citations);
  const entitiesKey = JSON.stringify(entities);
  const linksKey = JSON.stringify(links);
  const channelsKey = JSON.stringify(askMessageChannels(sources));
  const markers = useMemo(
    () =>
      askMarkers({
        text,
        citations: JSON.parse(citationsKey) as AskCitation[],
      }),
    [text, citationsKey],
  );
  const listed = useMemo(() => JSON.parse(linksKey) as AskLink[], [linksKey]);
  const words = useMemo(
    () => (
      <Words
        text={text}
        entities={JSON.parse(entitiesKey) as AskEntity[]}
        links={listed}
        markers={markers}
        channels={JSON.parse(channelsKey) as Array<string | null>}
      />
    ),
    [text, entitiesKey, listed, markers, channelsKey],
  );
  const context = useMemo(
    () => ({ markers, marker, canOpenChannel, links: listed, sources }),
    [markers, marker, canOpenChannel, listed, sources],
  );
  return (
    <AskMarkdownContext value={context}>
      <div className={WORDS_CLASS}>{words}</div>
    </AskMarkdownContext>
  );
}

/** A streaming preview: the same look; an unclosed `**` waits for its close. */
export function AskPreviewMarkdown({ text }: { text: string }) {
  return (
    <div className={WORDS_CLASS}>
      <Words
        text={askPreviewMarkdown(text)}
        entities={[]}
        links={NO_LINKS}
        markers={[]}
        channels={[]}
      />
    </div>
  );
}

/** The answer's blocks, spaced apart: 14 px, as ChatGPT and Perplexity set them. */
const WORDS_CLASS =
  "fr:flex fr:flex-col fr:gap-3.5 fr:text-answer fr:break-words fr:text-text";
