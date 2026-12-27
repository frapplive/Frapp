import { StyleSheet, Text, View } from "react-native";
import type { MadeRow } from "@repo/hooks/use-made-rows";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { useSays } from "@repo/ui/phone/says";
import { Spinner } from "@repo/ui/phone/spinner";
import { Glyph } from "@repo/ui/phone/glyph";

/** What a new chapter or council gets, each one ticked when it has it. */
export function MadeRows({ rows }: { rows: readonly MadeRow[] }) {
  return (
    <View style={styles.rows}>
      {rows.map(({ key, ...row }) => (
        <Row key={key} {...row} />
      ))}
    </View>
  );
}

function Row({ words, state, spoken }: Omit<MadeRow, "key">) {
  useSays(spoken);
  return (
    <View accessible accessibilityLabel={spoken} style={styles.row}>
      <Mark state={state} />
      <Text style={[styles.words, state === "done" && styles.wordsDone]}>
        {words}
      </Text>
    </View>
  );
}

/** Turning, ticked, or left as it was where it couldn't be read. */
function Mark({ state }: Pick<MadeRow, "state">) {
  if (state === "doing") return <Spinner />;
  return (
    <View style={[styles.mark, state === "done" ? styles.done : styles.missed]}>
      {state === "done" ? <Glyph name="check" tone="ink" size="small" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  rows: { alignSelf: "center", gap: space[2.5], paddingBottom: space[2] },
  row: { flexDirection: "row", alignItems: "center", gap: space[2.5] },
  // A long name takes a second line rather than the row's end.
  words: { ...text("body"), flexShrink: 1, color: color.textFaint },
  wordsDone: { color: color.text },
  mark: {
    width: size.icon,
    height: size.icon,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  done: { backgroundColor: color.houseGold },
  missed: { borderWidth: space[0.5], borderColor: color.textOff },
});
