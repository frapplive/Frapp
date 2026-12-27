import { useEffect } from "react";
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { resolveAuthorName } from "@repo/hooks/display-names";
import {
  IMPORTANT_STRIP_DISMISS_LABEL,
  importantStripActionLabel,
  importantStripLabel,
  type ImportantStrip,
} from "@repo/hooks/use-important-messages";
import { color, elevation, radius, size, space, text } from "@repo/theme/phone";
import { IconButton } from "@repo/ui/phone/icon-button";
import { Symbol } from "@repo/ui/phone/symbol";
import { useConversationRoom } from "./screen-channel";

/**
 * "1 important message" (#4186, #7871), web's `ImportantLine` on the phone:
 * the count in the Important row's red, then who sent the oldest unseen one
 * and its first words. A tap jumps to it and marks it seen; the x marks
 * every one seen. Both are the server's to decide (`useImportantMessages`),
 * so nothing here counts.
 *
 * It floats over the top of the messages, as the jump's own line does, so
 * the conversation doesn't move when it comes or goes, and it gives way to
 * that line while a jump is under way. One that appears mid-visit (someone
 * flags a message) is announced.
 */
export function ImportantLine({
  strip,
  hidden,
  nameFor,
  onJump,
}: {
  strip: Pick<ImportantStrip, "total" | "next" | "dismiss">;
  /** Another line holds the top of the messages. */
  hidden: boolean;
  nameFor: (userId: string) => string | null;
  onJump: (messageId: string) => void;
}) {
  const chrome = useConversationRoom();
  const next = strip.next;
  const show = !hidden && strip.total > 0 && next !== null;
  const label = show ? importantStripLabel(strip.total) : null;
  useEffect(() => {
    if (label) AccessibilityInfo.announceForAccessibility(label);
  }, [label]);
  if (!show) return null;
  const sender = resolveAuthorName(next, nameFor);
  return (
    <View
      pointerEvents="box-none"
      style={[styles.place, { top: chrome.top + space[2] }]}
    >
      <View style={styles.line}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={importantStripActionLabel(strip.total)}
          onPress={() => onJump(next.id)}
          style={({ pressed }) => [styles.jump, pressed && styles.pressed]}
        >
          <Symbol name="problem" size="small" tint={color.bad} />
          <Text style={styles.count}>{label}</Text>
          <Text style={styles.words} numberOfLines={1}>
            {"· "}
            {sender ? `${sender}: ` : ""}
            {next.excerpt}
          </Text>
          <Symbol name="arrowUp" size="small" tint={color.text} />
        </Pressable>
        <IconButton
          size="small"
          symbol="close"
          label={IMPORTANT_STRIP_DISMISS_LABEL}
          onPress={strip.dismiss}
        />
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
    gap: space[1],
    paddingVertical: space[1],
    paddingRight: space[1],
    paddingLeft: space[1],
    borderRadius: radius.group,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.float,
    ...elevation("bar"),
  },
  jump: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 1,
    gap: space[2],
    paddingHorizontal: space[2.5],
    paddingVertical: space[1],
    borderRadius: radius.bar,
  },
  pressed: { backgroundColor: color.fillActive },
  count: { ...text("meta", "semibold"), color: color.bad },
  words: { ...text("meta"), color: color.textMuted, flexShrink: 1 },
});
