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
  size,
  space,
  text,
} from "@repo/theme/phone";
import { type as typeRole } from "@repo/theme/tokens";
import { DROP_QUIET_INK, DROP_QUIET_MARK } from "./on-wash";
import { dropParts } from "./drop-foot";
import { pressTag } from "@repo/ui/phone/press-name";
import { Symbol } from "@repo/ui/phone/symbol";
import { touchReach } from "@repo/ui/phone/touch";

/** The mic answers a touch across 44, as the plus does. */
const CONTROL_REACH = touchReach(anatomy.control, { width: anatomy.control });
/** A line of small words (Open Settings) answers one too. */
const LINE_REACH = touchReach(typeRole.small.lineHeight);
/** A quiet bar is a dot; a voiced one grows from it to most of a control. */
const BAR_FLOOR = space[1];
const BAR_SPAN = anatomy.control - space[3];

/**
 * Dictation on the phone: the chat composer's (#7628) and Ask's field's
 * (#5276), one set of controls for both, in the bar (`DropFoot`). The words
 * are `lib/dictation/dictation-words.ts`; the hook behind both is
 * `lib/dictation/use-field-dictation.ts`.
 *
 * - {@link DictationMic}: starts it.
 * - {@link DictationHeard}: over the row while dictation listens (what was
 *   written, then the words as the recogniser has them, newest kept in view)
 *   or while Frapp tidies them (the new words, quieter).
 * - {@link DictationLevel}: the voice as a moving line, and the clock, in the
 *   words' place, as Claude's phone app draws it (Paul, 2026-12-14).
 * - {@link DictationStop}: stops listening and keeps the words to fix.
 * - {@link DictationOver}: over the box once a try is over: why it ended
 *   short, with Open Settings where the microphone is off.
 *
 * The heard line reads the live values itself (`useDictationLive`), so a
 * level sample redraws it and nothing else.
 */
export function DictationHeard({
  live,
  before,
  after = "",
  tidying,
}: {
  live: DictationLive;
  /** What the field holds before and after the cursor: the words go between. */
  before: string;
  after?: string;
  tidying: boolean;
}) {
  const { words } = useDictationLive(live);
  const heard = words.trim();
  const written = before.trimEnd();
  const rest = after.trimStart();
  return (
    <View
      testID="composer-heard"
      style={[dropParts.line, styles.heard]}
      accessibilityLiveRegion="polite"
      accessibilityLabel={
        tidying ? DICTATION_COPY.tidying : DICTATION_COPY.listening
      }
    >
      <Text
        numberOfLines={anatomy.maxLines}
        // The newest words stay in view as the box fills.
        ellipsizeMode="head"
        style={styles.words}
      >
        {written}
        {written && heard ? " " : ""}
        <Text style={tidying || !heard ? styles.wordsWaiting : undefined}>
          {heard || (written || rest ? "" : `${DICTATION_COPY.listening}…`)}
        </Text>
        {rest && (written || heard) ? " " : ""}
        {rest}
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
export function DictationStop({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      {...pressTag(DICTATION_COPY.stop)}
      testID="composer-stop"
      accessibilityRole="button"
      accessibilityLabel={DICTATION_COPY.stop}
      onPress={onPress}
      style={({ pressed }) => [styles.stop, pressed && styles.held]}
    >
      <View style={styles.stopMark} />
    </Pressable>
  );
}

/** Starts dictation: at the end of the words' well, while it is empty. */
export function DictationMic({
  testID,
  onPress,
}: {
  testID: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      {...pressTag(DICTATION_COPY.dictate)}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={DICTATION_COPY.dictate}
      hitSlop={CONTROL_REACH}
      onPress={onPress}
      style={({ pressed }) => [styles.mic, pressed && styles.held]}
    >
      <Symbol name={anatomy.glyph.mic} tint={color.textMuted} />
    </Pressable>
  );
}

export function DictationOver({
  notice,
  fullText,
  onDismiss,
}: {
  notice: DictationNotice | null;
  /** What `full` says: the message is full, or one go is. */
  fullText: string;
  onDismiss: () => void;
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
    </View>
  );
}

const styles = StyleSheet.create({
  heard: { marginBottom: space[3] },
  words: { ...text(anatomy.field), color: color.text },
  // On the composer's glass: muted, not faint (#8087).
  wordsWaiting: { color: DROP_QUIET_INK },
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
  barQuiet: { height: space[0.5], backgroundColor: DROP_QUIET_MARK },
  stop: {
    width: size.barControl,
    height: size.barControl,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.fillControl,
    marginRight: anatomy.stopApart,
  },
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
  mic: {
    width: anatomy.control,
    height: anatomy.control,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  held: { backgroundColor: color.fillActive },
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
});
