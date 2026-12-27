import { Text, type TextStyle, View } from "react-native";
import { useNarrowPhone } from "@repo/theme/phone";
import { phoneLook } from "../look/phone";
import { factLook } from "./fact.look";
import { splitAtSign, type FactProps } from "./fact.model";

const ui = phoneLook(factLook);

/** One fact about a person. What a press does is the caller's. */
export function Fact({
  label,
  value = "",
  is = "known",
  place = "box",
  mark,
  end,
  control,
  around = (drawn) => drawn,
  selectable = false,
}: FactProps & {
  /** Words a hold can copy. */
  selectable?: boolean;
}) {
  const size = useNarrowPhone() ? "small" : undefined;
  const drawn = ui("value", { value: is });
  // The break is a character of its own here, which a copy would take along.
  const split = selectable ? null : splitAtSign(value);
  return (
    <View {...ui("frame", { place })}>
      <Text {...ui("label", { size })} numberOfLines={2}>
        {label}
      </Text>
      <View {...ui("beside")}>
        {control ??
          around(
            <Text
              {...drawn}
              style={[drawn.style, FIGURES]}
              numberOfLines={2}
              selectable={selectable}
            >
              {split ? split.join("\u200b") : value}
            </Text>,
          )}
        {mark}
      </View>
      {end}
    </View>
  );
}

/** Long words give way to what is after them, and numbers line up. */
const FIGURES: TextStyle = { flexShrink: 1, fontVariant: ["tabular-nums"] };
