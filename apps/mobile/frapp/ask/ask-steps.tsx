import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ASK_STEP_SYMBOLS } from "@repo/hooks/ask-symbols";
import { usePointWords } from "@repo/hooks/use-point-words";
import {
  ASK_COPY,
  askReadRows,
  askThinkingLine,
  type AskThinkingTurn,
  type AskWorkStep,
} from "@repo/validation";
import { color, opacity, space, text } from "@repo/theme/phone";
import { ReadStep } from "@repo/ui/phone/turn";
import { Symbol } from "@repo/ui/phone/symbol";
import { touchReach } from "@repo/ui/phone/touch";
import { ThinkingCrest } from "./ask-light";

/** The line is drawn one line tall and answers a touch across 44. */
const LINE_REACH = touchReach(space[7]);

/**
 * What Frapp is doing, over its answer: in its gold beside its crest while it
 * works, what it is reading by name, then how long it thought (Paul,
 * 2026-11-29: "just make it a carrot above and say, thought for X seconds").
 * The caret opens one step per kind of thing it read (`askReadRows`). The line
 * is one height from the moment the question is sent, so nothing under it
 * moves. Web's `frapp/ask/ask-steps.tsx` mirrored.
 */
export function AskSteps({
  turn,
}: {
  turn: AskThinkingTurn & { steps?: readonly AskWorkStep[] | undefined };
}) {
  const pointWords = usePointWords();
  const [open, setOpen] = useState(false);
  const line = askThinkingLine(turn, pointWords);
  if (!line) return null;
  if (line.thinking) {
    return (
      <View style={styles.line}>
        <ThinkingCrest />
        <Text style={[styles.words, styles.doing]} numberOfLines={1}>
          {line.words}
        </Text>
      </View>
    );
  }
  const rows = askReadRows(turn.steps ?? [], pointWords);
  const thought = (
    <Text style={styles.words} numberOfLines={1}>
      {line.words}
    </Text>
  );
  if (rows.length === 0) return <View style={styles.line}>{thought}</View>;
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${line.words}. ${open ? ASK_COPY.steps_hide : ASK_COPY.steps_show}`}
        accessibilityState={{ expanded: open }}
        hitSlop={LINE_REACH}
        onPress={() => setOpen((was) => !was)}
        style={({ pressed }) => [
          styles.line,
          styles.thought,
          pressed && styles.pressed,
        ]}
      >
        {thought}
        <Symbol
          name={open ? "collapse" : "expand"}
          size="small"
          tint={color.textMuted}
        />
      </Pressable>
      {open ? (
        <View style={styles.steps}>
          {rows.map((row, index) => (
            <View key={row.kind} accessible accessibilityLabel={row.words}>
              <ReadStep
                icon={
                  <Symbol
                    name={ASK_STEP_SYMBOLS[row.kind]}
                    size="small"
                    tint={color.textMuted}
                  />
                }
                words={row.words}
                failed={row.failed}
                last={index === rows.length - 1}
              />
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: space[2.5],
    height: space[7],
    maxWidth: "100%",
  },
  thought: { gap: space[1] },
  pressed: { opacity: opacity.pressed },
  words: { flexShrink: 1, ...text("body"), color: color.textMuted },
  doing: { ...text("bodyLarge", "medium"), color: color.houseGold },
  steps: { paddingTop: space[2] },
});
