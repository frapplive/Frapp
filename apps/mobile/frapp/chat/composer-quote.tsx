import { StyleSheet, Text, View } from "react-native";
import type { ComposerQuote as Quote } from "@repo/chat-core/composer-quote";
import {
  color,
  composerAnatomy as anatomy,
  opacity,
  radius,
  replyAnatomy,
  space,
  text,
} from "@repo/theme/phone";
import { IconButton } from "@repo/ui/phone/icon-button";
import { dropParts } from "../ui/drop-foot";
import { emojiText } from "@repo/ui/phone/emoji";
import { Face } from "@repo/ui/phone/face";

/**
 * The message being replied to, changed or forwarded, or the answer being
 * posted, inside the composer's box over the words (Paul, 2026-12-22, #8755;
 * after Telegram's, X's and Luma's), web's `ComposerQuote` on the phone. It
 * stands on a solid surface: the box is glass, and quiet words on a
 * see-through fill there measure under 4.5:1 over a photo. What it reads is
 * `composerQuote`'s.
 */
export function ComposerQuote({
  quote,
  notes,
  waits,
  onRemove,
}: {
  quote: Quote;
  /** Under an answer waiting to be posted: who will see what. */
  notes: readonly string[];
  /** Its own send is out, so its remove waits. */
  waits: boolean;
  onRemove: () => void;
}) {
  const { author } = quote;
  return (
    <View style={[dropParts.card, styles.quote]} testID="composer-quote">
      <View style={styles.words}>
        <View style={styles.title}>
          <Text style={styles.lead}>{quote.lead}</Text>
          {author && quote.name !== null ? (
            <Face
              size="tiny"
              name={quote.name}
              src={author.src}
              tint={author.tint}
            />
          ) : null}
          {quote.name !== null ? (
            <Text
              numberOfLines={1}
              style={[
                styles.name,
                author?.roleColor ? { color: author.roleColor } : null,
              ]}
            >
              {emojiText(quote.name, "meta")}
            </Text>
          ) : null}
        </View>
        {quote.line !== null ? (
          <Text numberOfLines={1} style={styles.line}>
            {emojiText(quote.line, "meta")}
          </Text>
        ) : null}
        {notes.map((note) => (
          <Text key={note} style={styles.note}>
            {note}
          </Text>
        ))}
      </View>
      {/* While a forward is on its way its remove waits: dimmed, out of
          a touch's and a screen reader's reach, and deaf to a press
          that gets through anyway. */}
      <View
        style={waits && styles.waiting}
        pointerEvents={waits ? "none" : "auto"}
        accessibilityElementsHidden={waits}
        importantForAccessibility={waits ? "no-hide-descendants" : "auto"}
      >
        <IconButton
          symbol={anatomy.glyph.remove}
          size="small"
          label={quote.remove}
          // Fixed wording (`composerQuote`), so each kind is recorded as itself.
          track={quote.remove}
          onPress={() => {
            if (!waits) onRemove();
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  quote: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingLeft: anatomy.quoteX,
    marginBottom: space[1.5],
    borderRadius: radius.pane,
    backgroundColor: color.raised,
  },
  words: { flex: 1, paddingVertical: anatomy.quoteY },
  title: {
    flexDirection: "row",
    alignItems: "center",
    gap: replyAnatomy.gap,
  },
  lead: { ...text("meta"), color: color.textMuted, flexShrink: 0 },
  name: { ...text("meta", "semibold"), color: color.text, flexShrink: 1 },
  line: { ...text("meta"), color: color.textMuted },
  note: { ...text("meta"), color: color.text, marginTop: space[1] },
  waiting: { opacity: opacity.disabled },
});
