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
  MESSAGE_EMOJI_ELEMENT,
  MESSAGE_RENDER_ELEMENTS,
  emojiOf,
  isElement,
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
import type { TypeRoleName } from "@repo/theme/tokens";
import { MESSAGE_WORDS, recordMentionToken } from "@repo/validation";
import { color, font, italicFont, monoFont, text } from "../theme";
import { Emoji } from "../ui/emoji";
import { useAccent } from "../ui/provider";
import { OnAccentContext } from "./on-accent";
import { OverBackgroundContext } from "./over-background";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { openBodyLink } from "./open-link";
import { RecordPill } from "./record-pill";
import { TaskPill } from "./task-pill";

/**
 * A message's words on the phone, in the new look (#6851, step 4a2): the
 * same parse, the same few elements (bold, italic, code, links, a typed
 * title) and the same chips for the people and roles a message really
 * pinged as web's `MessageBody` draws (#6450). The rules all live in
 * `@repo/chat-core/markdown`, which web and today's phone chat read too, so
 * a message reads the same everywhere. Each emoji in the words draws as its
 * Noto image, as on web (#6735), and never inside code.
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
   * screen-reader label: a task reads as "a task" (an event as "an event",
   * a document as "a document"), never as its address.
   */
  spoken: string;
  /** What trails the words takes a line of its own (after a code block). */
  trailingOnOwnLine: boolean;
  /**
   * What leads the words (Compact's time and name) takes a line of its own
   * above them: they open with a code block, a list, a quote or a title.
   */
  leadingOnOwnLine: boolean;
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

/**
 * A linked event's, document's or task's pill as the link it opens
 * (`RecordPill`, `TaskPill`): the record's own address, named by its kind's
 * word, never its name, which the body doesn't hold. `null` for any other
 * node.
 */
function pillLink(node: HastNode): BodyLink | null {
  if (!isElement(node, "data")) return null;
  const kind = node.properties?.["data-record-mention"];
  const id = node.properties?.value;
  if (
    (kind !== "event" && kind !== "document" && kind !== "task") ||
    typeof id !== "string"
  ) {
    return null;
  }
  return { text: textOf(node), href: recordMentionToken(kind, id) };
}

function collectLinks(root: HastNode): BodyLink[] {
  const links: BodyLink[] = [];
  const visit = (node: HastNode) => {
    const link = isElement(node, "a") ? drawnLink(node) : pillLink(node);
    if (link) links.push(link);
    for (const child of node.children ?? []) visit(child);
  };
  visit(root);
  return links;
}

type Flow = Omit<ParsedBody, "body">;

const ALLOWED = new Set(MESSAGE_RENDER_ELEMENTS);

/** The words' own elements, and the one an emoji becomes (#6735). */
const RENDERED = [...MESSAGE_RENDER_ELEMENTS, MESSAGE_EMOJI_ELEMENT];

/**
 * Shapes the parsed tree for one `Text` with the layout web shares
 * (`layOutMessageBody`), and reads off what the row needs. Only
 * `rehypeEmojiImages` runs after it, which changes no words.
 */
function rehypeTextFlow({ flow, source }: { flow: Flow; source: string }) {
  return (root: HastNode): void => {
    const layout = layOutMessageBody(root.children ?? [], {
      allowed: ALLOWED,
      source,
    });
    flow.trailingOnOwnLine = layout.endsOnOwnLine;
    flow.leadingOnOwnLine = layout.startsOnOwnLine;
    root.children = layout.children;
    flow.links = collectLinks(root);
    flow.spoken = textOf(root).replace(/\s+/g, " ").trim();
    flow.empty = flow.spoken === "";
  };
}

/**
 * Lays a parsed tree out for one `Text` with the layout web shares
 * (`layOutMessageBody`), for words drawn by {@link WORD_COMPONENTS} that
 * aren't a message (an Ask answer).
 */
export function rehypeOneText({
  source,
  allowed,
}: {
  source: string;
  allowed: ReadonlySet<string>;
}) {
  return (root: HastNode): void => {
    root.children = layOutMessageBody(root.children ?? [], {
      allowed,
      source,
    }).children;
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
    leadingOnOwnLine: false,
  };
  const body = Markdown({
    children: flatten ? "" : content,
    remarkPlugins: [
      // The depth cap goes first: every pass after it recurses once per level.
      [remarkDepthCap, { content, flatten }],
      [remarkMessageTitles, { content }],
      // A task's, an event's or a document's address is a URL too, so its
      // pill is lifted out before bare URLs are linked. On every body, as web's new chat runs it, so the
      // two draw a pill for the same words. This build's own dashboard
      // address counts as well as production's (#7609).
      [remarkRecordMentions, { origins: [webAppOrigin()] }],
      [remarkBareUrls, { content }],
      remarkBreaks,
      [remarkMentionChips, { content, chips }],
    ],
    rehypePlugins: [
      // The flow reads the row's label and links off the words first; an
      // emoji's element still holds its characters, so nothing spoken changes.
      [rehypeTextFlow, { flow, source: flatten ? "" : content }],
      rehypeEmojiImages,
    ],
    allowedElements: RENDERED,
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
  role,
  children,
}: {
  /** The role the title is set in; the body's own size without one. */
  role?: "heading" | "title";
  children?: ReactNode;
}) {
  const around = useContext(EmphasisContext);
  const value = useMemo(
    () => ({ bold: true, italic: around.italic }),
    [around],
  );
  const title = (
    <EmphasisContext.Provider value={value}>
      <Text
        style={[
          role && styles[role],
          { fontFamily: around.italic ? italicFont.bold : font.semibold },
        ]}
      >
        {children}
      </Text>
    </EmphasisContext.Provider>
  );
  return role ? (
    <RoleContext.Provider value={role}>{title}</RoleContext.Provider>
  ) : (
    title
  );
}

/**
 * The type role of the words being drawn, which an emoji in them is sized
 * by: the body's, or a typed title's.
 */
const RoleContext = createContext<TypeRoleName>("body");

/**
 * What a tap on an `@` chip does, from its words (`@Sam`): open who it
 * names (#3726, `mentionedUserId`), or `null` for one that names no one (a
 * role, someone who left), which stays a plain chip; and the row's press
 * and hold, which a held chip still opens. `null` where chips are only drawn.
 */
export type ChipPress = {
  open: (handle: string) => (() => void) | null;
  hold?: () => void;
};
const ChipPressContext = createContext<ChipPress | null>(null);

/** Only `rehypeEmojiImages` makes this element: an emoji in the words. */
function EmojiElement({
  node,
  children,
}: {
  node?: unknown;
  children?: ReactNode;
}) {
  const role = useContext(RoleContext);
  const emoji = emojiOf(node as HastNode | undefined);
  return emoji ? <Emoji emoji={emoji} role={role} /> : <>{children}</>;
}

/**
 * An `@` word that pinged someone: the chapter's colour, semibold as web's
 * chip, and never lighter than a bold run it sits in.
 */
function Mention({ node, children }: { node?: unknown; children?: ReactNode }) {
  const accent = useAccent();
  const onAccent = useContext(OnAccentContext);
  const chip = useContext(ChipPressContext);
  const { bold, italic } = useContext(EmphasisContext);
  const properties = (node as HastNode | undefined)?.properties;
  // A saved role pick's chip (#7614): its role's colour when it paints one,
  // and never a press, since a role isn't a person.
  const role = properties?.["data-role"] !== undefined;
  const tint = properties?.["data-role-color"];
  const open = chip && !role ? chip.open(textOf(node as HastNode)) : null;
  return (
    <Text
      accessibilityRole={open ? "link" : undefined}
      onPress={open ?? undefined}
      onLongPress={open ? chip?.hold : undefined}
      style={{
        fontFamily: italic ? italicFont.bold : bold ? font.bold : font.semibold,
        color: typeof tint === "string" ? tint : accent.text,
        // On the viewer's own bubble it paints an opaque pair of its own
        // (§11 § Bubbles), never the accent's text on the accent.
        ...(onAccent ? { backgroundColor: color.raised } : null),
      }}
    >
      {children}
    </Text>
  );
}

function Link({ link, children }: { link: BodyLink; children?: ReactNode }) {
  const accent = useAccent();
  const onAccent = useContext(OnAccentContext);
  return (
    <Text
      accessibilityRole="link"
      onPress={() => openBodyLink(link.href)}
      // On the viewer's own bubble it keeps the words' colour and its underline.
      style={[styles.link, onAccent ? null : { color: accent.text }]}
    >
      {children}
    </Text>
  );
}

/** Code, on its own fill: an opaque one on the viewer's own bubble. */
function Code({ children }: { children?: ReactNode }) {
  const onAccent = useContext(OnAccentContext);
  const overBackground = useContext(OverBackgroundContext);
  return (
    <Text
      style={[
        styles.code,
        overBackground && styles.codeOpaque,
        onAccent && styles.codeOnAccent,
      ]}
    >
      {children}
    </Text>
  );
}

/**
 * The words' own elements (paragraphs, titles, bold, italic, code, an
 * emoji, a pinged name), which an Ask answer draws the same way
 * (`frapp/ask/ask-markdown.tsx`, 3E5), as web's Ask reads chat's
 * `WORD_ELEMENTS`.
 */
export const WORD_COMPONENTS: Components = {
  p: ({ children }) => <>{children}</>,
  h1: ({ children }) => <Title role="heading">{children}</Title>,
  h2: ({ children }) => <Title role="title">{children}</Title>,
  h3: ({ children }) => <Title>{children}</Title>,
  strong: ({ children }) => <Emphasis bold>{children}</Emphasis>,
  em: ({ children }) => <Emphasis italic>{children}</Emphasis>,
  // Inline code only. A code block's `code` sits inside `pre`, which draws
  // the block from its text and never renders its children.
  code: ({ children }) => <Code>{children}</Code>,
  // hast ends a block's text with a newline; the layout breaks the line itself.
  pre: ({ node }) => (
    <Code>
      {textOf((node ?? { type: "root" }) as HastNode).replace(/\n$/, "")}
    </Code>
  ),
  br: () => "\n",
  [MESSAGE_EMOJI_ELEMENT]: EmojiElement,
  mark: ({ node, children }) => <Mention node={node}>{children}</Mention>,
};

const COMPONENTS: Components = {
  ...WORD_COMPONENTS,
  // Only `remarkRecordMentions` makes a `data`: a mentioned record's pill,
  // its kind in `data-record-mention`.
  data: ({ value, children, ...rest }) => {
    const kind = (rest as Record<string, unknown>)["data-record-mention"];
    if (typeof value !== "string" || !value) return <>{children}</>;
    if (kind === "task") return <TaskPill taskId={value} />;
    if (kind === "event" || kind === "document") {
      return <RecordPill kind={kind} id={value} />;
    }
    return <>{children}</>;
  },
  a: ({ node, children }) => {
    // The same decision `collectLinks` makes, so the row's accessibility
    // actions name exactly the links drawn here.
    const link = node ? drawnLink(node as HastNode) : null;
    return link ? <Link link={link}>{children}</Link> : <>{children}</>;
  },
};

/**
 * Draws a parsed body as one `Text`, with what leads it on its first line
 * and what trails it on its last.
 */
export function MessageBody({
  parsed,
  style,
  leading,
  trailing,
  onAccent = false,
  onChip = null,
}: {
  /** `parseMessageBody(message.content, chips)`, memoized by the row. */
  parsed: ParsedBody;
  style?: StyleProp<TextStyle>;
  /** Compact's time and name, before the words, or over an opening block. */
  leading?: ReactNode;
  /** "Edited", after the words, or under a last block that isn't a paragraph. */
  trailing?: ReactNode;
  /** Drawn on the viewer's own bubble (`OnAccentContext`). */
  onAccent?: boolean;
  /** What a tap on an `@` chip does (`ChipPressContext`). */
  onChip?: ChipPress | null;
}) {
  const accent = useAccent();
  return (
    <ChipPressContext.Provider value={onChip}>
      <OnAccentContext.Provider value={onAccent}>
        <Text
          style={[
            styles.body,
            onAccent ? { color: accent.onPrimary } : null,
            style,
          ]}
        >
          {leading}
          {leading && parsed.leadingOnOwnLine ? "\n" : null}
          {parsed.body}
          {trailing && parsed.trailingOnOwnLine ? "\n" : null}
          {trailing}
        </Text>
      </OnAccentContext.Provider>
    </ChipPressContext.Provider>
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
  heading: text("heading"),
  title: text("title"),
  link: { textDecorationLine: "underline" },
  // Web's code: the meta size in the platform's monospace, on the fill that
  // sets it apart.
  code: {
    fontFamily: monoFont,
    fontSize: text("meta").fontSize,
    backgroundColor: color.fillActive,
  },
  // Over a chat background: an opaque fill, never a see-through one over a
  // paint, where a link inside code measures under AA
  // (`chat-background-contrast.spec.ts`).
  codeOpaque: { backgroundColor: color.raised },
  // An opaque pair, never a see-through fill over the accent (§11 § Bubbles).
  codeOnAccent: { backgroundColor: color.raised, color: color.text },
});
