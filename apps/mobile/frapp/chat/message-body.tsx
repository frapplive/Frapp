import {
  createContext,
  useContext,
  useMemo,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  StyleSheet,
  Text,
  type AccessibilityActionInfo,
  type StyleProp,
  type TextStyle,
} from "react-native";
import Markdown, { defaultUrlTransform, type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import { isOpenableHref } from "@repo/chat-core/links";
import {
  MESSAGE_RENDER_ELEMENTS,
  isElement,
  layOutMessageBody,
  remarkBareUrls,
  remarkDepthCap,
  remarkMentionChips,
  remarkMessageTitles,
  remarkTaskMentions,
  skipsMarkdownParse,
  textOf,
  type HastNode,
} from "@repo/chat-core/markdown";
import { MESSAGE_WORDS } from "@repo/validation";
import { color, font, italicFont, monoFont, text } from "../theme";
import { useAccent } from "../ui/provider";
import { openBodyLink } from "./open-link";
import { TaskPill } from "./task-pill";

/**
 * A message's words on the phone, in the new look (#6851, step 4a2): the
 * same parse, the same few elements (bold, italic, code, links, a typed
 * title) and the same chips for the people and roles a message really
 * pinged as web's `MessageBody` draws (#6450). The rules all live in
 * `@repo/chat-core/markdown`, which web and today's phone chat read too, so
 * a message reads the same everywhere. Emoji stay the system's until the
 * Noto set arrives with the picker (step 4b).
 *
 * **The whole body is one `Text`.** Bold, italic, code and links are `Text`s
 * nested in it, so "Edited" sits on its last line and a screen reader reads
 * the message as one thing. A paragraph or a code block can't be a block
 * inside a `Text`, so the shared layout (`layOutMessageBody`) lays blocks
 * out as line breaks.
 */

/** A link in a body, in reading order: what it reads as, and where it goes. */
export type BodyLink = { text: string; href: string };

/** A body parsed once, for its drawing and for its row's actions. */
export type ParsedBody = {
  body: ReactElement;
  /** Every link `body` draws, in the order it draws them. */
  links: BodyLink[];
  /** The body draws no words at all (`---`, a lone `#`): the row draws no line. */
  empty: boolean;
  /**
   * The words as they are drawn, without their marks, for the row's
   * screen-reader label: a task reads as "a task", never as its address.
   */
  spoken: string;
  /** What trails the words takes a line of its own (after a code block). */
  trailingOnOwnLine: boolean;
};

/**
 * An `a` element as the link it draws, or `null` when it draws none: its
 * address is not one a phone can open (`isOpenableHref`, after
 * react-markdown's own `urlTransform`), or it has no words to tap. The `a`
 * component and `collectLinks` both decide through this, so a screen reader
 * is offered exactly the links drawn.
 */
function drawnLink(node: HastNode): BodyLink | null {
  const href = defaultUrlTransform(String(node.properties?.href ?? ""));
  // The action's label reads a line break inside a link as a space.
  const words = textOf(node).replace(/\s+/g, " ").trim();
  return words && isOpenableHref(href) ? { text: words, href } : null;
}

function collectLinks(root: HastNode): BodyLink[] {
  const links: BodyLink[] = [];
  const visit = (node: HastNode) => {
    const link = isElement(node, "a") ? drawnLink(node) : null;
    if (link) links.push(link);
    for (const child of node.children ?? []) visit(child);
  };
  visit(root);
  return links;
}

type Flow = Omit<ParsedBody, "body">;

const ALLOWED = new Set(MESSAGE_RENDER_ELEMENTS);

/**
 * Shapes the parsed tree for one `Text` with the layout web shares
 * (`layOutMessageBody`), and reads off what the row needs. It runs last.
 */
function rehypeTextFlow({ flow, source }: { flow: Flow; source: string }) {
  return (root: HastNode): void => {
    const layout = layOutMessageBody(root.children ?? [], {
      allowed: ALLOWED,
      source,
    });
    flow.trailingOnOwnLine = layout.endsOnOwnLine;
    root.children = layout.children;
    flow.links = collectLinks(root);
    flow.spoken = textOf(root).replace(/\s+/g, " ").trim();
    flow.empty = flow.spoken === "";
  };
}

/**
 * Parses a body. Pure in `content` and `chips`, so a row memoizes it on
 * those alone. `Markdown` is react-markdown's component called as a
 * function: it runs no hooks, and calling it here is what lets the links
 * found during the parse reach the row's accessibility actions.
 */
export function parseMessageBody(
  content: string,
  /** Which `@` words pinged someone (`useMentionChips`). */
  chips: (token: string) => boolean,
): ParsedBody {
  // Decided from the source, before remark sees it (`skipsMarkdownParse`).
  const flatten = skipsMarkdownParse(content);
  const flow: Flow = {
    links: [],
    empty: false,
    spoken: "",
    trailingOnOwnLine: false,
  };
  const body = Markdown({
    children: flatten ? "" : content,
    remarkPlugins: [
      // The depth cap goes first: every pass after it recurses once per level.
      [remarkDepthCap, { content, flatten }],
      [remarkMessageTitles, { content }],
      // A task's address is a URL too, so its pill is lifted out before bare
      // URLs are linked. On every body, as web's new chat runs it, so the
      // two draw a pill for the same words.
      remarkTaskMentions,
      [remarkBareUrls, { content }],
      remarkBreaks,
      [remarkMentionChips, { content, chips }],
    ],
    rehypePlugins: [[rehypeTextFlow, { flow, source: flatten ? "" : content }]],
    allowedElements: MESSAGE_RENDER_ELEMENTS,
    unwrapDisallowed: true,
    components: COMPONENTS,
  });
  return { body, ...flow };
}

/**
 * Whether the run being drawn is bold or italic. A nested `Text` takes its
 * parent's family, and a static face carries its own weight and slant, so
 * italic inside bold has to name the bold italic itself.
 */
const EmphasisContext = createContext({ bold: false, italic: false });

function faceFor({ bold, italic }: { bold: boolean; italic: boolean }) {
  if (italic) return bold ? italicFont.bold : italicFont.regular;
  return bold ? font.bold : font.regular;
}

function Emphasis({
  bold = false,
  italic = false,
  style,
  children,
}: {
  bold?: boolean;
  italic?: boolean;
  style?: StyleProp<TextStyle>;
  children?: ReactNode;
}) {
  const around = useContext(EmphasisContext);
  const value = useMemo(
    () => ({
      bold: around.bold || bold,
      italic: around.italic || italic,
    }),
    [around, bold, italic],
  );
  return (
    <EmphasisContext.Provider value={value}>
      <Text style={[style, { fontFamily: faceFor(value) }]}>{children}</Text>
    </EmphasisContext.Provider>
  );
}

/**
 * A typed title (#6415), at web's three sizes: heading, title, then the
 * body's own size, each semibold. It sits on a line of its own because the
 * shared layout puts the breaks around it. Emphasis inside it reads as
 * bold, so italic in a title takes the bold italic.
 */
function Title({
  style,
  children,
}: {
  style?: StyleProp<TextStyle>;
  children?: ReactNode;
}) {
  const around = useContext(EmphasisContext);
  const value = useMemo(
    () => ({ bold: true, italic: around.italic }),
    [around],
  );
  return (
    <EmphasisContext.Provider value={value}>
      <Text
        style={[
          style,
          { fontFamily: around.italic ? italicFont.bold : font.semibold },
        ]}
      >
        {children}
      </Text>
    </EmphasisContext.Provider>
  );
}

/**
 * An `@` word that pinged someone: the chapter's colour, semibold as web's
 * chip, and never lighter than a bold run it sits in.
 */
function Mention({ children }: { children?: ReactNode }) {
  const accent = useAccent();
  const { bold, italic } = useContext(EmphasisContext);
  return (
    <Text
      style={{
        fontFamily: italic ? italicFont.bold : bold ? font.bold : font.semibold,
        color: accent.text,
      }}
    >
      {children}
    </Text>
  );
}

function Link({ link, children }: { link: BodyLink; children?: ReactNode }) {
  const accent = useAccent();
  return (
    <Text
      accessibilityRole="link"
      onPress={() => openBodyLink(link.href)}
      style={[styles.link, { color: accent.text }]}
    >
      {children}
    </Text>
  );
}

const COMPONENTS: Components = {
  p: ({ children }) => <>{children}</>,
  h1: ({ children }) => <Title style={styles.h1}>{children}</Title>,
  h2: ({ children }) => <Title style={styles.h2}>{children}</Title>,
  h3: ({ children }) => <Title>{children}</Title>,
  strong: ({ children }) => <Emphasis bold>{children}</Emphasis>,
  em: ({ children }) => <Emphasis italic>{children}</Emphasis>,
  // Inline code only. A code block's `code` sits inside `pre`, which draws
  // the block from its text and never renders its children.
  code: ({ children }) => <Text style={styles.code}>{children}</Text>,
  // hast ends a block's text with a newline; the layout breaks the line itself.
  pre: ({ node }) => (
    <Text style={styles.code}>
      {textOf((node ?? { type: "root" }) as HastNode).replace(/\n$/, "")}
    </Text>
  ),
  br: () => "\n",
  mark: ({ children }) => <Mention>{children}</Mention>,
  // Only `remarkTaskMentions` makes a `data`: a task's pill.
  data: ({ value, children }) =>
    typeof value === "string" && value ? (
      <TaskPill taskId={value} />
    ) : (
      <>{children}</>
    ),
  a: ({ node, children }) => {
    // The same decision `collectLinks` makes, so the row's accessibility
    // actions name exactly the links drawn here.
    const link = node ? drawnLink(node as HastNode) : null;
    return link ? <Link link={link}>{children}</Link> : <>{children}</>;
  },
};

/** Draws a parsed body as one `Text`, with what trails it on its last line. */
export function MessageBody({
  parsed,
  style,
  trailing,
}: {
  /** `parseMessageBody(message.content, chips)`, memoized by the row. */
  parsed: ParsedBody;
  style?: StyleProp<TextStyle>;
  /** "Edited", after the words, or under a last block that isn't a paragraph. */
  trailing?: ReactNode;
}) {
  return (
    <Text style={[styles.body, style]}>
      {parsed.body}
      {trailing && parsed.trailingOnOwnLine ? "\n" : null}
      {trailing}
    </Text>
  );
}

const OPEN_LINK_ACTION = "openLink:";

/**
 * A body's links as named accessibility actions. The row is one element to
 * a screen reader, so the links inside it can't be reached one by one; each
 * becomes "Open" and its words, in the iOS actions rotor and TalkBack's
 * actions menu.
 */
export function linkActions(links: BodyLink[]): AccessibilityActionInfo[] {
  return links.map((link, index) => ({
    name: `${OPEN_LINK_ACTION}${index}`,
    label: MESSAGE_WORDS.openLink(link.text),
  }));
}

/** Runs one of `linkActions`; `false` when the name is not one of them. */
export function runLinkAction(links: BodyLink[], name: string): boolean {
  if (!name.startsWith(OPEN_LINK_ACTION)) return false;
  const link = links[Number(name.slice(OPEN_LINK_ACTION.length))];
  if (!link) return false;
  openBodyLink(link.href);
  return true;
}

const styles = StyleSheet.create({
  body: { ...text("body"), color: color.text },
  h1: text("heading"),
  h2: text("title"),
  link: { textDecorationLine: "underline" },
  // Web's code: the meta size in the platform's monospace, on the fill that
  // sets it apart.
  code: {
    fontFamily: monoFont,
    fontSize: text("meta").fontSize,
    backgroundColor: color.fillActive,
  },
});
