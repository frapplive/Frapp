import { memo, useMemo, type ReactNode } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityActionEvent,
} from "react-native";
import { TOMBSTONE_TEXT } from "@repo/chat-core/block-copy";
import type { ChatDensity } from "@repo/chat-core/density";
import {
  isOwnMessage,
  showsEditedMarker,
} from "@repo/chat-core/message-actions";
import type { ChatMessage } from "@repo/chat-core/types";
import { formatClockShort } from "@repo/formatting";
import { useMentionChips } from "@repo/hooks/mention-chips";
import { MESSAGE_WORDS } from "@repo/validation";
import { color, opacity, radius, size, space, text } from "../theme";
import { Face } from "../ui/face";
import { useAccent } from "../ui/provider";
import { FaceHat, NameFlair, type Flair } from "./flair";
import {
  MessageBody,
  linkActions,
  parseMessageBody,
  runLinkAction,
} from "./message-body";

/** What every row of one conversation shares, made once by the screen. */
export type RowKit = {
  viewerId: string | null;
  /**
   * How the conversation draws its rows (`useChatDensity`): this phone's
   * pick, or the channel's own, or Cozy in an Always-formal channel.
   */
  density: ChatDensity;
  /**
   * A background is drawn behind the messages (`./chat-background`). The
   * faint text a row draws straight on the conversation (the time, the
   * edited mark, a deleted message's line) then steps up to `textMuted`:
   * `textFaint` measures 4.28:1 on Holiday's brightest pixel and 4.30:1 on
   * Hanukkah's, under the 4.5:1 Paul's pick holds every background to
   * (`chat-background-contrast.spec.ts` measures both colours).
   */
  overBackground: boolean;
  /**
   * The sender's name, picture and initials' colour, and the colour of the
   * role that marks their name (`roleColorFor`: their highest-ranked
   * coloured role, already checked for contrast), or `null` for the plain
   * text colour. `flair` is false for a post no member wrote.
   */
  authorOf: (message: ChatMessage) => {
    name: string;
    src: string | null;
    tint: { fill: string; text: string } | null;
    roleColor: string | null;
    flair: boolean;
  };
  /** The Holiday season's flair, read once for the conversation. */
  flair: Flair;
  retry: (message: ChatMessage) => void;
  discard: (message: ChatMessage) => void;
};

/**
 * One message in a conversation on the phone (#6851, the phone's half of
 * R6Chat), in the member's density (`components.md` §11 § Density, the
 * rules in `@repo/chat-core/density` and `grouping`):
 *
 * - **Cozy**: the sender's face, then their name, role mark and time on one
 *   line where a run of their messages starts, then the words. As tight as
 *   today's phone chat (Paul, 2026-12-03): no space the boards' bigger type
 *   would add.
 * - **Compact**: no face and no name line. The time and name lead the
 *   words' first line, and runs sit closer.
 * - **Bubbles**: others' messages on the left in a raised bubble with its
 *   edge, the viewer's on the right in the chapter's colour. A run stacks
 *   with its corners tucked on the speaker's side, the name and time once
 *   above it, the face once beside its last bubble.
 *
 * The role mark is today's: the name takes the colour of the sender's
 * highest-ranked coloured role. During the Holiday season a hat sits on the
 * face and a mark follows the name (`./flair`). A message the outbox
 * couldn't send stays, with Retry and Delete (realtime-resilience rule 6);
 * one still on its way is dimmed until the server has it. The words are
 * drawn by `MessageBody`, and each link in them is also an action on the
 * row, which is one element to a screen reader. Long-press, reactions and
 * cards come in the steps after this one (4b, 4f).
 */
export const MessageRow = memo(function MessageRow({
  message,
  startsRun,
  endsRun,
  tombstone,
  kit,
}: {
  message: ChatMessage;
  /** The first of a run of one sender's messages: face and name. */
  startsRun: boolean;
  /** The last of its run: Bubbles draws the face beside it. */
  endsRun: boolean;
  /** A blocked member's message, held to one line. */
  tombstone: boolean;
  kit: RowKit;
}) {
  const accent = useAccent();
  const failed = message._status === "failed";
  const sending = message._status === "pending";
  const author = kit.authorOf(message);
  const time = formatClockShort(message.created_at);
  const words = tombstone
    ? TOMBSTONE_TEXT
    : message.is_deleted
      ? MESSAGE_WORDS.deleted
      : message.content;
  const quiet = tombstone || message.is_deleted;
  const edited = !quiet && showsEditedMarker(message);
  const chips = useMentionChips(message);
  const parsed = useMemo(
    () => (quiet ? null : parseMessageBody(message.content, chips)),
    [quiet, message.content, chips],
  );
  const links = parsed?.links;
  const actions = useMemo(
    () => (links?.length ? linkActions(links) : undefined),
    [links],
  );
  const flair = kit.flair.on && author.flair;
  const { density } = kit;
  const bubbles = density === "bubbles";
  const compact = density === "compact";
  // Only Bubbles sides a message: the viewer's own sits right, on the accent.
  const own = bubbles && isOwnMessage(message, kit.viewerId);
  const ink = own ? { color: accent.onPrimary } : null;
  const faint = kit.overBackground ? styles.faintOverBackground : null;
  const editedMark = edited ? (
    <Text
      style={[styles.edited, faint, ink]}
    >{` ${MESSAGE_WORDS.edited}`}</Text>
  ) : null;

  const name = (inline: boolean) => (
    <Text
      numberOfLines={inline ? undefined : 1}
      style={[
        inline ? styles.leadName : styles.name,
        author.roleColor ? { color: author.roleColor } : null,
      ]}
    >
      {author.name}
    </Text>
  );
  // Compact's lead: the time, then the name one step above the words at
  // 700 (§11 § Density, #6642), before the words' first line.
  const lead =
    compact && startsRun ? (
      <Text>
        <Text style={[styles.time, faint]}>{time} </Text>
        {name(true)}
        {flair ? (
          <>
            {" "}
            <NameFlair candles={kit.flair.candles} inline />
          </>
        ) : null}{" "}
      </Text>
    ) : null;
  const byline =
    startsRun && !compact ? (
      <View style={[styles.byline, own && styles.bylineOwn]}>
        {own ? null : name(false)}
        {flair && !own ? <NameFlair candles={kit.flair.candles} /> : null}
        <Text style={[styles.time, faint]}>{time}</Text>
      </View>
    ) : null;
  const drawn = parsed ? (
    // Words that draw nothing (`---`, a lone `#`) leave no empty line,
    // unless "Edited" or Compact's lead has to sit somewhere.
    parsed.empty && !editedMark && !lead ? null : (
      <MessageBody
        parsed={parsed}
        leading={lead}
        trailing={editedMark}
        onAccent={own}
      />
    )
  ) : (
    <Text style={[styles.body, styles.quiet, faint, ink]}>
      {lead}
      {words}
    </Text>
  );
  const failedLine = failed ? (
    <View style={[styles.failed, own && styles.failedOwn]}>
      <Text style={styles.notSent}>{MESSAGE_WORDS.notSent}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={MESSAGE_WORDS.retry}
        hitSlop={space[2]}
        onPress={() => kit.retry(message)}
      >
        <Text style={styles.failedAction}>{MESSAGE_WORDS.retry}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={MESSAGE_WORDS.discard}
        hitSlop={space[2]}
        onPress={() => kit.discard(message)}
      >
        <Text style={styles.failedAction}>{MESSAGE_WORDS.discard}</Text>
      </Pressable>
    </View>
  ) : null;
  // The face's own box, so the hat sits on the face wherever the face
  // sits in its gutter (Bubbles puts it at the foot).
  const face = (
    <View testID="row-face">
      <Face name={author.name} src={author.src} tint={author.tint} />
      {flair ? <FaceHat /> : null}
    </View>
  );

  let content: ReactNode;
  if (bubbles) {
    content = (
      <>
        {own ? null : (
          // The face's gutter is held on every row of theirs, so a stack's
          // bubbles line up; the face itself sits beside the last.
          <View style={[styles.lead, styles.leadBubbles]}>
            {endsRun ? face : null}
          </View>
        )}
        <View
          style={[styles.stack, own ? styles.stackOwn : styles.stackTheirs]}
        >
          {byline}
          {drawn ? (
            <View
              testID={own ? "bubble-own" : "bubble-theirs"}
              style={[
                styles.bubble,
                own ? { backgroundColor: accent.primary } : styles.bubbleTheirs,
                tucked(own, startsRun, endsRun),
                // A send in flight dims the bubble, not the row (§11).
                sending && styles.bubbleSending,
              ]}
            >
              {drawn}
            </View>
          ) : null}
          {failedLine}
        </View>
      </>
    );
  } else {
    content = (
      <>
        {compact ? null : (
          <View style={styles.lead}>{startsRun ? face : null}</View>
        )}
        <View style={styles.words}>
          {byline}
          {drawn}
          {failedLine}
        </View>
      </>
    );
  }

  return (
    <View
      accessible
      accessibilityLabel={[
        author.name,
        time,
        // What is drawn, not what was typed: no marks, no task's address.
        parsed ? parsed.spoken : words,
        edited ? MESSAGE_WORDS.edited : null,
        sending ? MESSAGE_WORDS.sending : null,
        failed ? MESSAGE_WORDS.notSent : null,
      ]
        .filter(Boolean)
        .join(", ")}
      accessibilityActions={actions}
      onAccessibilityAction={
        links?.length
          ? (event: AccessibilityActionEvent) => {
              runLinkAction(links, event.nativeEvent.actionName);
            }
          : undefined
      }
      style={[
        styles.row,
        bubbles && styles.rowBubbles,
        startsRun && RUN_START[density],
        bubbles && !startsRun && styles.stacked,
        sending && !bubbles && styles.sending,
      ]}
    >
      {content}
    </View>
  );
});

/**
 * The space above a row that starts a run, past the 2 each row's padding
 * already gives (Bubbles has none; a stacked bubble sits 2 below the one
 * above). Cozy's is the new tree's tight one (12 in all); Compact's runs sit
 * 8 apart and Bubbles' stacks 16, as §11 § Density and § Bubbles say.
 */
const RUN_START = {
  cozy: { marginTop: space[2] },
  compact: { marginTop: space[1] },
  bubbles: { marginTop: space[4] },
} as const satisfies Record<ChatDensity, { marginTop: number }>;

/**
 * A bubble's corners: round, except on the speaker's side toward a bubble
 * of the same stack, which tucks (top on a follow-on, bottom on all but the
 * last).
 */
function tucked(own: boolean, startsRun: boolean, endsRun: boolean) {
  const top = startsRun ? radius.bubble : radius.bubbleTucked;
  const bottom = endsRun ? radius.bubble : radius.bubbleTucked;
  return own
    ? { borderTopRightRadius: top, borderBottomRightRadius: bottom }
    : { borderTopLeftRadius: top, borderBottomLeftRadius: bottom };
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: space[2.5],
    paddingHorizontal: size.screenInset,
    paddingVertical: space[0.5],
  },
  rowBubbles: { paddingVertical: 0 },
  stacked: { marginTop: space[0.5] },
  sending: { opacity: opacity.disabled },
  lead: { width: size.face },
  leadBubbles: { justifyContent: "flex-end" },
  words: { flex: 1, minWidth: 0 },
  byline: { flexDirection: "row", alignItems: "baseline", gap: space[2] },
  bylineOwn: { justifyContent: "flex-end" },
  name: { ...text("body", "semibold"), color: color.text, flexShrink: 1 },
  leadName: { ...text("title", "bold"), color: color.text },
  time: { ...text("small"), color: color.textFaint },
  body: text("body"),
  quiet: { color: color.textFaint },
  edited: { ...text("small"), color: color.textFaint },
  faintOverBackground: { color: color.textMuted },
  stack: { flex: 1, minWidth: 0, gap: space[0.5] },
  stackTheirs: { alignItems: "flex-start" },
  stackOwn: { alignItems: "flex-end" },
  bubble: {
    // §11 § Bubbles: at most 80% of the row on the phone.
    maxWidth: "80%",
    borderRadius: radius.bubble,
    paddingHorizontal: space[3],
    paddingVertical: space[1.5],
  },
  bubbleSending: { opacity: opacity.inFlight },
  bubbleTheirs: {
    backgroundColor: color.raised,
    // Load-bearing: one step of the ladder alone is no edge (§11 § Surfaces).
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
  },
  failed: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    marginTop: space[0.5],
  },
  failedOwn: { justifyContent: "flex-end" },
  notSent: { ...text("small", "semibold"), color: color.bad },
  failedAction: { ...text("small", "semibold"), color: color.text },
});
