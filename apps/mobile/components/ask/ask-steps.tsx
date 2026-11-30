import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import type { SignetTokens } from "@repo/theme/signet";
import {
  ASK_COPY,
  askReadRowSpoken,
  askReadRows,
  askThinkingLine,
  type AskThinkingTurn,
  type AskWorkStep,
} from "@repo/validation";
import { DisclosureGlyph } from "@/components/control-glyphs";
import { fontFamilyFor, typeRole, useFrappTheme } from "@/lib/theme";
import { AskStepGlyph } from "./ask-step-glyphs";

const RING = 13;

/** The working mark: a small gold ring that turns, or holds still half gold with Reduce Motion. */
function ThinkingRing() {
  const { tokens } = useFrappTheme();
  const reduceMotion = useReducedMotion();
  const turn = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    turn.set(
      withRepeat(
        withTiming(1, { duration: 900, easing: Easing.linear }),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(turn);
  }, [turn, reduceMotion]);
  const spin = useAnimatedStyle(() => ({
    transform: [{ rotate: `${turn.get() * 360}deg` }],
  }));
  return (
    <Animated.View
      style={[
        {
          width: RING,
          height: RING,
          borderRadius: RING / 2,
          borderWidth: 2,
          borderColor: tokens.color.gold.askBorder,
          borderTopColor: tokens.color.gold.askText,
          ...(reduceMotion
            ? { borderRightColor: tokens.color.gold.askText }
            : {}),
        },
        spin,
      ]}
    />
  );
}

/**
 * Ask's working state as one small grey line above the answer (#6287, Paul
 * 2026-11-29: "just make it a carrot above and say, thought for X seconds";
 * web's `ask-steps.tsx` draws the same, `spec/ui/design-system/components.md`
 * §11). While Frapp works it reads "Thinking" beside a turning ring; once the
 * answer or card begins it says how long it thought. Its caret opens one
 * short row per kind of thing read (`askReadRows`) and closes them again.
 *
 * Nothing moves under the reader: the line is one line tall from the moment
 * the question is sent, and only its words change.
 */
export function AskSteps({
  turn,
}: {
  turn: AskThinkingTurn & { steps?: readonly AskWorkStep[] | undefined };
}) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const [open, setOpen] = useState(false);
  const line = askThinkingLine(turn);
  if (!line) return null;
  const rows = askReadRows(turn.steps ?? []);
  const words = (
    <>
      {line.thinking ? <ThinkingRing /> : null}
      <Text style={styles.lineText} numberOfLines={1}>
        {line.words}
      </Text>
    </>
  );
  return (
    <View style={styles.wrap}>
      {rows.length === 0 ? (
        <View style={styles.line} accessible accessibilityLabel={line.words}>
          {words}
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={line.words}
          accessibilityHint={open ? ASK_COPY.steps_hide : ASK_COPY.steps_show}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((was) => !was)}
          // A finger gets a 44pt target without the line growing taller.
          hitSlop={{ top: 10, bottom: 10, left: 4, right: 8 }}
          style={({ pressed }) => [
            styles.line,
            pressed ? styles.pressed : null,
          ]}
        >
          {words}
          <DisclosureGlyph
            direction={open ? "up" : "down"}
            color={tokens.color.text.muted}
            size={13}
          />
        </Pressable>
      )}
      {open && rows.length > 0 ? (
        <View style={styles.rows}>
          {rows.map((row) => (
            <View
              key={row.kind}
              style={styles.row}
              accessible
              accessibilityLabel={askReadRowSpoken(row)}
            >
              <AskStepGlyph
                kind={row.kind}
                size={15}
                color={tokens.color.text.muted}
              />
              <Text
                style={[styles.title, row.failed ? styles.quiet : null]}
                numberOfLines={1}
              >
                {row.title}
              </Text>
              {row.detail ? (
                <Text style={styles.detail} numberOfLines={1}>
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

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    wrap: {
      gap: 4,
    },
    line: {
      alignSelf: "flex-start",
      maxWidth: "100%",
      height: 24,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    pressed: {
      opacity: 0.6,
    },
    lineText: {
      ...typeRole(tokens.typography.role.caption),
      fontFamily: fontFamilyFor(400),
      color: tokens.color.text.muted,
      flexShrink: 1,
    },
    rows: {
      marginLeft: 5,
      marginBottom: 2,
      paddingLeft: 14,
      borderLeftWidth: StyleSheet.hairlineWidth,
      borderLeftColor: tokens.color.border.input,
    },
    row: {
      height: 27,
      flexDirection: "row",
      alignItems: "center",
      gap: 9,
    },
    title: {
      ...typeRole(tokens.typography.role.label),
      fontFamily: fontFamilyFor(600),
      color: tokens.color.text.foreground,
      flexShrink: 0,
    },
    quiet: {
      color: tokens.color.text.muted,
    },
    detail: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.muted,
      flexShrink: 1,
    },
  });
}
