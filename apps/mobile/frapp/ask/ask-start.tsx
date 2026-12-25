import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { AskOpeningMode } from "@repo/hooks";
import {
  ASK_STARTER,
  askDayLine,
  askGreeting,
  type AskSuggestion,
} from "@repo/validation";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { pressTag } from "../ui/press-name";
import { Symbol } from "../ui/symbol";
import { AskQuestionBubble } from "./ask-answer";

/**
 * The day and a greeting by name, a little above the middle (R11Start,
 * R10New). Web's `AskGreeting` mirrored. Read once, so it doesn't change
 * under the member's eyes. No paragraph about how it works (Paul,
 * 2026-11-17).
 */
function AskGreeting({
  displayName,
  hidden = false,
}: {
  displayName: string | null;
  /** Holds its place unseen while the first-open record is read. */
  hidden?: boolean;
}) {
  const [now] = useState(() => new Date());
  return (
    <View
      style={[styles.greeting, hidden && styles.hidden]}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
    >
      <Text style={styles.day}>{askDayLine(now)}</Text>
      <Text style={styles.hello}>{askGreeting(now, displayName)}</Text>
    </View>
  );
}

/** Things this member could ask right now, a row each: here and in the bar. */
export function AskSuggestions({
  suggestions,
  onPick,
}: {
  suggestions: readonly AskSuggestion[];
  onPick: (suggestion: AskSuggestion) => void;
}) {
  if (suggestions.length === 0) return null;
  return (
    <View>
      {suggestions.map((suggestion, index) => (
        <Pressable
          key={suggestion.text}
          {...pressTag("Ask suggestion")}
          accessibilityRole="button"
          accessibilityLabel={suggestion.text}
          onPress={() => onPick(suggestion)}
          style={({ pressed }) => [
            styles.suggestion,
            index > 0 && styles.suggestionRule,
            pressed && styles.suggestionPressed,
          ]}
        >
          <Text style={styles.suggestionWords}>{suggestion.text}</Text>
          <Symbol name="open" size="small" tint={color.textMuted} />
        </Pressable>
      ))}
    </View>
  );
}

/**
 * Before a thread's first question (R11Start): the greeting, then up to four
 * things this member could ask right now, read from their own account
 * (`useAskSuggestions`). The field is at the screen's foot, where it stays
 * once the thread has turns. A tapped suggestion is sent as one, never as
 * words the member typed.
 *
 * On a member's first open on this phone the greeting is an exchange that
 * already happened instead: "What can you do?" and Frapp's answer, our copy
 * and never sent (`useAskStarter`).
 */
export function AskStart({
  displayName,
  mode,
  onStarterShown,
  canAct,
  suggestions,
  onPick,
}: {
  displayName: string | null;
  mode: AskOpeningMode;
  /** The starter is on screen: the record may now say it was seen. */
  onStarterShown: () => void;
  canAct: boolean;
  suggestions: readonly AskSuggestion[];
  onPick: (suggestion: AskSuggestion) => void;
}) {
  const starter = mode === "starter";
  useEffect(() => {
    if (starter) onStarterShown();
  }, [starter, canAct, onStarterShown]);
  return (
    <View style={styles.start}>
      {starter ? (
        <View style={styles.starter}>
          <Text style={styles.starterHello}>
            {ASK_STARTER.hello(displayName)}
          </Text>
          <AskQuestionBubble>{ASK_STARTER.question}</AskQuestionBubble>
          <Text style={styles.answer}>{ASK_STARTER.answer}</Text>
          {canAct ? (
            <Text style={styles.answer}>{ASK_STARTER.answer_act}</Text>
          ) : null}
          <Text style={styles.answer}>{ASK_STARTER.channel}</Text>
        </View>
      ) : (
        <AskGreeting displayName={displayName} hidden={mode === "deciding"} />
      )}
      <AskSuggestions suggestions={suggestions} onPick={onPick} />
    </View>
  );
}

const styles = StyleSheet.create({
  start: { gap: space[5] },
  greeting: { alignItems: "center", gap: space[1], paddingTop: space[12] },
  hidden: { opacity: 0 },
  day: { ...text("meta"), color: color.textMuted, textAlign: "center" },
  hello: { ...text("displaySmall"), color: color.text, textAlign: "center" },
  starter: { gap: space[3], paddingTop: space[6] },
  starterHello: {
    ...text("displaySmall"),
    color: color.text,
    textAlign: "center",
  },
  answer: { ...text("body"), color: color.text },
  suggestion: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.rowCompact,
    paddingHorizontal: space[2],
    paddingVertical: space[2.5],
    borderRadius: radius.tile,
  },
  suggestionRule: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
  suggestionPressed: { backgroundColor: color.fillActive },
  suggestionWords: { flex: 1, ...text("label"), color: color.textMuted },
});
