import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  ASK_COPY,
  askReadRowSpoken,
  askReadRows,
  askThinkingLine,
  type AskStepKind,
  type AskThinkingTurn,
  type AskWorkStep,
} from "@repo/validation";
import { color, opacity, space, text } from "@repo/theme/phone";
import { Symbol, type SymbolName } from "../ui/symbol";
import { touchReach } from "../ui/touch";
import { usePointWords } from "@repo/hooks/use-point-words";

/**
 * One symbol per kind of read, the phone's names for web's
 * (`frapp/ask/ask-steps.tsx`).
 */
const KIND_SYMBOLS: Record<AskStepKind, SymbolName> = {
  chat: "chat",
  channels: "channel",
  records: "search",
  document: "document",
  minutes: "minutes",
  events: "calendar",
  attendance: "attendance",
  people: "people",
  tasks: "task",
  points: "points",
  dues: "billing",
  hours: "hours",
  backwork: "study",
  help: "help",
  other: "more",
};

/** The line is drawn one line tall and answers a touch across 44. */
const LINE_REACH = touchReach(space[6]);

/**
 * What Frapp is doing, as one small grey line above the answer (R11Answer,
 * R6AskSteps3; Paul 2026-11-29: "just make it a carrot above and say,
 * thought for X seconds"). Web's `frapp/ask/ask-steps.tsx` mirrored:
 * "Thinking" while it works, then how long it thought, with a caret that
 * opens one short row per kind of thing it read (`askReadRows`). The line
 * is one line tall from the moment the question is sent, and only its words
 * change, so nothing under it moves.
 */
export function AskSteps({
  turn,
}: {
  turn: AskThinkingTurn & { steps?: readonly AskWorkStep[] | undefined };
}) {
  const pointWords = usePointWords();
  const [open, setOpen] = useState(false);
  const line = askThinkingLine(turn);
  if (!line) return null;
  const rows = askReadRows(turn.steps ?? [], pointWords);
  const words = (
    <>
      {line.thinking ? (
        // Still, not turning: the new look has no looping motion.
        <Symbol name="thinking" size="small" tint={color.textMuted} />
      ) : null}
      <Text style={styles.words} numberOfLines={1}>
        {line.words}
      </Text>
    </>
  );
  return (
    <View style={styles.wrap}>
      {rows.length === 0 ? (
        <View style={styles.line}>{words}</View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${line.words}. ${open ? ASK_COPY.steps_hide : ASK_COPY.steps_show}`}
          accessibilityState={{ expanded: open }}
          hitSlop={LINE_REACH}
          onPress={() => setOpen((was) => !was)}
          style={({ pressed }) => [styles.line, pressed && styles.pressed]}
        >
          {words}
          <View style={open ? styles.caretOpen : undefined}>
            <Symbol name="expand" size="small" tint={color.textMuted} />
          </View>
        </Pressable>
      )}
      {open && rows.length > 0 ? (
        <View style={styles.rows}>
          {rows.map((row) => (
            <View
              key={row.kind}
              accessible
              accessibilityLabel={askReadRowSpoken(row)}
              style={styles.row}
            >
              <Symbol
                name={KIND_SYMBOLS[row.kind]}
                size="small"
                tint={color.textMuted}
              />
              <Text
                style={[
                  styles.rowTitle,
                  { color: row.failed ? color.textMuted : color.text },
                ]}
              >
                {row.title}
              </Text>
              {row.detail ? (
                <Text style={styles.rowDetail} numberOfLines={1}>
                  {row.detail}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space[1] },
  line: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: space[1.5],
    height: space[6],
    maxWidth: "100%",
  },
  pressed: { opacity: opacity.pressed },
  words: { flexShrink: 1, ...text("meta"), color: color.textMuted },
  caretOpen: { transform: [{ rotate: "180deg" }] },
  rows: {
    marginLeft: space[1.5],
    paddingLeft: space[3.5],
    paddingVertical: space[0.5],
    borderLeftWidth: 1,
    borderLeftColor: color.lineStrong,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: space[7],
  },
  rowTitle: { flexShrink: 0, ...text("label", "semibold") },
  rowDetail: { flexShrink: 1, ...text("meta"), color: color.textMuted },
});
