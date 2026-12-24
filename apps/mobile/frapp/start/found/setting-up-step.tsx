import { StyleSheet, Text, View } from "react-native";
import type { FoundFlow, FoundRow } from "@repo/hooks/use-found-flow";
import { START_WORDS } from "@repo/validation";
import { color, radius, size, space, text } from "../../theme";
import { Spinner } from "../../ui/spinner";
import { Symbol } from "../../ui/symbol";
import { Stage } from "../stage";
import { Says } from "../words";

/**
 * The chapter being made: a row for each thing it gets, ticked when it has it,
 * while the room gains something for each. There is nothing to press, and it
 * goes on by itself.
 */
export function SettingUpStep({ flow }: { flow: FoundFlow }) {
  const title = START_WORDS.settingUp(flow.name);
  return (
    <Stage step="setting-up" label={title} view={flow.house}>
      <Says title={title} />
      <View style={styles.rows}>
        {flow.rows.map(({ key, ...row }) => (
          <Row key={key} {...row} />
        ))}
      </View>
    </Stage>
  );
}

function Row({ words, state, spoken }: Omit<FoundRow, "key">) {
  return (
    <View
      accessible
      accessibilityLabel={spoken}
      accessibilityLiveRegion="polite"
      style={styles.row}
    >
      <Mark state={state} />
      <Text style={[styles.words, state === "done" && styles.wordsDone]}>
        {words}
      </Text>
    </View>
  );
}

/** Turning, ticked, or left as it was where it couldn't be read. */
function Mark({ state }: Pick<FoundRow, "state">) {
  if (state === "doing") return <Spinner />;
  return (
    <View style={[styles.mark, state === "done" ? styles.done : styles.missed]}>
      {state === "done" ? (
        <Symbol name="check" size="badge" tint={color.onMainButton} />
      ) : null}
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
