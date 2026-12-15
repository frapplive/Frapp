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
  askMarkers,
  askMarkersOf,
  askPreviewMarkdown,
  rehypeAskBlocks,
  remarkAskAnswer,
  remarkAskBlocks,
  remarkAskMarkersAtEnd,
  type AskMarker,
} from "@repo/chat-core/ask-markdown";
import { remarkDepthCap, skipsMarkdownParse } from "@repo/chat-core/markdown";
import type { AskCitation, AskEntity } from "@repo/validation";
import { WORD_COMPONENTS } from "../chat/message-body";
import { color, font, space, text } from "../theme";
import { useAccent } from "../ui/provider";

/**
 * An answer's words as markdown on the phone's new Ask page (3E5, #7366):
 * bold, italic, code and lists as chat draws a message
 * (`frapp/chat/message-body.tsx`), with Ask's numbered markers and the
 * people and channels the server named. Web's `frapp/ask/ask-markdown.tsx`
 * mirrored; `@repo/chat-core/ask-markdown` says how the three are carried
 * through the parse, and both new apps read the same passes.
 *
 * Unlike a message, an answer is laid out in blocks (Paul, 2026-12-15):
 * each paragraph and list spaced apart, each list item its own row with its
 * bullet in a gutter, and each item's markers at its end, one per source.
 * Each block is one `Text`, so a marker wraps with the words it ends. The
 * parse depends only on the text, its markers and the listed names, so
 * those are the memo's key; how a marker draws and which channels open
 * reach the elements through context.
 */
interface AskMarkdownContextValue {
  markers: readonly AskMarker[];
  marker: AskMarkerDraw;
  canOpenChannel: (channelId: string) => boolean;
  onOpenChannel?: (channelId: string) => void;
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

/** A person or channel the server named: chat's mention look. */
function Entity({ node, children }: { node?: unknown; children?: ReactNode }) {
  const context = useContext(AskMarkdownContext);
  const accent = useAccent();
  const type = propertyOf(node, "data-ask-entity");
  const id = propertyOf(node, "data-ask-id");
  const mention = [styles.mention, { color: accent.text }];
  if (type === "member") return <Text style={mention}>{children}</Text>;
  const open = context?.onOpenChannel;
  if (type === "channel" && id && open && context.canOpenChannel(id)) {
    return (
      <Text accessibilityRole="link" onPress={() => open(id)} style={mention}>
        {children}
      </Text>
    );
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
  markers: readonly AskMarker[],
): ReactNode {
  const flatten = skipsMarkdownParse(words);
  return Markdown({
    children: flatten ? "" : words,
    remarkPlugins: [
      [remarkDepthCap, { content: words, flatten }],
      [remarkAskAnswer, { entities, markers, source: words }],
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

/** A finished answer's words, each cited line or item ending in its markers. */
export function AskMarkdown({
  text: words,
  citations,
  entities,
  marker,
  canOpenChannel = NO_CHANNELS,
  onOpenChannel,
}: {
  text: string;
  citations: readonly AskCitation[];
  entities: readonly AskEntity[];
  marker: AskMarkerDraw;
  canOpenChannel?: (channelId: string) => boolean;
  onOpenChannel?: (channelId: string) => void;
}) {
  // By value: a caller's list is a new array on every render.
  const citationsKey = JSON.stringify(citations);
  const entitiesKey = JSON.stringify(entities);
  const markers = useMemo(
    () =>
      askMarkers({
        text: words,
        citations: JSON.parse(citationsKey) as AskCitation[],
      }),
    [words, citationsKey],
  );
  const parsed = useMemo(
    () => parseWords(words, JSON.parse(entitiesKey) as AskEntity[], markers),
    [words, entitiesKey, markers],
  );
  const context = useMemo(
    () => ({ markers, marker, canOpenChannel, onOpenChannel }),
    [markers, marker, canOpenChannel, onOpenChannel],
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
    return parseWords(shown, [], []);
  }, [words]);
  return <View style={styles.blocks}>{parsed}</View>;
}

const styles = StyleSheet.create({
  // The answer's blocks, spaced apart: 14 px, as ChatGPT and Perplexity set
  // them; 8 px between a list's items. Web's `ask-markdown.tsx` mirrored.
  blocks: { gap: space[3.5] },
  list: { gap: space[2] },
  item: { flexDirection: "row" },
  // At least 20, wider for "10." and up; the words line up after it.
  lead: {
    minWidth: space[5],
    paddingRight: space[1.5],
    color: color.textMuted,
  },
  itemWords: { flex: 1, minWidth: 0 },
  words: { ...text("body"), color: color.text },
  mention: { fontFamily: font.semibold },
});
