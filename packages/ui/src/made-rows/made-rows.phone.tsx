import type { MadeRow } from "@repo/hooks/use-made-rows";
import { Text, View } from "react-native";
import { Glyph } from "../glyph/glyph.phone";
import { phoneLook } from "../look/phone";
import { useSays } from "../says/says.phone";
import { Spinner } from "../spinner/spinner.phone";
import { madeRowsLook } from "./made-rows.look";
import { madeRowIs, type MadeRowsProps } from "./made-rows.model";

const ui = phoneLook(madeRowsLook);

/** What a new chapter or council gets, each one ticked when it has it. */
export function MadeRows({ rows }: MadeRowsProps) {
  return (
    <View {...ui("rows")}>
      {rows.map(({ key, ...row }) => (
        <Row key={key} {...row} />
      ))}
    </View>
  );
}

function Row({ words, state, spoken }: Omit<MadeRow, "key">) {
  useSays(spoken);
  const is = madeRowIs(state);
  return (
    <View accessible accessibilityLabel={spoken} {...ui("row")}>
      {is ? (
        <View {...ui("mark", { is })}>
          {is === "done" ? (
            <Glyph name="check" tone="ink" size="small" />
          ) : null}
        </View>
      ) : (
        <Spinner />
      )}
      <Text {...ui("words", { is })}>{words}</Text>
    </View>
  );
}
