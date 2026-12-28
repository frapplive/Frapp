import { Pressable, Text, View } from "react-native";
import { color } from "@repo/theme/phone";
import { SIDE_PANE_WORDS } from "@repo/validation";
import { SentTime } from "../byline/byline.phone";
import { emojiText } from "../emoji/emoji.phone";
import { Face } from "../face/face.phone";
import { phoneLook } from "../look/phone";
import { MoreMenu } from "../menu/menu.phone";
import { pressTag } from "../press-name/press-name.phone";
import { Symbol } from "../symbol/symbol.phone";
import { pinnedMessageLook } from "./pinned-message.look";
import { pinMenu, type PinnedMessageProps } from "./pinned-message.model";

const ui = phoneLook(pinnedMessageLook);

/** One pin. A press goes to its message, whoever's it is. */
export function PinnedMessage({
  author,
  day,
  pinned,
  children,
  onGo,
  onUnpin,
}: PinnedMessageProps<string | number>) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={SIDE_PANE_WORDS.goToMessage}
      {...pressTag(SIDE_PANE_WORDS.goToMessage)}
      testID={ui("frame").testID}
      onPress={onGo}
      style={({ pressed }) =>
        ui("frame", { press: pressed ? "down" : undefined }).style
      }
    >
      <View {...ui("head")}>
        <Face {...author} size="small" />
        <View {...ui("sent")}>
          <Text {...ui("author")} numberOfLines={1}>
            {emojiText(author.name, "label")}
          </Text>
          {day ? <SentTime time={day} /> : null}
        </View>
        {onUnpin ? (
          <MoreMenu size="small" {...pinMenu(author.name, onGo, onUnpin)} />
        ) : null}
      </View>
      <View {...ui("words")}>{children}</View>
      {pinned ? (
        <View {...ui("foot")}>
          <Symbol name="pin" size="small" tint={color.textMuted} />
          <Text {...ui("by")} numberOfLines={1}>
            {emojiText(pinned, "small")}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}
