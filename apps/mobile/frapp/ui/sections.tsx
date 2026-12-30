import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { space } from "@repo/theme/phone";

/**
 * A page of headed groups, or their loading shapes, one child for each: every
 * heading stands clear of the group over it.
 */
export function Sections({ children }: { children: ReactNode }) {
  return <View style={styles.sections}>{children}</View>;
}

const styles = StyleSheet.create({ sections: { gap: space[5] } });
