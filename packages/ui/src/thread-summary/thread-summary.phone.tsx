import { spokenReplies } from "@repo/hooks/thread-replies";
import { size } from "@repo/theme/phone";
import { Pressable, Text } from "react-native";
import { FaceStack } from "../face-stack/face-stack.phone";
import { Face } from "../face/face.phone";
import { chapterLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { touchReach } from "../touch/touch.phone";
import { threadSummaryLook } from "./thread-summary.look";
import type { ThreadSummaryProps } from "./thread-summary.model";

const useLook = chapterLook(threadSummaryLook);

/** Drawn a small control tall; a touch answers across 44. */
const REACH = touchReach(size.controlSmall);

/** The replies a message started. A press opens them. */
export function ThreadSummary({
  faces,
  count,
  last = null,
  own = false,
  onPress,
}: ThreadSummaryProps<string | number> & { onPress: () => void }) {
  const ui = useLook();
  const at = (pressed: boolean) =>
    ui("frame", {
      side: own ? "own" : undefined,
      press: pressed ? "fill" : undefined,
    });
  return (
    <Pressable
      {...pressTag("Thread summary")}
      testID={at(false).testID}
      accessibilityRole="button"
      accessibilityLabel={spokenReplies({ words: count, last })}
      hitSlop={REACH}
      onPress={onPress}
      style={({ pressed }) => at(pressed).style}
    >
      <FaceStack>
        {faces.map(({ id, ...face }) => (
          <Face key={id} {...face} size="small" />
        ))}
      </FaceStack>
      <Text {...ui("words")} numberOfLines={1}>
        <Text {...ui("count")}>{count}</Text>
        {last ? ` ${last}` : null}
      </Text>
    </Pressable>
  );
}
