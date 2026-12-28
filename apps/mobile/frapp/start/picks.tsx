import { StyleSheet, View } from "react-native";
import { space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";

/** A few answers over the house, each a press: the one picked is in white. */
export function Picks<T extends string>({
  options,
  picked,
  onPick,
  inForm = false,
  label,
  track,
}: {
  options: readonly { value: T; label: string }[];
  picked: T | null;
  onPick: (value: T) => void;
  /** Under a form's fields: from the left, as they start, and closer. */
  inForm?: boolean;
  /** What is being asked, for a screen reader. */
  label?: string;
  /** What every press is recorded as, where its words aren't fixed. */
  track?: string;
}) {
  return (
    <View
      accessibilityLabel={label}
      style={[styles.picks, inForm && styles.inForm]}
    >
      {options.map(({ value, label: words }) => (
        <Button
          key={value}
          variant={picked === value ? "main" : "quiet"}
          picked={picked === value}
          label={words}
          track={track}
          onPress={() => onPick(value)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  picks: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: space[2],
  },
  inForm: { justifyContent: "flex-start", gap: space[1.5] },
});
