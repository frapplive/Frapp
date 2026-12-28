import { italicFont, replyElbow, size, space } from "@repo/theme/phone";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { emojiText } from "../emoji/emoji.phone";
import { Face } from "../face/face.phone";
import { colorsOf, phoneLook } from "../look/phone";
import { touchReach } from "../touch/touch.phone";
import { replyQuoteLook } from "./reply-quote.look";
import type { ReplyLineProps, ReplyQuoteProps } from "./reply-quote.model";

const ui = phoneLook(replyQuoteLook);

/**
 * A finger's reach across 44, all of it upward: the row under the quote is
 * drawn after it and would win any reach downward, so the name under it keeps
 * its own press.
 */
const REACH = touchReach(size.icon);
const QUOTE_REACH = { ...REACH, top: REACH.top + REACH.bottom, bottom: 0 };

type Props = ReplyQuoteProps<string | number> & {
  /** The row's press and hold, since a pressable quote takes the touch. */
  onLongPress?: () => void;
};

/**
 * Cozy's and Compact's quote of the message a reply answers (#8205; Paul,
 * 2026-12-17, after Discord's): over the whole row, with a line from the
 * row's face, or in Compact from the words' edge, up into it.
 */
export function ReplyLine({ from, to, ...props }: Props & ReplyLineProps) {
  const frame = ui("frame", { as: "line" });
  const elbow = ui("elbow");
  return (
    <View {...frame} style={[frame.style, styles.over, { paddingLeft: to }]}>
      <View
        {...elbow}
        pointerEvents="none"
        style={[elbow.style, replyElbow(from, to)]}
      />
      <Quote as="line" {...props} />
    </View>
  );
}

/**
 * Bubbles', where a run has no face at its top to draw a line from: a faint
 * bubble of its own over the reply's, on the speaker's side.
 */
export function ReplyBubble(props: Props) {
  const frame = ui("frame", { as: "bubble" });
  return (
    <View {...frame} style={[frame.style, styles.over]}>
      <Quote as="bubble" {...props} />
    </View>
  );
}

/**
 * The row is one element to a screen reader, so it says the quote and carries
 * the same jump as a named action (`message-row.tsx`).
 */
function Quote({
  as,
  quote,
  onOpen,
  onLongPress,
}: Props & { as: "line" | "bubble" }) {
  const { author } = quote;
  const opens = !!onOpen && quote.opens;
  const at = (pressed: boolean) =>
    ui("quote", { as, press: pressed && opens ? "down" : undefined });
  const name = ui("name");
  const line = ui("line", { quiet: quote.quiet ? "wash" : undefined });
  return (
    <Pressable
      testID={at(false).testID}
      disabled={!opens}
      onPress={opens ? onOpen : undefined}
      onLongPress={onLongPress}
      hitSlop={QUOTE_REACH}
      style={({ pressed }) => at(pressed).style}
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
            {...name}
            numberOfLines={1}
            style={[
              name.style,
              author.roleColor ? { color: author.roleColor } : null,
            ]}
          >
            {emojiText(author.name, "meta")}
          </Text>
        </>
      ) : null}
      <Text
        {...line}
        numberOfLines={1}
        style={[
          { color: colorsOf(at(false)).color },
          line.style,
          quote.quiet && styles.quiet,
        ]}
      >
        {emojiText(quote.text, "meta")}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  over: { marginBottom: space[0.5] },
  quiet: { fontFamily: italicFont.regular },
});
