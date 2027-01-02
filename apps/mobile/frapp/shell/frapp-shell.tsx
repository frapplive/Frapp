import type { ReactNode } from "react";
import { MoveTiming } from "./move-timer";
import { StyleSheet, View } from "react-native";
import { useShapeFollow } from "../shape";
import { color } from "@repo/theme/phone";
import { BarHost } from "@repo/ui/phone/bar-host";
import { Toaster } from "@repo/ui/phone/toast";
import { useSendingRuntime } from "@/lib/chat/use-sending-runtime";
import { ChannelAskBridge } from "../ask/ask-in-channel";
import { NotSentNotice } from "../chat/not-sent-notice";
import { usePhotoNotices } from "../chat/photo-notices";
import { useRecorderToasts } from "../minutes/recorder-toasts";
import { AwayHostProvider } from "./away-host";
import { ShellBar } from "./shell-bar";

/**
 * The new Frapp's phone shell: the ground under every new screen, and the
 * one toast over all of them. The app's status marks (the connection, a
 * recording) sit in each screen's header beside its menu, and the layout
 * hands the View as bar to the provider's `over` (`StatusLayer`), which
 * also floats the marks on a screen with no header. The bar at the bottom is
 * the shell's too, one over every screen (`BarHost`, `ShellBar`).
 */
export function FrappShell({ children }: { children: ReactNode }) {
  // A corners-and-spacing pick made on another device (#6720).
  useShapeFollow();
  // "Recording again", wherever the officer is (#8045).
  useRecorderToasts();
  // A chat photo that didn't upload, whichever conversation it waits in.
  usePhotoNotices();
  // What waits in the outbox, and the photos it waits for.
  useSendingRuntime();
  return (
    <View style={styles.root}>
      {/* `@Frapp` in a channel (#7370): held once above every screen. */}
      <ChannelAskBridge>
        {/* While you were away (#8298): the whole app is being here. */}
        <AwayHostProvider>
          {/* Click to content (#7604): every move is timed. */}
          <MoveTiming>
            <BarHost draw={(bar) => <ShellBar {...bar} />}>{children}</BarHost>
          </MoveTiming>
        </AwayHostProvider>
      </ChannelAskBridge>
      <NotSentNotice />
      <Toaster />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.ground },
});
