import { Pressable, Text, View } from "react-native";
import { emojiText } from "../emoji/emoji.phone";
import { chapterLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { useGuardedBySwipe } from "../swipe-claim/swipe-claim.phone";
import { UnreadDot } from "../unread/unread.phone";
import { threadRowLook } from "./thread-row.look";
import { THREAD_ROW_TRACK, type ThreadRowProps } from "./thread-row.model";

const useLook = chapterLook(threadRowLook);
const by = "touch";
const HIDDEN = {
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
  pointerEvents: "none",
} as const;

/** A thread under the row it belongs to. */
export function ThreadRow({
  title,
  label = title,
  track = THREAD_ROW_TRACK,
  from: under,
  last,
  state: is,
  onPress,
}: ThreadRowProps & { onPress: () => void }) {
  const ui = useLook();
  const press = useGuardedBySwipe(onPress) ?? undefined;
  const from = under === "face" ? "faceByTouch" : "channelByTouch";
  const at = (pressed: boolean) =>
    ui("frame", { by, from, press: pressed ? "fill" : undefined });
  return (
    <Pressable
      {...pressTag(track)}
      testID={at(false).testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={press}
      style={({ pressed }) => at(pressed).style}
    >
      <View {...ui("elbow", { by, from })} {...HIDDEN} />
      {last ? null : <View {...ui("trunk", { from })} {...HIDDEN} />}
      <Text {...ui("title", { by, is })} numberOfLines={1}>
        {emojiText(title, "body")}
      </Text>
      {is === "unread" ? <UnreadDot /> : null}
    </Pressable>
  );
}
