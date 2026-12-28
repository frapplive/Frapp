import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color, size, space } from "@repo/theme/phone";
import { Wash } from "@repo/ui/phone/wash";

/**
 * What the gate draws on when it has something to say in place of the app:
 * the ground and the wash, with its one card clear of the notch. No header
 * and no tab bar: there is no page behind it to go to.
 */
export function GateFrame({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.frame}>
      <Wash />
      <View
        style={[
          styles.content,
          { paddingTop: insets.top + size.touch + space[3] },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: color.ground },
  content: { gap: space[4] },
});
