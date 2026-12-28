import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  FIND_TIME_CARD_WORDS,
  type FindTimeRow,
} from "@repo/chat-core/find-time-card";
import { color, size, space } from "@repo/theme/phone";
import { AnswerMark } from "../answer-mark/answer-mark.phone";
import { emojiText } from "../emoji/emoji.phone";
import { selectionHaptic } from "../haptics/haptics.phone";
import { LinkButton } from "../link-button/link-button.phone";
import { phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { ProgressBar } from "../progress/progress.phone";
import { Symbol } from "../symbol/symbol.phone";
import { touchReach } from "../touch/touch.phone";
import { timeAnswersLook } from "./time-answers.look";
import {
  ANSWER_COLUMNS,
  TIME_TRACKS,
  timeBar,
  timePicks,
  type TimeAnswersProps,
} from "./time-answers.model";

const ui = phoneLook(timeAnswersLook);
/** Past this the three headings would run into each other. */
const HEADING_MAX_SCALE = 1.2;
/** The gap between two answers, shared out as reach so none is dead. */
const ANSWER_REACH = touchReach(size.controlSmall, { sideways: space[1] });

/**
 * Times to meet, each with how many said what, a bar of it, and Yes, If needed
 * and No beside it. A tap on a time shows who said what.
 */
export function TimeAnswers({ facts, rows, foot, ...asks }: TimeAnswersProps) {
  return (
    <View>
      <View {...ui("head")}>
        <Text {...ui("facts")}>{facts}</Text>
        {/* Each button says its own answer to a screen reader. */}
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          {...ui("answers")}
        >
          {ANSWER_COLUMNS.map(({ answer, label }) => (
            <View key={answer} {...ui("heading")}>
              <View style={styles.spill}>
                <Text
                  {...ui("headingWords")}
                  numberOfLines={1}
                  maxFontSizeMultiplier={HEADING_MAX_SCALE}
                >
                  {label}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </View>
      <View {...ui("all")}>
        {rows.map((row, at) => (
          <Time key={row.id} row={row} at={at} {...asks} />
        ))}
      </View>
      <View {...ui("foot")}>
        <Text {...ui("footWords")}>{foot}</Text>
      </View>
    </View>
  );
}

function Time({
  row,
  at,
  canAnswer,
  onAnswer,
  saidOf,
  onMake,
}: Pick<TimeAnswersProps, "canAnswer" | "onAnswer" | "saidOf" | "onMake"> & {
  row: FindTimeRow;
  at: number;
}) {
  const [open, setOpen] = useState(false);
  const pressedOf = (part: "time" | "answer", pressed: boolean) =>
    ui(part, { press: pressed ? "fill" : undefined });
  return (
    <View {...ui("row", timePicks(at))}>
      <View {...ui("line")}>
        <Pressable
          {...pressedOf("time", false)}
          {...pressTag(TIME_TRACKS.time)}
          accessibilityRole="button"
          accessibilityLabel={`${row.label}, ${row.counts}`}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen(!open)}
          style={({ pressed }) => [
            pressedOf("time", pressed).style,
            styles.time,
          ]}
        >
          <Text {...ui("day")}>{row.day}</Text>
          {/* The chevron is on this line, so "Wednesday, December 30" fits. */}
          <View style={styles.counts}>
            <Text {...ui("counts")} style={[ui("counts").style, styles.gives]}>
              <Text {...ui("clock")}>{row.time}</Text> · {row.counts}
            </Text>
            <Symbol
              name={open ? "collapse" : "expand"}
              size="small"
              tint={color.textFaint}
            />
          </View>
          <View {...ui("bar")}>
            <ProgressBar {...timeBar(row)} />
          </View>
        </Pressable>
        <View {...ui("answers")}>
          {ANSWER_COLUMNS.map(({ answer }) => (
            <Pressable
              key={answer}
              {...pressedOf("answer", false)}
              {...pressTag(TIME_TRACKS.answer)}
              accessibilityRole="button"
              accessibilityLabel={FIND_TIME_CARD_WORDS.answerFor(
                answer,
                row.label,
              )}
              accessibilityState={{
                selected: row.mine === answer,
                disabled: !canAnswer,
              }}
              disabled={!canAnswer}
              hitSlop={ANSWER_REACH}
              onPress={() => {
                selectionHaptic();
                onAnswer(row.id, answer);
              }}
              style={({ pressed }) => pressedOf("answer", pressed).style}
            >
              <AnswerMark
                answer={answer}
                held={row.mine === answer}
                off={!canAnswer}
              />
            </Pressable>
          ))}
        </View>
      </View>
      {open ? (
        <View {...ui("said")}>
          {saidOf(row.id).map(({ label, names }) => (
            <Text key={label} {...ui("names")}>
              <Text {...ui("lead")}>{label}:</Text> {emojiText(names, "meta")}
            </Text>
          ))}
          {row.makeLabel ? (
            <View {...ui("make")}>
              <LinkButton
                size="meta"
                track={TIME_TRACKS.make}
                label={row.makeLabel}
                onPress={() => onMake(row.id)}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  spill: { marginHorizontal: -space[3], alignItems: "center" },
  time: { marginLeft: -space[2] },
  counts: { flexDirection: "row", alignItems: "center", gap: space[1] },
  gives: { flexShrink: 1 },
});
