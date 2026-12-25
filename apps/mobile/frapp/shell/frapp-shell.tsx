import type { ReactNode } from "react";
import { MoveTiming } from "./move-timer";
import { StyleSheet, View } from "react-native";
import { useShapeFollow } from "../shape";
import { color } from "@repo/theme/phone";
import { Toaster } from "../ui/toast";
import { ChannelAskBridge } from "../ask/ask-in-channel";
import { usePhotoNotices } from "../chat/photo-notices";
import { useRecorderToasts } from "../minutes/recorder-toasts";
import { AwayHostProvider } from "./away-host";

/**
 * The new Frapp's phone shell: the ground under every new screen, and the
 * one toast over all of them. The app's status marks (the connection, a
 * recording) sit in each screen's header beside its menu, and the layout
 * hands the View as bar to the provider's `over` (`StatusLayer`), which
 * also floats the marks on a screen with no header. The tab bar is the tab navigator's own (`ShellTabBar`), so a
 * pushed screen covers it and its foot is its own action bar's.
 */
export function FrappShell({ children }: { children: ReactNode }) {
  // A corners-and-spacing pick made on another device (#6720).
  useShapeFollow();
  // "Recording again", wherever the officer is (#8045).
  useRecorderToasts();
  // A chat photo that didn't upload, whichever conversation it waits in.
  usePhotoNotices();
  return (
    <View style={styles.root}>
      {/* `@Frapp` in a channel (#7370): held once above every screen. */}
      <ChannelAskBridge>
        {/* While you were away (#8298): the whole app is being here. */}
        <AwayHostProvider>
          {/* Click to content (#7604): every move is timed. */}
          <MoveTiming>{children}</MoveTiming>
        </AwayHostProvider>
      </ChannelAskBridge>
      <Toaster />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.ground },
});
