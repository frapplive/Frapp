import { composerAnatomy } from "@repo/theme/phone";
import { Text, View } from "react-native";
import { emojiText } from "../emoji/emoji.phone";
import { Face } from "../face/face.phone";
import { IconButton } from "../icon-button/icon-button.phone";
import { phoneLook } from "../look/phone";
import { composerQuoteLook } from "./composer-quote.look";
import type { ComposerQuoteProps } from "./composer-quote.model";

const ui = phoneLook(composerQuoteLook);

/**
 * The message being replied to, changed or forwarded, or the answer being
 * posted, inside the message box over the words (Paul, 2026-12-22, #8755;
 * after Telegram's, X's and Luma's).
 */
export function ComposerQuote({
  quote,
  notes,
  waits,
  onRemove,
}: ComposerQuoteProps) {
  const { author, name, line } = quote;
  const named = ui("name");
  return (
    <View {...ui("frame", { on: "glass" })}>
      <View {...ui("says")}>
        <View {...ui("top")}>
          <Text {...ui("lead")}>{quote.lead}</Text>
          {author && name !== null ? (
            <Face size="tiny" name={name} src={author.src} tint={author.tint} />
          ) : null}
          {name !== null ? (
            <Text
              {...named}
              numberOfLines={1}
              style={[
                named.style,
                author?.roleColor ? { color: author.roleColor } : null,
              ]}
            >
              {emojiText(name, "meta")}
            </Text>
          ) : null}
        </View>
        {line !== null ? (
          <Text {...ui("line")} numberOfLines={1}>
            {emojiText(line, "meta")}
          </Text>
        ) : null}
        {notes.map((note) => (
          <Text key={note} {...ui("note")}>
            {note}
          </Text>
        ))}
      </View>
      <IconButton
        symbol={composerAnatomy.glyph.remove}
        size="small"
        label={quote.remove}
        // Fixed wording (`composerQuote`), so each kind is recorded as itself.
        track={quote.remove}
        disabled={waits}
        onPress={onRemove}
      />
    </View>
  );
}
