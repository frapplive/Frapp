import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import type { ReplyQuote as Quote } from "@repo/hooks/reply-quotes";
import {
  color,
  italicFont,
  opacity,
  replyAnatomy,
  replyElbow,
  space,
  text,
} from "@repo/theme/phone";
import { emojiText } from "@repo/ui/phone/emoji";
import { Face } from "@repo/ui/phone/face";
import { CONVERSATION_QUIET_INK } from "../ui/on-wash";
import { touchReach } from "@repo/ui/phone/touch";

/**
 * A reply's quote of the message it answers (#8205), web's
 * `apps/web/frapp/chat/reply-quote.tsx` on the phone: one line over the
 * reply, the original author's tiny face, their name in their role's
 * colour, and the words. Sizes from `replyAnatomy`, facts from `replyQuote`
 * (`@repo/hooks/reply-quotes`), so both apps say the same thing in every
 * state (`REPLY_QUOTE_STATES`).
 *
 * Cozy and Compact draw it over the whole row with a line from the face
 * (Compact: from the words' edge) up into it (`ReplyLine`); Bubbles, with no
 * face at a run's top, draws it as a faint bubble over the reply's
 * (`ReplyBubble`).
 *
 * A tap goes to the original and lights it, reading back through history
 * for one further back; its line answers a finger across 44. The row is one
 * element to a screen reader, so the row carries the same jump as a named
 * action and the quote in its label (`message-row.tsx`).
 */

type QuoteProps = {
  quote: Quote<string | number>;
  /** Goes to the original; left out where nothing can be gone to. */
  onOpen?: () => void;
  /** The row's press and hold, since a pressable quote takes the touch. */
  onLongPress?: () => void;
};

function QuoteWords({
  quote,
  onOpen,
  onLongPress,
  style,
}: QuoteProps & { style?: StyleProp<ViewStyle> }) {
  const { author } = quote;
  const opens = !!onOpen && quote.opens;
  return (
    <Pressable
      testID="reply-quote-words"
      disabled={!opens}
      onPress={opens ? onOpen : undefined}
      onLongPress={onLongPress}
      hitSlop={QUOTE_REACH}
      style={({ pressed }) => [
        styles.words,
        style,
        pressed && opens && styles.pressed,
      ]}
    >
      {author ? (
        <>
          <Face
            size="tiny"
            name={author.name}
            src={author.src}
            tint={author.tint}
          />
          <Text
            testID="quote-name"
            numberOfLines={1}
            style={[
              styles.name,
              author.roleColor ? { color: author.roleColor } : null,
            ]}
          >
            {emojiText(author.name, "meta")}
          </Text>
        </>
      ) : null}
      <Text
        testID="quote-words"
        numberOfLines={1}
        style={[styles.text, quote.quiet && styles.quiet]}
      >
        {emojiText(quote.text, "meta")}
      </Text>
    </Pressable>
  );
}

/**
 * Cozy's and Compact's quote, over the row: `from` is the x its line drops
 * from and `to` the x the quote starts at, from the row's content
 * (`replyElbow`).
 */
export function ReplyLine({
  from,
  to,
  ...props
}: QuoteProps & { from: number; to: number }) {
  const elbow = replyElbow(from, to);
  return (
    <View testID="reply-quote" style={[styles.line, { paddingLeft: to }]}>
      <View
        testID="reply-line"
        pointerEvents="none"
        style={[
          styles.elbow,
          {
            left: elbow.left,
            top: elbow.top,
            width: elbow.width,
            height: elbow.height,
          },
        ]}
      />
      <QuoteWords {...props} />
    </View>
  );
}

/** Bubbles' quote: a faint bubble of its own over the reply's, on its side. */
export function ReplyBubble(props: QuoteProps) {
  return (
    <View testID="reply-quote" style={styles.bubbleSpace}>
      <QuoteWords {...props} style={styles.bubble} />
    </View>
  );
}

/**
 * A finger's reach across 44, all of it upward: the row under the quote is
 * a later sibling and would win any reach downward, so the name under it
 * keeps its own press.
 */
const REACH = touchReach(replyAnatomy.line);
const QUOTE_REACH = { ...REACH, top: REACH.top + REACH.bottom, bottom: 0 };

const styles = StyleSheet.create({
  line: {
    height: replyAnatomy.line,
    marginBottom: replyAnatomy.below,
    justifyContent: "center",
  },
  elbow: {
    position: "absolute",
    borderLeftWidth: replyAnatomy.stroke,
    borderTopWidth: replyAnatomy.stroke,
    borderColor: color.replyLine,
    borderTopLeftRadius: replyAnatomy.corner,
  },
  words: {
    flexDirection: "row",
    alignItems: "center",
    gap: replyAnatomy.gap,
    maxWidth: "100%",
    alignSelf: "flex-start",
  },
  name: {
    ...text("meta", "semibold"),
    color: color.text,
    flexShrink: 0,
    // A long name keeps at most half, so the words always show.
    maxWidth: "50%",
  },
  text: { ...text("meta"), color: color.textMuted, flexShrink: 1 },
  // An italic's last letter leans past its box; room so the clip of a
  // line cut short doesn't take it.
  quiet: {
    color: CONVERSATION_QUIET_INK,
    fontFamily: italicFont.regular,
    paddingRight: space[0.5],
  },
  pressed: { opacity: opacity.pressed },
  bubbleSpace: { marginBottom: replyAnatomy.below, maxWidth: "100%" },
  bubble: {
    backgroundColor: color.replyFill,
    borderColor: color.line,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: replyAnatomy.bubbleCorner,
    paddingHorizontal: replyAnatomy.bubbleX,
    paddingVertical: replyAnatomy.bubbleY,
  },
});
