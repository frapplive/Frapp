import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useGlobalSearchParams, usePathname, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useOpenChatTransport } from "@repo/hooks/open-chat-transport";
import { usePresidencyClaim } from "@repo/hooks/presidency-claim";
import {
  CONNECTION_DISMISS_HINT,
  CONTROL_WORDS,
  MEETING_RECORDER_COPY,
  PRESIDENCY_CLAIM_WORDS,
  RESTART_TO_UPDATE_WORDS,
  connectionIndicator,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { useIndicatorDismissal } from "@/lib/connection/use-indicator-dismissal";
import { recorderMeetingId } from "@/lib/minutes/recorder/machine";
import { recordingBarView } from "@/lib/minutes/recorder/row-view";
import { useMeetingRecorder } from "@/lib/minutes/recorder/session";
import { useRolePreview } from "@/lib/role-preview-store";
import { useRestartToUpdate } from "@/lib/updates/update-ready";
import { color, layer, opacity, radius, size, space, text } from "../theme";
import { IconButton } from "../ui/button";
import { RECORDING_MEETING_PARAM, recordingPath, SHELL_PATHS } from "./places";
import { PresidencyClaimSheet } from "./presidency-claim";
import { RolePreviewBar } from "./role-preview-bar";
import { useAccent } from "../ui/provider";
import { Symbol } from "../ui/symbol";

/**
 * Today's minutes screen, which draws the recorder's controls too: the pill
 * steps aside there as well as on the new recording screen (#7282).
 */
const MINUTES_PATH = "/minutes-details";

/**
 * What the app has to say over every new screen, as a pill at the top of
 * the window: the connection, when it is not fine, and the recording, for
 * as long as this phone records a meeting (`spec/behavior/meetings.md`
 * § Recording notice). They are the new tree's drawing of the current
 * app's two pills (`components/network-banner.tsx`,
 * `components/minutes/recording-bar.tsx`), which step aside under `/x`:
 * the same rules (`connectionIndicator`, `recordingBarView`), solid
 * floating layers in the new tokens. They take no layout, so nothing moves
 * when one comes or goes.
 *
 * The connection pill draws the short label, and a press opens the whole
 * sentence in place (a press again closes it), which is its name for a
 * screen reader: the phone's form of web's connection mark and the
 * sentence it opens (`spec/ui/resilience/connection-state.md`
 * § One indicator). It can be dismissed, by the rule today's pill reads
 * (`useIndicatorDismissal`): it comes back after 30 seconds if it still has
 * the same thing to say, and at once when it has something new. A dismissed
 * pill is unmounted, so a screen reader doesn't reach it either. The
 * recording pill has no dismiss: the notice shows for as long as it records.
 *
 * The layout mounts them in the provider's `over`, so they stay drawn, and
 * reachable by a screen reader, over an open sheet, menu or dialog, as
 * today's pills are mounted after the sheet provider (#6700).
 *
 * A press on the recording opens its recording screen (#7282,
 * `frapp/minutes/recording.tsx`), where the controls are; back returns to
 * where it was pressed. A recording held on the phone or uploading opens
 * today's minutes screen instead, which has its Delete, Cancel and Write it
 * out, until meetings' later steps rebuild them.
 *
 * This chapter needs a new President (#7517) follows the recording, while
 * the presidency is vacant and only for the officer the status read says
 * may claim it; a press opens its confirm (`PresidencyClaimSheet`). It is
 * web's shell bar (`apps/web/frapp/shell/shell-notices.tsx`): the next
 * officer needn't hold `roles:manage`, so the claim can't wait on Settings.
 *
 * Restart to update comes last, once an over-the-air update has downloaded
 * (#7103): a press restarts into it, Dismiss hides it until a newer one
 * downloads. `lib/updates/update-ready.ts` says when it is offered; today's
 * app draws the same state (`components/update-ready-pill.tsx`), in the
 * words the desktop app's sidebar says it with. Its symbol takes the
 * chapter's colour, as that control does.
 *
 * View as a role's bar leads while a preview runs (#7552,
 * `./role-preview-bar.tsx`).
 */
export function StatusPills() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const params = useGlobalSearchParams<{
    id?: string | string[];
    [RECORDING_MEETING_PARAM]?: string | string[];
  }>();
  const { state } = useMeetingRecorder();
  const connection = connectionIndicator(
    useConnection().state,
    useOpenChatTransport(),
  );
  // Which sentence is open: a new thing to say shows closed again.
  const [openFor, setOpenFor] = useState<string | null>(null);
  const said = connection?.description ?? null;
  const sentenceOpen = said !== null && openFor === said;
  const { dismissed, dismiss } = useIndicatorDismissal(said);
  const showsConnection = connection !== null && !dismissed;
  const recording = recordingBarView(state);
  const meetingId = recorderMeetingId(state);
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  // The pill steps aside where that meeting's own controls are on screen.
  const onItsScreen =
    (pathname === MINUTES_PATH && first(params.id) === meetingId) ||
    (pathname === SHELL_PATHS.recording &&
      first(params[RECORDING_MEETING_PARAM]) === meetingId);
  const showsRecording =
    recording !== null && meetingId !== null && !onItsScreen;
  const update = useRestartToUpdate();
  const accent = useAccent();
  const presidency = usePresidencyClaim();
  const [claiming, setClaiming] = useState(false);
  const previewing = useRolePreview() !== null;
  if (
    !previewing &&
    !showsConnection &&
    !showsRecording &&
    !presidency.eligible &&
    !update.shown
  ) {
    return null;
  }

  return (
    <View
      pointerEvents="box-none"
      style={[styles.overlay, { top: insets.top + space[1] }]}
    >
      {previewing ? <RolePreviewBar /> : null}
      {showsConnection ? (
        // Announced rather than merely drawn: the row is the live region,
        // so the sentence and its Dismiss are read together.
        <View
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={[
            styles.pill,
            styles.pillWithClose,
            sentenceOpen && styles.pillOpen,
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={connection.description}
            accessibilityState={{ expanded: sentenceOpen }}
            onPress={() => setOpenFor(sentenceOpen ? null : said)}
            style={({ pressed }) => [
              styles.labelPress,
              pressed && styles.pressed,
            ]}
          >
            <View
              style={[
                styles.dot,
                connection.tone === "danger" ? styles.dotBad : styles.dotWarn,
              ]}
            />
            <Text
              style={[styles.words, sentenceOpen && styles.sentence]}
              numberOfLines={sentenceOpen ? undefined : 1}
            >
              {sentenceOpen ? connection.description : connection.label}
            </Text>
          </Pressable>
          <IconButton
            symbol="close"
            label={CONTROL_WORDS.dismiss}
            hint={CONNECTION_DISMISS_HINT}
            size="base"
            onPress={dismiss}
          />
        </View>
      ) : null}
      {showsRecording ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={recording.description}
          accessibilityHint={MEETING_RECORDER_COPY.barHint}
          onPress={() =>
            // A recording held on the phone or uploading has its Delete,
            // Cancel and Write it out on today's minutes screen, which also
            // asks the Frapp Intelligence question; one under way opens the
            // new recording screen.
            state.phase === "kept" || state.phase === "uploading"
              ? router.push({
                  pathname: MINUTES_PATH,
                  params: { id: meetingId },
                })
              : router.push(recordingPath(meetingId, null))
          }
          style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
        >
          <View
            style={[
              styles.dot,
              recording.dot === "live" ? styles.dotBad : styles.dotWarn,
            ]}
          />
          <Text style={styles.words} numberOfLines={1}>
            {recording.label}
          </Text>
        </Pressable>
      ) : null}
      {presidency.eligible ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={PRESIDENCY_CLAIM_WORDS.title}
          accessibilityHint={PRESIDENCY_CLAIM_WORDS.claim}
          onPress={() => setClaiming(true)}
          style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
        >
          <View style={[styles.dot, styles.dotWarn]} />
          <Text style={styles.words} numberOfLines={1}>
            {PRESIDENCY_CLAIM_WORDS.title}
          </Text>
        </Pressable>
      ) : null}
      {claiming && presidency.eligible ? (
        <PresidencyClaimSheet
          open
          onClose={() => setClaiming(false)}
          presidency={presidency}
        />
      ) : null}
      {update.shown ? (
        <View
          accessibilityLiveRegion="polite"
          style={[styles.pill, styles.pillWithClose]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={RESTART_TO_UPDATE_WORDS.restart}
            accessibilityHint={RESTART_TO_UPDATE_WORDS.restartHint}
            onPress={update.restart}
            style={({ pressed }) => [
              styles.labelPress,
              pressed && styles.pressed,
            ]}
          >
            <Symbol name="restart" size="small" tint={accent.text} />
            <Text style={styles.words} numberOfLines={1}>
              {RESTART_TO_UPDATE_WORDS.restart}
            </Text>
          </Pressable>
          <IconButton
            symbol="close"
            label={CONTROL_WORDS.dismiss}
            hint={RESTART_TO_UPDATE_WORDS.dismissHint}
            size="base"
            onPress={update.dismiss}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    gap: space[1],
    paddingHorizontal: size.screenInset,
    zIndex: layer.toast,
    elevation: layer.toast,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    maxWidth: "100%",
    minHeight: size.controlSmall,
    paddingHorizontal: space[3],
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.float,
  },
  // The Dismiss sits at the pill's end, so the pill's padding there is its own.
  pillWithClose: { paddingRight: 0 },
  labelPress: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    flexShrink: 1,
  },
  // Open on its sentence: a rounded panel, since the words wrap.
  pillOpen: { borderRadius: radius.group, paddingVertical: space[2] },
  sentence: { flexShrink: 1 },
  pressed: { opacity: opacity.pressed },
  dot: {
    width: size.dot,
    height: size.dot,
    borderRadius: radius.full,
  },
  dotBad: { backgroundColor: color.bad },
  dotWarn: { backgroundColor: color.warn },
  words: {
    ...text("small"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
});
