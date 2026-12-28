import { color, space, text } from "@repo/theme/phone";
import { Pressable, Text, View } from "react-native";
import { emojiText } from "../emoji/emoji.phone";
import { IconButton } from "../icon-button/icon-button.phone";
import { colorsOf, phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { Symbol } from "../symbol/symbol.phone";
import { touchReach } from "../touch/touch.phone";
import { messageNoticeLook } from "./message-notice.look";
import { type MessageNoticeProps, noticePicks } from "./message-notice.model";

const ui = phoneLook(messageNoticeLook);

/** A line and its padding; a touch answers across 44. */
const REACH = touchReach((text("meta").lineHeight ?? 0) + space[1] * 2);

/** One line about the conversation, over the top of its messages. */
export function MessageNotice({
  title,
  says,
  goes,
  end,
  dismiss,
  ...is
}: MessageNoticeProps) {
  const { symbol, frame, said } = noticePicks({ ...is, goes, dismiss });
  const sign = ui("sign", said);
  const line = (
    <>
      {symbol ? (
        <View {...sign}>
          <Symbol name={symbol} size="small" tint={colorsOf(sign).color} />
        </View>
      ) : null}
      <Text {...ui("words")} numberOfLines={goes ? 1 : undefined}>
        {title ? (
          <>
            <Text {...ui("title", said)}>{title}</Text>{" "}
          </>
        ) : null}
        {emojiText(says, "meta")}
      </Text>
    </>
  );
  const at = (pressed: boolean) =>
    ui("goes", { press: pressed ? "fill" : undefined });
  return (
    <View {...ui("frame", frame)}>
      {goes ? (
        <Pressable
          {...pressTag(goes.track ?? goes.label)}
          testID={at(false).testID}
          accessibilityRole="button"
          accessibilityLabel={goes.label}
          hitSlop={REACH}
          onPress={goes.onPress}
          style={({ pressed }) => at(pressed).style}
        >
          {line}
          <Symbol name="arrowUp" size="small" tint={color.text} />
        </Pressable>
      ) : (
        line
      )}
      {end}
      {dismiss ? (
        <IconButton
          size="small"
          symbol="close"
          label={dismiss.label}
          onPress={dismiss.onPress}
        />
      ) : null}
    </View>
  );
}
