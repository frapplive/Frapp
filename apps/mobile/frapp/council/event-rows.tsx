import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  COUNCIL_EVENT_WORDS as WORDS,
  councilCount,
  type CouncilEventStanding,
} from "@repo/hooks/council-events";
import { color, size, space, text } from "@repo/theme/phone";
import { ProgressBar } from "@repo/ui/phone/progress";
import { StatusSymbol } from "@repo/ui/phone/word-mark";

/** When and where a council event is, under its name. */
export function EventHead({
  when,
  facts,
  children,
}: {
  when: string;
  facts: string | null;
  children?: ReactNode;
}) {
  return (
    <View style={styles.head}>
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
  late,
}: {
  words: string;
  share?: number | null;
  /** Short of what was asked, with the event near. */
  late?: boolean;
}) {
  return (
    <View style={styles.headline}>
      <Text style={styles.figure}>{words}</Text>
      {share === null ? null : (
        <ProgressBar share={share} tone={late ? "late" : undefined} />
      )}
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
