import { StyleSheet, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { type HouseInput, type HouseState } from "@repo/validation/house-layout";
import { catchUpRowWords, type CatchUpRow } from "@repo/hooks/welcome-back";
import { useWelcomeBackHouse } from "@repo/hooks/welcome-back-gate";
import {
  JOIN_WORDS,
  WELCOME_BACK_WORDS,
  type CameWithYou,
} from "@repo/validation";
import { color, house, motion, radius, space, text } from "../../theme";
import { Button } from "../../ui/button";
import { useUi } from "../../ui/provider";
import { ChapterMark } from "../../shell/chapter-mark";
import { House } from "../house";
import { JoinFrame, JoinHeading, PanelLine } from "../join/join-frame";

/**
 * The house's two beats on Welcome back: the rooms light one by one, then
 * your room lights last with its ring (`arriving`), or, back after a long
 * time, the faces who joined since are ringed (`newFaces`). Reduce Motion
 * shows the last beat still.
 */
export function useLitHouse(
  input: HouseInput | null,
  longAway: boolean,
): HouseState {
  const systemReduce = useReducedMotion();
  const reduced = useUi().reduceMotion || systemReduce;
  return useWelcomeBackHouse(
    input,
    longAway,
    reduced,
    house,
    motion.context.duration,
  );
}

/**
 * Welcome back, on the phone (Cutover 4.6, #6564; `M-Phone` 3,
 * `N-PhoneStates` "Back after 41 days"): web's `welcome-back-screen.tsx`.
 * The chapter's mark over its eyebrow and "Welcome back, Jordan.", and the
 * house in the chapter's colour filling the space between, its rooms
 * lighting and yours last with a ring. Then what came with you, said as one
 * sentence (`WELCOME_BACK_WORDS.cameWithYou`), and Continue.
 *
 * Away 30 days or more (`isLongAway`), it says how long and how many new
 * faces, the house rings them, and one card counts what was missed
 * (`catchUpRows`): Catch me up opens Announcements, Go to Messages skips.
 * It is never a front door: that shows once per person.
 */
export function WelcomeBackScreen({
  chapter,
  name,
  houseInput,
  cameWithYou,
  away,
  rows,
  pending = false,
  onContinue,
  onCatchUp,
  onSkip,
}: {
  chapter: {
    name: string;
    university: string | null;
    branding?: Record<string, unknown> | null;
  };
  /** The member's name, for "Welcome back, Jordan." */
  name: string | null;
  /** The chapter's house, or null while it is read (or refused). */
  houseInput: HouseInput | null;
  /** What came with the member, said as one sentence over Continue. */
  cameWithYou: readonly CameWithYou[];
  /** Back after a long time: days away and the faces new since. */
  away: { days: number; newFaces: number } | null;
  /** The long-away card's rows; drawn only when `away` is set. */
  rows: readonly CatchUpRow[];
  pending?: boolean;
  onContinue: () => void;
  onCatchUp: () => void;
  onSkip: () => void;
}) {
  const state = useLitHouse(houseInput, away !== null);
  const title = WELCOME_BACK_WORDS.title(name);
  const came = WELCOME_BACK_WORDS.cameWithYou(cameWithYou);
  return (
    <JoinFrame
      label={title}
      heading={
        <JoinHeading
          mark={
            <ChapterMark
              name={chapter.name}
              branding={chapter.branding ?? null}
              size="large"
            />
          }
          eyebrow={JOIN_WORDS.eyebrow(chapter.name, chapter.university)}
          title={title}
          line={
            away ? WELCOME_BACK_WORDS.awayLine(away.days, away.newFaces) : null
          }
        />
      }
      house={(width, height) =>
        houseInput ? (
          <House
            input={houseInput}
            state={state}
            chapter={chapter}
            width={width}
            height={height}
          />
        ) : (
          <House
            state="blueprint"
            chapter={chapter}
            width={width}
            height={height}
          />
        )
      }
      panel={
        away ? (
          <>
            {rows.length > 0 ? (
              <View
                accessible
                accessibilityLabel={WELCOME_BACK_WORDS.missedLabel}
                style={styles.card}
              >
                {rows.map((row) => (
                  <MissedRow key={row.kind} row={row} />
                ))}
              </View>
            ) : null}
            <Button
              wide
              variant="main"
              label={WELCOME_BACK_WORDS.catchUp}
              pending={pending}
              onPress={onCatchUp}
            />
            <Button
              wide
              variant="quiet"
              label={WELCOME_BACK_WORDS.skip}
              pending={pending}
              onPress={onSkip}
            />
          </>
        ) : (
          <>
            {came ? <PanelLine>{came}</PanelLine> : null}
            <Button
              wide
              variant="main"
              label={WELCOME_BACK_WORDS.next}
              pending={pending}
              onPress={onContinue}
            />
          </>
        )
      }
    />
  );
}

function MissedRow({ row }: { row: CatchUpRow }) {
  const [words, aside] = catchUpRowWords(row);
  return (
    <View style={styles.row} testID={`missed-${row.kind}`}>
      <Text style={styles.count}>{row.count}</Text>
      <Text style={styles.words} numberOfLines={1}>
        {words}
      </Text>
      {aside ? (
        <Text style={styles.aside} numberOfLines={1}>
          {aside}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: space[3],
    paddingVertical: space[1],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingVertical: space[2.5],
  },
  count: { ...text("title", "bold"), color: color.text, minWidth: space[5] },
  words: { ...text("label"), color: color.text, flexShrink: 0 },
  aside: {
    ...text("meta"),
    color: color.textMuted,
    flex: 1,
    textAlign: "right",
  },
});
