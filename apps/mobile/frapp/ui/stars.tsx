import { StyleSheet, Text, View } from "react-native";
import { RUSH_RATING_MAX } from "@repo/validation";
import { color, space, text } from "@repo/theme/phone";
import { Symbol } from "./symbol";

/**
 * A rating to read, never to press: its stars, then the average in figures
 * and how many ratings it is from. The stars are a drawing; the figures say
 * it. Web's `ui/stars.tsx` draws the same two.
 */
export function Stars({
  lit,
  average,
  count,
  label,
}: {
  /** How many of the five are lit (`rushRatingStars`). */
  lit: number;
  /** "4.5". */
  average: string;
  /** "14 ratings". */
  count?: string;
  /** The rating in words, for a screen reader: "Rated 4.5 of 5". */
  label: string;
}) {
  return (
    <View
      accessible
      accessibilityLabel={count ? `${label}, ${count}` : label}
      style={styles.stars}
    >
      <View style={styles.row}>
        {Array.from({ length: RUSH_RATING_MAX }, (_, at) => (
          <Symbol
            key={at}
            name="starred"
            size="small"
            tint={at < lit ? color.text : color.textOff}
          />
        ))}
      </View>
      <Text style={styles.average}>{average}</Text>
      {count ? <Text style={styles.ratings}>{count}</Text> : null}
    </View>
  );
}

/** A rating in a list: one star and its average. */
export function StarFigure({
  average,
  label,
}: {
  /** "4.5". */
  average: string;
  /** The rating in words, for a screen reader. */
  label: string;
}) {
  return (
    <View accessible accessibilityLabel={label} style={styles.figure}>
      <Symbol name="starred" size="small" tint={color.textMuted} />
      <Text style={styles.figureWords}>{average}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stars: { flexDirection: "row", alignItems: "center", gap: space[2] },
  row: { flexDirection: "row", gap: space[0.5] },
  average: { ...text("body", "bold"), color: color.text },
  ratings: { ...text("body"), color: color.textMuted },
  figure: { flexDirection: "row", alignItems: "center", gap: space[1] },
  figureWords: {
    ...text("meta"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
});
