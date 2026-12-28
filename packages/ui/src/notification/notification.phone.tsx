import { SUGGESTION_WORDS } from "@repo/validation";
import { Pressable, Text, View } from "react-native";
import { emojiText } from "../emoji/emoji.phone";
import { Face } from "../face/face.phone";
import { phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { useGuardedBySwipe } from "../swipe-claim/swipe-claim.phone";
import { Symbol } from "../symbol/symbol.phone";
import { UnreadDot } from "../unread/unread.phone";
import { notificationLook } from "./notification.look";
import {
  NOTIFICATION_TRACK,
  notificationPicks,
  type NotificationProps,
} from "./notification.model";

const ui = phoneLook(notificationLook);

/** Whose it is: a person, wearing its kind; its own symbol; or Frapp's mark. */
function Whose({
  item: { person, badge, symbol },
  crest,
}: Pick<NotificationProps<string | number>, "item" | "crest">) {
  if (person) {
    return (
      <Face
        {...person}
        size="medium"
        badge={
          badge &&
          ("mark" in badge ? (
            badge.mark
          ) : (
            <Symbol name={badge.symbol} size="badge" />
          ))
        }
      />
    );
  }
  if (symbol) {
    return <Face name={null} shape="notice" size="medium" symbol={symbol} />;
  }
  return (
    <Face
      name={SUGGESTION_WORDS.frapp}
      src={crest}
      shape="thing"
      size="medium"
      gold
    />
  );
}

/** One notification, a row of a `Group`. */
export function Notification({
  item,
  crest,
  onPress,
}: NotificationProps<string | number>) {
  const { title, around, body, time, unread, label } = item;
  const open = useGuardedBySwipe(onPress) ?? undefined;
  const read = unread ? "no" : "yes";
  const picks = { ...notificationPicks(item), by: "touch", read } as const;
  const rest = ui("row", picks);
  return (
    <Pressable
      {...(onPress ? pressTag(NOTIFICATION_TRACK) : undefined)}
      testID={rest.testID}
      accessible
      accessibilityRole={onPress ? "button" : "text"}
      accessibilityLabel={label}
      disabled={!onPress}
      onPress={open}
      style={({ pressed }) =>
        pressed ? ui("row", { ...picks, press: "fill" }).style : rest.style
      }
    >
      <View {...ui("dot")}>{unread ? <UnreadDot /> : null}</View>
      <Whose item={item} crest={crest} />
      <View {...ui("words", { by: "touch" })}>
        <Text {...ui("title", picks)} numberOfLines={2}>
          {around ? (
            <>
              {emojiText(around.before, "bodyLarge")}
              <Text {...ui("name", picks)}>
                {emojiText(around.name, "bodyLarge")}
              </Text>
              {emojiText(around.after, "bodyLarge")}
            </>
          ) : (
            emojiText(title, "body")
          )}
        </Text>
        {body ? (
          <Text {...ui("body")} numberOfLines={2}>
            {emojiText(body, "meta")}
          </Text>
        ) : null}
      </View>
      {time ? <Text {...ui("time", picks)}>{time}</Text> : null}
    </Pressable>
  );
}
