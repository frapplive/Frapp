import {
  createContext,
  useContext,
  useMemo,
  type ComponentType,
  type ReactNode,
} from "react";
import { StyleSheet, Text, View } from "react-native";
import Markdown, { type Components } from "react-markdown";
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
import { WORD_COMPONENTS } from "../chat/message-body";
import { color, space, text } from "@repo/theme/phone";
import { MessageMention } from "@repo/ui/phone/message-words";
import { AskLinkPill } from "./ask-link";
import { SourceMention } from "./ask-sources";

/**
 * An answer's words as markdown on the phone's new Ask page (3E5, #7366):
 * bold, italic, code and lists as chat draws a message
 * (`frapp/chat/message-body.tsx`), with Ask's numbered markers, the
 * people and channels the server named, and the links it listed (#8555). Web's `frapp/ask/ask-markdown.tsx`
 * mirrored; `@repo/chat-core/ask-markdown` says how the three are carried
 * through the parse, and both new apps read the same passes.
 *
 * Unlike a message, an answer is laid out in blocks (Paul, 2026-12-15):
 * each paragraph and list spaced apart, each list item its own row with its
 * bullet in a gutter, and each item's markers at its end, one per source.
 * Each block is one `Text`, so a marker wraps with the words it ends. The
 * parse depends only on the text, its markers and the listed names and
 * links, so those are the memo's key; how a marker draws and which channels open
 * reach the elements through context.
 */
interface AskMarkdownContextValue {
  markers: readonly AskMarker[];
  marker: AskMarkerDraw;
  canOpenChannel: (channelId: string) => boolean;
  onOpenChannel?: (channelId: string) => void;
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

/** A property the parse set, as react-markdown hands the node over. */
function propertyOf(node: unknown, name: string): string | null {
  const properties = (node as { properties?: Record<string, unknown> } | null)
    ?.properties;
  const value = properties?.[name];
  return typeof value === "string" ? value : null;
}

function Marker({ node }: { node?: unknown }) {
  const context = useContext(AskMarkdownContext);
  if (!context) return null;
  const properties =
    (node as { properties?: Record<string, unknown> } | null)?.properties ?? {};
  const [placed, ...also] = askMarkersOf(context.markers, properties);
  return placed ? <>{context.marker(placed, also)}</> : null;
}

/** A list item: its bullet or number in a gutter, its words beside it. */
function Item({ node, children }: { node?: unknown; children?: ReactNode }) {
  return (
    <View style={styles.item}>
      <Text style={[styles.words, styles.lead]}>
        {propertyOf(node, ASK_LIST_LEAD) ?? "\u2022"}
      </Text>
      {/* A tight item's words come bare, not in a paragraph. */}
      <Text style={[styles.words, styles.itemWords]}>{children}</Text>
    </View>
  );
}

/** A person or channel the server named (chat's mention look), or a link. */
function Entity({ node, children }: { node?: unknown; children?: ReactNode }) {
  const context = useContext(AskMarkdownContext);
  const link = context?.links[Number(propertyOf(node, "data-ask-link") ?? -1)];
  if (link) return <AskLinkPill link={link} />;
  const type = propertyOf(node, "data-ask-entity");
  const id = propertyOf(node, "data-ask-id");
  if (type === "member") return <MessageMention>{children}</MessageMention>;
  if (type === "channel" && id && context?.canOpenChannel(id)) {
    const said =
      context.sources[Number(propertyOf(node, ASK_WORD_SOURCE) ?? -1)];
    if (said) return <SourceMention source={said}>{children}</SourceMention>;
    const open = context.onOpenChannel;
    if (open) {
      return (
        <MessageMention onOpen={() => open(id)}>{children}</MessageMention>
      );
    }
  }
  return <>{children}</>;
}

/** Chat's code block, which draws its text as a `Text` inside the block's. */
const WordPre = WORD_COMPONENTS.pre as ComponentType<object>;

const COMPONENTS: Components = {
  ...WORD_COMPONENTS,
  // Each block is its own `Text`: a bare string outside one throws.
  p: ({ children }) => <Text style={styles.words}>{children}</Text>,
  pre: (props) => (
    <Text style={styles.words}>
      <WordPre {...props} />
    </Text>
  ),
  ul: ({ children }) => (
    <View accessibilityRole="list" style={styles.list}>
      {children}
    </View>
  ),
  ol: ({ children }) => (
    <View accessibilityRole="list" style={styles.list}>
      {children}
    </View>
  ),
  li: ({ node, children }) => <Item node={node}>{children}</Item>,
  sup: ({ node }) => <Marker node={node} />,
  span: ({ node, children }) => <Entity node={node}>{children}</Entity>,
};

/**
 * The parsed words, as react-markdown's component called as a function
 * (it runs no hooks), as the chat body does.
 */
function parseWords(
  words: string,
  entities: readonly AskEntity[],
  links: readonly AskLink[],
  markers: readonly AskMarker[],
  /** The channel each source's message is in (`askMessageChannels`). */
  channels: readonly (string | null)[],
): ReactNode {
  const source = askLinkSource(words, links);
  const flatten = skipsMarkdownParse(source);
  return Markdown({
    children: flatten ? "" : source,
    remarkPlugins: [
      [remarkDepthCap, { content: source, flatten }],
      [remarkAskAnswer, { entities, links, markers, source }],
      [remarkAskChannelMessages, { markers, channels }],
      remarkAskBlocks,
      [remarkAskMarkersAtEnd, { markers }],
      remarkBreaks,
    ],
    rehypePlugins: [[rehypeAskBlocks, { allowed: ALLOWED }]],
    allowedElements: ASK_BLOCK_ELEMENTS,
    unwrapDisallowed: true,
    components: COMPONENTS,
  });
}

const NO_CHANNELS = () => false;
const NO_LINKS: readonly AskLink[] = [];
const NO_SOURCES: readonly AskSource[] = [];

/** A finished answer's words, each cited line or item ending in its markers. */
export function AskMarkdown({
  text: words,
  citations,
  entities,
  links = NO_LINKS,
  sources = NO_SOURCES,
  marker,
  canOpenChannel = NO_CHANNELS,
  onOpenChannel,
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
  onOpenChannel?: (channelId: string) => void;
}) {
  // By value: a caller's list is a new array on every render.
  const citationsKey = JSON.stringify(citations);
  const entitiesKey = JSON.stringify(entities);
  const linksKey = JSON.stringify(links);
  const channelsKey = JSON.stringify(askMessageChannels(sources));
  const markers = useMemo(
    () =>
      askMarkers({
        text: words,
        citations: JSON.parse(citationsKey) as AskCitation[],
      }),
    [words, citationsKey],
  );
  const listed = useMemo(() => JSON.parse(linksKey) as AskLink[], [linksKey]);
  const parsed = useMemo(
    () =>
      parseWords(
        words,
        JSON.parse(entitiesKey) as AskEntity[],
        listed,
        markers,
        JSON.parse(channelsKey) as Array<string | null>,
      ),
    [words, entitiesKey, listed, markers, channelsKey],
  );
  const context = useMemo(
    () => ({
      markers,
      marker,
      canOpenChannel,
      onOpenChannel,
      links: listed,
      sources,
    }),
    [markers, marker, canOpenChannel, onOpenChannel, listed, sources],
  );
  return (
    <AskMarkdownContext.Provider value={context}>
      <View style={styles.blocks}>{parsed}</View>
    </AskMarkdownContext.Provider>
  );
}

/** A streaming preview: the same look; an unclosed `**` waits for its close. */
export function AskPreviewMarkdown({ text: words }: { text: string }) {
  const parsed = useMemo(() => {
    const shown = askPreviewMarkdown(words);
    return parseWords(shown, [], NO_LINKS, [], []);
  }, [words]);
  return <View style={styles.blocks}>{parsed}</View>;
}

const styles = StyleSheet.create({
  // Web's `ask-markdown.tsx` mirrored.
  blocks: { gap: space[3.5] },
  list: { gap: space[3] },
  item: { flexDirection: "row" },
  // At least 20, wider for "10." and up; the words line up after it.
  lead: {
    minWidth: space[5],
    paddingRight: space[1.5],
    color: color.houseGold,
  },
  itemWords: { flex: 1, minWidth: 0 },
  words: { ...text("answer"), color: color.text },
});
