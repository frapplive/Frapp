import { useEffect } from "react";
import { AccessibilityInfo, StyleSheet, Text, View } from "react-native";
import {
  BLOCK_LIST_WAITING_FOR_NETWORK,
  blockListNotice,
} from "@repo/chat-core/block-copy";
import { CONTROL_WORDS, type BlockListStatus } from "@repo/validation";
import { color, elevation, radius, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Symbol } from "@repo/ui/phone/symbol";
import { useConversationRoom } from "./screen-channel";

/**
 * What the conversation says while it can't confirm the member's block list
 * (#7870; `spec/behavior/chat/README.md` § The masking contract): new
 * messages that arrived by a path the server couldn't mask are held off the
 * timeline meanwhile, and this is the only place that says why, as today's
 * phone chat does (#2313). A gap with no reason would read as lost messages.
 *
 * It floats at the top of the messages under the name, as the jump's
 * and the Important line do, and gives way to a jump's own line. Retry says
 * when it can't help: while the read waits for the network, the button gives
 * way to the line saying so. A screen reader hears it once when it appears.
 */
export function BlockListLine({
  status,
  heldCount,
  onRetry,
  isRetrying,
  isPaused,
  hidden,
  onHeight,
}: {
  status: BlockListStatus;
  heldCount: number;
  onRetry: () => void;
  isRetrying: boolean;
  isPaused: boolean;
  /** Another line holds the top of the messages. */
  hidden: boolean;
  /**
   * Told how much of the messages' top it takes, the gap over it included. It
   * stays until the list loads, so they start under it, as on web.
   */
  onHeight: (height: number) => void;
}) {
  const chrome = useConversationRoom();
  const notice = hidden ? null : blockListNotice(status, heldCount);
  const said = notice ? `${notice.title}. ${notice.body}` : null;
  useEffect(() => {
    if (said) AccessibilityInfo.announceForAccessibility(said);
  }, [said]);
  if (!notice) return null;
  return (
    <View
      pointerEvents="box-none"
      style={[styles.place, { top: chrome.top + space[2] }]}
      onLayout={({ nativeEvent }) =>
        onHeight(space[2] + nativeEvent.layout.height)
      }
      testID="block-list-line"
    >
      <View style={styles.line}>
        <Symbol name="problem" size="small" tint={color.warn} />
        <Text style={styles.words}>
          <Text style={styles.title}>{notice.title}. </Text>
          {notice.body}
        </Text>
        {notice.canRetry ? (
          isPaused ? (
            <Text style={styles.waiting}>{BLOCK_LIST_WAITING_FOR_NETWORK}</Text>
          ) : (
            <Button
              size="small"
              label={CONTROL_WORDS.retry}
              pending={isRetrying}
              onPress={onRetry}
            />
          )
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  place: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    paddingHorizontal: size.screenInset,
    zIndex: 1,
  },
  line: {
    flexDirection: "row",
    alignItems: "center",
    maxWidth: "100%",
    gap: space[2],
    paddingVertical: space[1.5],
    paddingLeft: space[3],
    paddingRight: space[1.5],
    borderRadius: radius.group,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.float,
    ...elevation("bar"),
  },
  words: { ...text("meta"), color: color.textMuted, flexShrink: 1 },
  title: { ...text("meta", "semibold"), color: color.text },
  waiting: { ...text("meta"), color: color.textMuted, flexShrink: 1 },
});
