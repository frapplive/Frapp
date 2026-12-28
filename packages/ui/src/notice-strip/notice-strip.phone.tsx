import { Text, View } from "react-native";
import { IconButton } from "../icon-button/icon-button.phone";
import { colorsOf, phoneLook } from "../look/phone";
import { Symbol } from "../symbol/symbol.phone";
import { noticeStripLook } from "./notice-strip.look";
import {
  noticeBetween,
  noticeStripPicks,
  type NoticeStripProps,
} from "./notice-strip.model";

const ui = phoneLook(noticeStripLook);

/** What the app has to say over a page, and what to do about it. */
export function NoticeStrip(props: NoticeStripProps) {
  const { label, symbol, title, line, asks, dismiss, card } = props;
  const { as, says, tone, wash, end } = noticeStripPicks(props);
  const by = card ? undefined : "touch";
  const place = ui("symbol", { as, tone });
  const mark = symbol ? (
    <View {...place}>
      <Symbol name={symbol} size="small" tint={colorsOf(place).color} />
    </View>
  ) : null;
  const close = dismiss ? (
    <IconButton
      size="small"
      symbol="close"
      label={dismiss.label}
      onPress={dismiss.onPress}
    />
  ) : null;
  const buttons = asks ? <View {...ui("asks", { as })}>{asks}</View> : null;
  return (
    <View
      {...ui("frame", { as, by, wash })}
      accessibilityRole="summary"
      accessibilityLabel={label}
    >
      {card ? (
        <>
          <View {...ui("head", { end })}>
            {mark}
            <View {...ui("words")}>
              <Text {...ui("title")}>{title}</Text>
              {line ? <Text {...ui("body")}>{line}</Text> : null}
            </View>
            {close}
          </View>
          {buttons}
        </>
      ) : (
        <>
          {mark}
          <Text {...ui("line", { by, says })} numberOfLines={2}>
            {title ? <Text {...ui("name")}>{title}</Text> : null}
            {noticeBetween(props)}
            {line}
          </Text>
          {buttons}
          {close}
        </>
      )}
    </View>
  );
}
