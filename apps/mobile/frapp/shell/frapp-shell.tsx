import type { ReactNode } from "react";
import { MoveTiming } from "./move-timer";
import { StyleSheet, View } from "react-native";
import { useShapeFollow } from "../shape";
import { color } from "../theme";
import { Toaster } from "../ui/toast";
import { ChannelAskBridge } from "../ask/ask-in-channel";

/**
 * The new Frapp's phone shell: the ground under every new screen, and the
 * one toast over all of them. The connection and recording pills sit higher
 * still, over every open sheet and menu too, so the layout hands them to the
 * provider's `over` (`StatusPills`). The tab bar is the tab navigator's own (`ShellTabBar`), so a
 * pushed screen covers it and its foot is its own action bar's.
 */
export function FrappShell({ children }: { children: ReactNode }) {
  // A corners-and-spacing pick made on another device (#6720).
  useShapeFollow();
  return (
    <View style={styles.root}>
      {/* `@Frapp` in a channel (#7370): held once above every screen. */}
      <ChannelAskBridge>
        {/* Click to content (#7604): every move is timed. */}
        <MoveTiming>{children}</MoveTiming>
      </ChannelAskBridge>
      <Toaster />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.ground },
});
