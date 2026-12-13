import { StyleSheet, Text, View } from "react-native";
import { formatTimer } from "@repo/formatting";
import { color, radius, size, space, text } from "../../theme";
import { Button } from "../../ui/button";
import { Group, Row } from "../../ui/row";
import { Switch } from "../../ui/switch";
import { Symbol } from "../../ui/symbol";
import { StudyLines } from "./study-lines";
import { STUDY_WORDS } from "./study-words";
import { usePointWords } from "@repo/hooks/use-point-words";

/**
 * A session running (not drawn: R15Profile's "Not drawn" names it). Built
 * from the boards' own parts, after how timers people already use show one
 * (Strava's recording screen, Forest, the Clock app's stopwatch): the number
 * first and large, what it is under it, then the session's two settings, and
 * End last.
 *
 * The number is credited time from the server's own watermark, never a count
 * this screen keeps (`@repo/hooks/study/session`), so a paused session simply
 * stops changing. Pausing has no button: leaving the app is the pause and
 * coming back the resume (`spec/behavior/study-sessions.md` § Anti-Distraction),
 * so the status line says which it is, as a symbol with its word, never a
 * colour alone (principle 7).
 */
export function SessionPane({
  seconds,
  zoneName,
  isPaused,
  isReportingStale,
  isEnding,
  focus,
  keepScreenOn,
  notice,
  failure,
  onToggleFocus,
  onToggleKeepScreenOn,
  onEnd,
}: {
  seconds: number;
  zoneName: string;
  isPaused: boolean;
  isReportingStale: boolean;
  isEnding: boolean;
  focus: { text: string; isBreak: boolean; hint: string | null } | null;
  keepScreenOn: boolean;
  notice: string | null;
  failure: string | null;
  onToggleFocus: () => void;
  onToggleKeepScreenOn: () => void;
  onEnd: () => void;
}) {
  const words = usePointWords();
  const clock = formatTimer(seconds);
  const state = isPaused ? STUDY_WORDS.paused : STUDY_WORDS.insideZone;
  return (
    <View style={styles.block}>
      <View style={styles.pane}>
        <Text
          style={styles.timer}
          // "1:24:36" alone doesn't say whether it is wall time or the time
          // that will be credited.
          accessibilityLabel={`${clock} ${STUDY_WORDS.credited}`}
        >
          {clock}
        </Text>
        <View
          style={styles.state}
          accessible
          accessibilityLabel={`${zoneName}, ${state}`}
        >
          <Symbol
            name={isPaused ? "waiting" : "done"}
            size="small"
            tint={isPaused ? color.warn : color.ok}
          />
          <Text style={styles.stateWords} numberOfLines={1}>
            {zoneName}
            <Text style={isPaused ? styles.warn : styles.ok}>
              {" · "}
              {state}
            </Text>
          </Text>
        </View>
        {/* Without this the clock keeps climbing while the server hears
            nothing, and the time is voided at End. The number itself is
            clamped; this is what says so. */}
        {!isPaused && isReportingStale ? (
          <Text style={styles.stale}>{STUDY_WORDS.stale(words)}</Text>
        ) : null}
      </View>
      <Group>
        <Row
          title={STUDY_WORDS.focusTimer}
          meta={focus ? focus.text : STUDY_WORDS.focusOff}
          trailing={
            <Switch
              checked={focus !== null}
              onCheckedChange={onToggleFocus}
              label={STUDY_WORDS.focusTimer}
            />
          }
        />
        <Row
          title={STUDY_WORDS.keepScreenOn}
          meta={STUDY_WORDS.keepScreenOnDetail}
          trailing={
            <Switch
              checked={keepScreenOn}
              onCheckedChange={onToggleKeepScreenOn}
              label={STUDY_WORDS.keepScreenOn}
            />
          }
        />
      </Group>
      {/* A break's own line, said when focus turns to break, for a member
          who isn't looking at the row. */}
      {focus?.hint ? (
        <Text style={styles.hint} accessibilityLiveRegion="polite">
          {focus.hint}
        </Text>
      ) : null}
      <View style={styles.foot}>
        <Button
          label={isEnding ? STUDY_WORDS.ending : STUDY_WORDS.end}
          accessibilityLabel={STUDY_WORDS.end}
          pending={isEnding}
          onPress={onEnd}
        />
        <StudyLines notice={notice} failure={failure} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space[3] },
  pane: {
    alignItems: "center",
    gap: space[1],
    marginHorizontal: size.screenInset,
    paddingVertical: space[5],
    paddingHorizontal: size.controlInset,
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
  },
  timer: {
    ...text("timer"),
    // Fixed-width digits, so the seconds don't shuffle every tick.
    fontVariant: ["tabular-nums"],
    color: color.text,
  },
  state: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
  stateWords: { ...text("label", "semibold"), color: color.text },
  ok: { color: color.ok },
  warn: { color: color.warn },
  stale: { ...text("meta"), color: color.warn, textAlign: "center" },
  hint: {
    ...text("meta"),
    color: color.ok,
    paddingHorizontal: size.screenInset,
  },
  foot: {
    gap: space[2],
    alignItems: "flex-start",
    paddingHorizontal: size.screenInset,
  },
});
