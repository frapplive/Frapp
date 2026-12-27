import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { wide } from "../look/share";
import { tallyLook } from "./tally.look";
import type { TallyProps, TallyTileProps } from "./tally.model";

const ui = phoneLook(tallyLook);

/** Your number, and what stands beside it. */
export function Tally({ color, figure, unit, name, line, spoken }: TallyProps) {
  return (
    <View {...ui("frame")} accessible accessibilityLabel={spoken}>
      <View {...ui("stub", { color })}>
        <Text {...ui("figure")} numberOfLines={1}>
          {figure}
        </Text>
        <Text {...ui("unit")}>{unit}</Text>
      </View>
      <View {...ui("rest", { color })}>
        <Text {...ui("name")}>{name}</Text>
        {line ? <Text {...ui("line")}>{line}</Text> : null}
      </View>
    </View>
  );
}

/** One of two numbers side by side. */
export function TallyTile({
  color,
  figure,
  says,
  share,
  spoken,
}: TallyTileProps) {
  const done = ui("done", { color });
  return (
    <View {...ui("tile")} accessible accessibilityLabel={spoken}>
      <View {...ui("top", { color })}>
        <Text {...ui("count")} numberOfLines={1}>
          {figure}
        </Text>
      </View>
      <View {...ui("under", { color })}>
        <Text {...ui("says")}>{says}</Text>
        {share == null ? null : (
          <View {...ui("bar")}>
            <View {...done} style={[done.style, { width: wide(share) }]} />
          </View>
        )}
      </View>
    </View>
  );
}
