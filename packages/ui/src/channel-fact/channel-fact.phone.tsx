import { StyleSheet, Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { channelFactLook } from "./channel-fact.look";
import type { ChannelFactProps } from "./channel-fact.model";

const ui = phoneLook(channelFactLook);

/** One row of a list of facts. */
export function ChannelFact({
  label,
  value,
  spoken,
  answer,
  children,
}: ChannelFactProps & {
  /** What a screen reader hears for `children` that only read. */
  spoken?: string;
}) {
  const said = value ?? spoken;
  const row = ui("row", { answer });
  const under = answer === "under";
  return (
    <View
      {...row}
      collapsable={false}
      accessible={said !== undefined}
      accessibilityLabel={said !== undefined ? `${label}, ${said}` : undefined}
      style={[row.style, under && styles.stacked]}
    >
      <Text {...ui("label", { answer })}>{label}</Text>
      {value !== undefined ? (
        <Text {...ui("value")}>{value}</Text>
      ) : (
        <View style={under ? styles.under : styles.beside}>{children}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stacked: { flexDirection: "column", alignItems: "stretch", gap: 0 },
  beside: { flex: 1, flexDirection: "row" },
  under: { flexDirection: "row" },
});
