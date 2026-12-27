import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  MEMBER_STATUS_HINT,
  MEMBER_STATUS_LABEL,
  type MemberStatus,
} from "@repo/hooks/member-status";
import { color, opacity, radius, size, space, text } from "@repo/theme/phone";
import { selectionHaptic } from "@repo/ui/phone/haptics";
import { pressTag } from "@repo/ui/phone/press-name";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";
import { OWN_STATUSES } from "./own-status";
import { statusColor } from "./status-color";

const PICTURE: Record<MemberStatus, SymbolName> = {
  online: "status",
  idle: "idle",
  dnd: "notificationsOff",
  invisible: "hide",
};

/**
 * The four statuses side by side, yours with its color round it (#9165), and
 * under them what the two that need saying do, before either is picked.
 */
export function StatusChoices({
  value,
  label,
  onPick,
}: {
  value: MemberStatus | null;
  label: string;
  onPick: (status: MemberStatus) => void;
}) {
  return (
    <View style={styles.all}>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={styles.choices}
      >
        {OWN_STATUSES.map((status) => {
          const picked = status === value;
          return (
            <Pressable
              key={status}
              {...pressTag(`Status: ${status}`)}
              accessibilityRole="radio"
              accessibilityState={{ checked: picked }}
              accessibilityLabel={MEMBER_STATUS_LABEL[status]}
              accessibilityHint={MEMBER_STATUS_HINT[status]}
              onPress={() => {
                selectionHaptic();
                onPick(status);
              }}
              style={({ pressed }) => [
                styles.choice,
                picked && styles.picked,
                picked && { borderColor: statusColor(status) },
                pressed && styles.pressed,
              ]}
            >
              <Symbol name={PICTURE[status]} tint={statusColor(status)} />
              <View style={styles.word}>
                <Text
                  style={styles.words}
                  numberOfLines={2}
                  adjustsFontSizeToFit
                >
                  {MEMBER_STATUS_LABEL[status]}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      {/* A screen reader says each with its status. */}
      <View
        style={styles.hints}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {OWN_STATUSES.map((status) =>
          MEMBER_STATUS_HINT[status] ? (
            <Text key={status} style={styles.hint}>
              <Text style={styles.named}>{MEMBER_STATUS_LABEL[status]}</Text>
              {`  ${MEMBER_STATUS_HINT[status]}`}
            </Text>
          ) : null,
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: space[3] },
  choices: { flexDirection: "row", gap: space[1.5] },
  hints: { gap: space[0.5] },
  hint: { ...text("meta"), color: color.textMuted },
  named: { ...text("meta", "semibold"), color: color.text },
  choice: {
    flex: 1,
    minHeight: size.statusChoice,
    alignItems: "center",
    gap: space[1.5],
    paddingTop: space[3],
    paddingHorizontal: space[1],
    paddingBottom: space[2],
    borderRadius: radius.group,
    borderWidth: space[0.5],
    borderColor: color.fillHover,
    backgroundColor: color.fillHover,
  },
  picked: { backgroundColor: color.held },
  pressed: { opacity: opacity.pressed },
  word: { flexGrow: 1, justifyContent: "center" },
  words: { ...text("meta", "bold"), color: color.text, textAlign: "center" },
});
