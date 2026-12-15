import { Pressable, StyleSheet, Text, View } from "react-native";
import { usePathname } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useOpenChatTransport } from "@repo/hooks/open-chat-transport";
import { SignetTokens } from "@repo/theme/signet";
import {
  CONTROL_WORDS,
  RESTART_TO_UPDATE_WORDS,
  connectionIndicator,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { recordingBarView } from "@/lib/minutes/recorder/row-view";
import { useMeetingRecorder } from "@/lib/minutes/recorder/session";
import { typeRole, useFrappTheme } from "@/lib/theme";
import { useRestartToUpdate } from "@/lib/updates/update-ready";
import { CloseGlyph, RetryGlyph } from "@/components/control-glyphs";
import { IconButton } from "@/components/icon-button";
import { isNewFrappPath } from "@/components/new-frapp-row";

/**
 * Restart to update: once an over-the-air update has downloaded, a pill at
 * the top of the window offers to restart into it now (#7103;
 * `lib/updates/update-ready.ts` has when, and why it is safe). A press
 * restarts behind the launch screen; Dismiss hides it until a newer update
 * downloads, and the update runs on the next launch anyway.
 *
 * It floats like the connection and recording pills (`network-banner.tsx`,
 * `minutes/recording-bar.tsx`) and takes no layout, so nothing moves when
 * it comes or goes. It waits while either of those has something to say,
 * however that one is drawn (dismissed, opened on its sentence, stepped
 * aside on its own minutes): the update runs on the next launch anyway, and
 * one slot at the top can't overlap or leave a gap. The new Frapp draws all
 * three as status marks beside its headers' menus
 * (`frapp/shell/status-marks.tsx`), from the same state.
 */
const PILL_HEIGHT = 32;

export function UpdateReadyPill() {
  const { tokens } = useFrappTheme();
  const insets = useSafeAreaInsets();
  const styles = createStyles(tokens);
  const pathname = usePathname();
  const { shown, restart, dismiss } = useRestartToUpdate();
  const connection = connectionIndicator(
    useConnection().state,
    useOpenChatTransport(),
  );
  const recording = recordingBarView(useMeetingRecorder().state);

  if (!shown || isNewFrappPath(pathname)) return null;
  if (connection !== null || recording !== null) return null;

  return (
    <View
      style={[styles.overlay, { top: insets.top + tokens.spacing.xs }]}
      pointerEvents="box-none"
    >
      <View style={styles.pill} accessibilityLiveRegion="polite">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={RESTART_TO_UPDATE_WORDS.restart}
          accessibilityHint={RESTART_TO_UPDATE_WORDS.restartHint}
          onPress={restart}
          style={({ pressed }) => [
            styles.labelPress,
            pressed ? styles.pressed : null,
          ]}
        >
          <RetryGlyph color={tokens.color.text.foreground} />
          <Text style={styles.text} numberOfLines={1}>
            {RESTART_TO_UPDATE_WORDS.restart}
          </Text>
        </Pressable>
        <IconButton
          label={CONTROL_WORDS.dismiss}
          hint={RESTART_TO_UPDATE_WORDS.dismissHint}
          onPress={dismiss}
        >
          <CloseGlyph color={tokens.color.text.mutedForeground} />
        </IconButton>
      </View>
    </View>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    overlay: {
      position: "absolute",
      left: 0,
      right: 0,
      alignItems: "center",
      paddingHorizontal: tokens.spacing.lg,
      // Over every screen, as the connection and recording pills are.
      zIndex: 1000,
      elevation: 1000,
    },
    pill: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.sm,
      maxWidth: "100%",
      minHeight: PILL_HEIGHT,
      paddingLeft: tokens.spacing.md,
      paddingRight: tokens.spacing.sm,
      borderRadius: PILL_HEIGHT / 2,
      borderWidth: 1,
      borderColor: tokens.color.border.input,
      backgroundColor: tokens.color.surface.popover,
    },
    labelPress: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.sm,
      flexShrink: 1,
      paddingVertical: tokens.spacing.xs,
    },
    pressed: {
      opacity: 0.7,
    },
    text: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.foreground,
    },
  });
}
