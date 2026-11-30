import { StyleSheet, View } from "react-native";
import { roleColorOrNull } from "@repo/validation";
import { SignetTokens } from "@repo/theme/signet";
import { useFrappTheme } from "@/lib/theme";

/** A role's color, as the dot that leads its row; an outline for none. */
export function ColorDot({ color }: { color: string | null | undefined }) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const hex = roleColorOrNull(color);
  return (
    <View
      style={[
        styles.dot,
        hex ? { backgroundColor: hex, borderColor: hex } : null,
      ]}
    />
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    dot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      borderWidth: 1,
      borderColor: tokens.color.border.input,
    },
  });
}
