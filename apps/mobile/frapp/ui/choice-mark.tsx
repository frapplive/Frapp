import { StyleSheet, View } from "react-native";
import { color, opacity, radius, size } from "@repo/theme/phone";
import { Symbol } from "./symbol";

/**
 * The mark before a choice (web's `ui/choice-mark.tsx`): a `Checkbox`'s
 * box, and a poll's option (#8070). Empty is a ring; ticked is the main
 * button's white with a dark tick. Its shape says how many may be picked:
 * round for one, square for any. It is drawing only; the row it sits in is
 * the control and says checked to a screen reader.
 */
export function ChoiceMark({
  shape,
  checked,
  disabled = false,
}: {
  shape: "round" | "square";
  checked: boolean;
  disabled?: boolean;
}) {
  return (
    <View
      testID={checked ? `choice-mark-${shape}-checked` : `choice-mark-${shape}`}
      style={[
        styles.box,
        shape === "round" ? styles.round : styles.square,
        checked ? styles.ticked : styles.empty,
        disabled && styles.off,
      ]}
    >
      {checked ? (
        <Symbol name="check" size="small" tint={color.onMainButton} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: size.icon,
    height: size.icon,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  round: { borderRadius: radius.full },
  square: { borderRadius: radius.mark },
  empty: { borderColor: color.controlMark },
  ticked: { borderColor: color.mainButton, backgroundColor: color.mainButton },
  off: { opacity: opacity.disabled },
});
