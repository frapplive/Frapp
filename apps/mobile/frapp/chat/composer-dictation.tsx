import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { formatTimer } from "@repo/formatting";
import { DICTATION_COPY } from "@/lib/dictation/dictation-words";
import {
  useDictationLive,
  type DictationLive,
  type DictationNotice,
} from "@/lib/dictation/use-dictation";
import {
  color,
  composerAnatomy as anatomy,
  radius,
  sendCorner,
  space,
  text,
} from "../theme";
import { type as typeRole } from "@repo/theme/tokens";
import { Symbol } from "../ui/symbol";
import { touchReach } from "../ui/touch";

/** A control in the box answers a touch across 44, as the plus does. */
const CONTROL_REACH = touchReach(anatomy.control, { width: anatomy.control });
/** A line of small words (Open Settings, Original) answers one too. */
const LINE_REACH = touchReach(typeRole.small.lineHeight);

/**
 * Dictation in the new tree's composer on the phone (#7628): today's app's
 * behaviour (`components/dictation/dictation-controls.tsx`, #5772), drawn
 * in the new look from the composer's anatomy. The words are
 * `lib/dictation/dictation-words.ts`, shared with today's controls; the
 * hook behind both is `lib/dictation/use-field-dictation.ts`.
 *
 * - {@link DictationHeard}: the box's `heard` part while dictation
 *   listens (the words as the recogniser has them, newest kept in view, and
 *   the clock) or while Frapp tidies them (the words, faint).
 * - {@link DictationOver}: over the box once a try is over: why it ended
 *   short, with Open Settings where the microphone is off, or the Original
 *   chip that puts back exactly what was said.
 *
 * The heard line reads the live values itself (`useDictationLive`), so a
 * level sample redraws it and nothing else.
 */
export function DictationHeard({
  live,
  tidying,
}: {
  live: DictationLive;
  tidying: boolean;
}) {
  const { words, seconds } = useDictationLive(live);
  const heard = words.trim();
  return (
    <View
      testID="composer-heard"
      style={styles.heard}
      accessibilityLiveRegion="polite"
      accessibilityLabel={
        tidying ? DICTATION_COPY.tidying : DICTATION_COPY.listening
      }
    >
      <Text
        numberOfLines={1}
        // The newest words stay in view as the line fills.
        ellipsizeMode="head"
        style={[styles.words, (tidying || !heard) && styles.wordsWaiting]}
      >
        {heard || `${DICTATION_COPY.listening}…`}
      </Text>
      {tidying ? null : (
        <Text style={styles.clock}>{formatTimer(seconds)}</Text>
      )}
    </View>
  );
}

/** A round control in the box, a control across, in the muted glyph colour. */
export function DictationControl({
  testID,
  label,
  glyph,
  onPress,
  off = null,
}: {
  testID: string;
  label: string;
  glyph: "mic" | "close" | "camera";
  onPress: () => void;
  /** Why it is greyed, read with it; a press still says it. */
  off?: string | null;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={off ?? undefined}
      accessibilityState={{ disabled: off !== null }}
      hitSlop={CONTROL_REACH}
      onPress={onPress}
      style={({ pressed }) => [
        styles.control,
        pressed && off === null && styles.controlHeld,
      ]}
    >
      <Symbol
        name={glyph}
        tint={off === null ? color.textMuted : color.textOff}
      />
    </Pressable>
  );
}

export function DictationOver({
  notice,
  fullText,
  onDismiss,
  original,
  onOriginal,
}: {
  notice: DictationNotice | null;
  /** What `full` says: the message is full, or one go is. */
  fullText: string;
  onDismiss: () => void;
  /** Whether the Original chip shows. */
  original: boolean;
  onOriginal: () => void;
}) {
  return (
    <View testID="composer-dictated" style={styles.over}>
      {notice !== null ? (
        <View style={styles.notice} accessibilityLiveRegion="polite">
          <Text style={styles.noticeText}>
            {notice === "full" ? fullText : DICTATION_COPY.notice[notice]}
          </Text>
          {notice === "denied" ? (
            <Pressable
              accessibilityRole="link"
              hitSlop={LINE_REACH}
              onPress={() => {
                onDismiss();
                void Linking.openSettings().catch(() => undefined);
              }}
            >
              <Text style={styles.noticeAction}>
                {DICTATION_COPY.openSettings}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {original ? (
        <Pressable
          testID="composer-original"
          accessibilityRole="button"
          accessibilityLabel={DICTATION_COPY.original}
          accessibilityHint={DICTATION_COPY.originalHint}
          hitSlop={LINE_REACH}
          onPress={onOriginal}
          style={({ pressed }) => [styles.chip, pressed && styles.controlHeld]}
        >
          <Text style={styles.chipText}>{DICTATION_COPY.original}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  heard: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: anatomy.control,
  },
  words: { flex: 1, ...text(anatomy.field), color: color.text },
  wordsWaiting: { color: color.textFaint },
  clock: {
    ...text("meta"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
  control: {
    width: anatomy.control,
    height: anatomy.control,
    borderRadius: sendCorner(anatomy.control),
    alignItems: "center",
    justifyContent: "center",
  },
  controlHeld: { backgroundColor: color.fillActive },
  over: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[2],
  },
  notice: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  noticeText: { ...text("small"), color: color.textMuted },
  noticeAction: {
    ...text("small", "semibold"),
    color: color.text,
    textDecorationLine: "underline",
  },
  chip: {
    marginLeft: "auto",
    paddingHorizontal: space[3],
    paddingVertical: space[1],
    borderRadius: radius.control,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.fieldEdge,
  },
  chipText: { ...text("meta"), color: color.textMuted },
});
