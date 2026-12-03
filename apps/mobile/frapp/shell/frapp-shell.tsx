import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { color } from "../theme";
import { Toaster } from "../ui/toast";
import { StatusPills } from "./status-pills";

/**
 * The new Frapp's phone shell: the ground under every new screen, and what
 * sits over all of them: the connection and recording pills, and the one
 * toast. The tab bar is the tab navigator's own (`ShellTabBar`), so a
 * pushed screen covers it and its foot is its own action bar's.
 */
export function FrappShell({ children }: { children: ReactNode }) {
  return (
    <View style={styles.root}>
      {children}
      <StatusPills />
      <Toaster />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.ground },
});
