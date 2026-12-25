import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  COUNCIL_EVENT_WORDS as WORDS,
  councilCount,
  type CouncilEventStanding,
} from "@repo/hooks/council-events";
import { color, size, space, text } from "@repo/theme/phone";
import { ProgressBar } from "../ui/progress";
import { StatusSymbol } from "../ui/status-symbol";

/** A council event's name, when and where, at the top of its screen. */
export function EventHead({
  name,
  when,
  facts,
  children,
}: {
  name: string;
  when: string;
  facts: string | null;
  children?: ReactNode;
}) {
  return (
    <View style={styles.head}>
      <Text accessibilityRole="header" style={styles.name}>
        {name}
      </Text>
      <Text style={styles.when}>{when}</Text>
      {facts ? <Text style={styles.facts}>{facts}</Text> : null}
      {children}
    </View>
  );
}

/** The screen's one figure, with its bar while there is something to fill. */
export function Headline({
  words,
  share = null,
  fill,
}: {
  words: string;
  share?: number | null;
  fill?: string;
}) {
  return (
    <View style={styles.headline}>
      <Text style={styles.figure}>{words}</Text>
      {share === null ? null : <ProgressBar share={share} fill={fill} />}
    </View>
  );
}

/** How many of what was asked, and its symbol once it is Full or Short. */
export function CouncilCount({
  count,
  standing,
}: {
  count: { needed: number; here: number };
  standing: CouncilEventStanding | null;
}) {
  return (
    <View style={styles.count}>
      <Text
        style={[styles.countWords, standing === "full" && styles.countFull]}
      >
        {councilCount(count)}
      </Text>
      {standing === "full" ? (
        <StatusSymbol status="done" word={WORDS.full} />
      ) : standing === "short" ? (
        <StatusSymbol status="waiting" word={WORDS.short} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { gap: space[1], paddingHorizontal: size.screenInset },
  name: { ...text("displaySmall"), color: color.text },
  when: { ...text("body", "semibold"), color: color.text },
  facts: { ...text("label"), color: color.textMuted },
  headline: { gap: space[2], paddingHorizontal: size.screenInset },
  figure: {
    ...text("title"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
  count: { flexDirection: "row", alignItems: "center", gap: space[2] },
  countWords: {
    ...text("label"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
  countFull: { color: color.textMuted },
});
