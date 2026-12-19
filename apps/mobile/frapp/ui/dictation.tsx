import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { formatTimer } from "@repo/formatting";
import { DICTATION_COPY } from "@/lib/dictation/dictation-words";
import {
  DICTATION_LEVEL_SAMPLES,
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
import { COMPOSER_QUIET_INK, COMPOSER_QUIET_MARK } from "./on-wash";
import { Symbol } from "./symbol";
import { touchReach } from "./touch";

/** A control in the box answers a touch across 44, as the plus does. */
const CONTROL_REACH = touchReach(anatomy.control, { width: anatomy.control });
/** A line of small words (Open Settings, Original) answers one too. */
const LINE_REACH = touchReach(typeRole.small.lineHeight);
/** A quiet bar is a dot; a voiced one grows from it to most of a control. */
const BAR_FLOOR = space[1];
const BAR_SPAN = anatomy.control - space[3];

/**
 * Dictation on the phone: the chat composer's (#7628) and Ask's field's
 * (#5276), one set of controls for both. First built for the composer from today's app's
 * behaviour (`components/dictation/dictation-controls.tsx`, #5772), drawn
 * in the new look from the composer's anatomy. The words are
 * `lib/dictation/dictation-words.ts`, shared with today's controls; the
 * hook behind both is `lib/dictation/use-field-dictation.ts`.
 *
 * - {@link DictationHeard}: the box's words row while dictation listens
 *   (what was written, then the words as the recogniser has them, newest
 *   kept in view) or while Frapp tidies them (the new words, faint).
 * - {@link DictationLevel}: the voice as a moving line, and the clock, under
 *   the words, as Claude's phone app draws it (Paul, 2026-12-14).
 * - {@link DictationStop}: stops listening and keeps the words to fix.
 * - {@link DictationOver}: over the box once a try is over: why it ended
 *   short, with Open Settings where the microphone is off, or the Original
 *   chip that puts back exactly what was said.
 *
 * The heard line reads the live values itself (`useDictationLive`), so a
 * level sample redraws it and nothing else.
 */
export function DictationHeard({
  live,
  before,
  tidying,
  fit = "composer",
}: {
  live: DictationLive;
  /** What the field held when dictation began: the words join it. */
  before: string;
  tidying: boolean;
  /**
   * Where it sits: the composer's glass, or a `WriteBox` (Ask's field),
   * which pads its own words and writes them in body type.
   */
  fit?: "composer" | "box";
}) {
  const { words } = useDictationLive(live);
  const heard = words.trim();
  const written = before.trimEnd();
  return (
    <View
      testID="composer-heard"
      style={[styles.heard, fit === "box" && styles.heardInBox]}
      accessibilityLiveRegion="polite"
      accessibilityLabel={
        tidying ? DICTATION_COPY.tidying : DICTATION_COPY.listening
      }
    >
      <Text
        numberOfLines={anatomy.maxLines}
        // The newest words stay in view as the box fills.
        ellipsizeMode="head"
        style={[styles.words, fit === "box" && styles.wordsInBox]}
      >
        {written}
        {written && heard ? " " : ""}
        <Text style={tidying || !heard ? styles.wordsWaiting : undefined}>
          {heard || (written ? "" : `${DICTATION_COPY.listening}…`)}
        </Text>
      </Text>
    </View>
  );
}

/**
 * The voice as it comes, newest at the end and silence before it, and the
 * clock: the line Claude's phone app draws between its X and its Stop.
 * Reads the live values itself, so a level sample redraws it alone.
 */
export function DictationLevel({ live }: { live: DictationLive }) {
  const { levels, seconds } = useDictationLive(live);
  const bars = [
    ...Array<number>(Math.max(0, DICTATION_LEVEL_SAMPLES - levels.length)).fill(
      0,
    ),
    ...levels,
  ];
  return (
    <View
      testID="composer-level"
      style={styles.level}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <View style={styles.wave}>
        {bars.map((level, index) => (
          <View
            // A bar is a slot in the line, not an item: its index is its identity.
            key={index}
            style={[
              styles.bar,
              level > 0
                ? { height: BAR_FLOOR + Math.round(level * BAR_SPAN) }
                : styles.barQuiet,
            ]}
          />
        ))}
      </View>
      <Text style={styles.clock}>{formatTimer(seconds)}</Text>
    </View>
  );
}

/** Stops listening and keeps the words in the field to fix. */
export function DictationStop({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID="composer-stop"
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={CONTROL_REACH}
      onPress={onPress}
      style={({ pressed }) => [
        styles.control,
        styles.stop,
        pressed && styles.controlHeld,
      ]}
    >
      <View style={styles.stopMark} />
    </Pressable>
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
    justifyContent: "center",
    minHeight: anatomy.control,
    paddingHorizontal: anatomy.fieldStart - anatomy.inset,
  },
  heardInBox: { flex: 0, paddingHorizontal: 0, paddingVertical: space[1.5] },
  words: { ...text(anatomy.field), color: color.text },
  wordsInBox: text("body"),
  // On the composer's glass: muted, not faint (#8087).
  wordsWaiting: { color: COMPOSER_QUIET_INK },
  level: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    height: anatomy.control,
  },
  wave: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space[0.5],
    overflow: "hidden",
  },
  bar: {
    width: space[0.5],
    borderRadius: radius.full,
    backgroundColor: color.text,
  },
  barQuiet: { height: space[0.5], backgroundColor: COMPOSER_QUIET_MARK },
  stop: { backgroundColor: color.fillActive, marginRight: anatomy.stopApart },
  stopMark: {
    width: anatomy.stopMark,
    height: anatomy.stopMark,
    borderRadius: radius.bar,
    backgroundColor: color.text,
  },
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
