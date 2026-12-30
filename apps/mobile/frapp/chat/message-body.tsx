import {
  createContext,
  useContext,
  type ReactElement,
  type ReactNode,
} from "react";
import Markdown, { defaultUrlTransform, type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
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
import {
  isOpenableHref,
  MESSAGE_WORDS,
  recordMentionToken,
} from "@repo/validation";
import {
  MessageCode,
  MessageEmoji,
  MessageEmphasis,
  MessageLink,
  MessageMention,
  MessageTitle,
} from "@repo/ui/phone/message-words";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { openBodyLink } from "./open-link";
import type { RowAction } from "./row-actions";
import type { LinkedMentionKind } from "@repo/hooks";
import { LinkedPill, TaskPill } from "./record-pills";

/**
 * What a message's words say, for `MessageWords` to hold: the rules live in
 * `@repo/chat-core/markdown`, which web reads too, so a message reads the same
 * everywhere.
 *
 * The whole body is one `Text`, with its bold, code and links nested in it, so
 * "Edited" sits on its last line and a screen reader reads it as one thing. A
 * paragraph can't be a block inside a `Text`, so the shared layout
 * (`layOutMessageBody`) lays blocks out as line breaks.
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
 * (`LinkedPill`, `TaskPill`): the record's own address, named by its kind's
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

/** Whether a link, or a record's pill, opens (`RowKit.links`). */
const LinksContext = createContext(true);

/** A linked record's pill, held as a link is. */
function BodyPill({
  kind,
  id,
  children,
}: {
  kind: "task" | LinkedMentionKind;
  id: string;
  /** What it is called without its name: "a task". */
  children?: ReactNode;
}) {
  const onHold = useContext(ChipPressContext)?.hold;
  if (!useContext(LinksContext)) return <>{children}</>;
  return kind === "task" ? (
    <TaskPill taskId={id} onHold={onHold} />
  ) : (
    <LinkedPill kind={kind} id={id} onHold={onHold} />
  );
}

/** A link: a tap opens it, and a hold is still the message's. */
function BodyLinkRun({
  href,
  children,
}: {
  href: string;
  children?: ReactNode;
}) {
  const onHold = useContext(ChipPressContext)?.hold;
  if (!useContext(LinksContext)) return <>{children}</>;
  return (
    <MessageLink onOpen={() => openBodyLink(href)} onHold={onHold}>
      {children}
    </MessageLink>
  );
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
  return emoji ? <MessageEmoji emoji={emoji} /> : <>{children}</>;
}

/**
 * An `@` word that pinged someone. A role someone picked takes its role's
 * color, and never a press, since a role isn't a person.
 */
function Mention({ node, children }: { node?: unknown; children?: ReactNode }) {
  const chip = useContext(ChipPressContext);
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
    <MessageMention
      onOpen={chip?.open(textOf(node as HastNode))}
      onHold={chip?.hold}
    >
      {children}
    </MessageMention>
  );
}

/**
 * The words' own elements (paragraphs, titles, bold, italic, code, an
 * emoji, a pinged name), which an Ask answer draws the same way
 * (`frapp/ask/ask-markdown.tsx`).
 */
export const WORD_COMPONENTS: Components = {
  p: ({ children }) => <>{children}</>,
  h1: ({ children }) => <MessageTitle level={1}>{children}</MessageTitle>,
  h2: ({ children }) => <MessageTitle level={2}>{children}</MessageTitle>,
  h3: ({ children }) => <MessageTitle level={3}>{children}</MessageTitle>,
  strong: ({ children }) => <MessageEmphasis bold>{children}</MessageEmphasis>,
  em: ({ children }) => <MessageEmphasis italic>{children}</MessageEmphasis>,
  // Inline code only. A code block's `code` sits inside `pre`, which draws
  // the block from its text and never renders its children.
  code: ({ children }) => <MessageCode>{children}</MessageCode>,
  // hast ends a block's text with a newline; the layout breaks the line itself.
  pre: ({ node }) => (
    <MessageCode>
      {textOf((node ?? { type: "root" }) as HastNode).replace(/\n$/, "")}
    </MessageCode>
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
    return kind === "task" || kind === "event" || kind === "document" ? (
      <BodyPill kind={kind} id={value}>
        {children}
      </BodyPill>
    ) : (
      <>{children}</>
    );
  },
  a: ({ node, children }) => {
    // The same decision `collectLinks` makes, so the row's accessibility
    // actions name exactly the links drawn here.
    const link = node ? drawnLink(node as HastNode) : null;
    return link ? (
      <BodyLinkRun href={link.href}>{children}</BodyLinkRun>
    ) : (
      <>{children}</>
    );
  },
};

/**
 * A parsed body, inside `MessageWords`. What leads it (Compact's name) takes a
 * line of its own over an opening block, and what trails it ("Edited") one
 * under a last block that isn't a paragraph.
 */
export function MessageBody({
  parsed,
  led = false,
  trailed = false,
  onChip = null,
  links = true,
}: {
  /** `parseMessageBody(message.content, chips)`, memoized by the row. */
  parsed: ParsedBody;
  led?: boolean;
  trailed?: boolean;
  /** What a tap on an `@` chip does (`ChipPressContext`). */
  onChip?: ChipPress | null;
  /** Whether its links open (`RowKit.links`). */
  links?: boolean;
}) {
  return (
    <ChipPressContext.Provider value={onChip}>
      <LinksContext.Provider value={links}>
        {led && parsed.leadingOnOwnLine ? "\n" : null}
        {parsed.body}
        {trailed && parsed.trailingOnOwnLine ? "\n" : null}
      </LinksContext.Provider>
    </ChipPressContext.Provider>
  );
}

/**
 * A body's links as named accessibility actions. The row is one element to
 * a screen reader, so the links inside it can't be reached one by one; each
 * becomes "Open" and its words, in the iOS actions rotor and TalkBack's
 * actions menu.
 */
export function linkActions(links: readonly BodyLink[]): RowAction[] {
  return links.map((link, index) => ({
    name: `openLink:${index}`,
    label: MESSAGE_WORDS.openLink(link.text),
    run: () => openBodyLink(link.href),
  }));
}
