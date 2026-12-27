import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { AskOpeningMode } from "@repo/hooks";
import { askSuggestionSymbol } from "@repo/hooks/ask-symbols";
import { ASK_STARTER, askGreeting, type AskSuggestion } from "@repo/validation";
import { color, radius, space, text } from "@repo/theme/phone";
import { Crest } from "@repo/ui/phone/crest";
import { pressTag } from "@repo/ui/phone/press-name";
import { Symbol } from "@repo/ui/phone/symbol";
import { AskQuestionBubble } from "./ask-answer";

/**
 * Frapp's crest and a greeting by name, in the middle of the screen. Read
 * once, so it doesn't change under the member's eyes. No paragraph about how
 * it works (Paul, 2026-11-17).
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
      <Crest size="large" light />
      <Text accessibilityRole="header" style={styles.hello}>
        {askGreeting(now, displayName)}
      </Text>
    </View>
  );
}

/** One of them, a line tall. */
export const ASK_SUGGESTION = space[12];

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
      {suggestions.map((suggestion) => (
        <Pressable
          key={suggestion.text}
          {...pressTag("Ask suggestion")}
          accessibilityRole="button"
          accessibilityLabel={suggestion.text}
          onPress={() => onPick(suggestion)}
          style={({ pressed }) => [
            styles.suggestion,
            pressed && styles.suggestionPressed,
          ]}
        >
          <Symbol
            name={askSuggestionSymbol(suggestion)}
            tint={color.houseGold}
          />
          <Text style={styles.suggestionWords}>{suggestion.text}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * Before a thread's first question: the greeting, then up to four things this
 * member could ask right now, read from their own account
 * (`useAskSuggestions`), over the field at the screen's foot, where it stays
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
    <View style={styles.page}>
      {starter ? (
        <View style={styles.starter}>
          <Text style={styles.hello}>{ASK_STARTER.hello(displayName)}</Text>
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
  page: { flexGrow: 1, gap: space[5] },
  greeting: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: space[4.5],
  },
  hidden: { opacity: 0 },
  hello: {
    ...text("display", "regular"),
    color: color.text,
    textAlign: "center",
  },
  starter: { flexGrow: 1, gap: space[3], paddingTop: space[6] },
  answer: { ...text("answer"), color: color.text },
  suggestion: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3.5],
    minHeight: ASK_SUGGESTION,
    paddingHorizontal: space[2],
    paddingVertical: space[2.5],
    borderRadius: radius.tile,
  },
  suggestionPressed: { backgroundColor: color.fillActive },
  suggestionWords: { flex: 1, ...text("bodyLarge"), color: color.text },
});
