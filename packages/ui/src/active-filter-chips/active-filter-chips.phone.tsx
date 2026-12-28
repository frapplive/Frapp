import { clearFilters } from "@repo/hooks/filter-rows";
import { size, space } from "@repo/theme/phone";
import { FILTER_CHIP_WORDS } from "@repo/validation";
import { StyleSheet, View } from "react-native";
import { Chip } from "../chip/chip.phone";
import { useOwnInset } from "../edge/edge.phone";
import { LinkButton } from "../link-button/link-button.phone";
import {
  activeFilterChips,
  type ActiveFilterChipsProps,
} from "./active-filter-chips.model";

/**
 * The line under a list's head while a filter is on: a chip for each, and Clear
 * all once two or more are. With nothing on it draws nothing. It stands at the
 * screen's inset by itself, as a group does. What picks them is `FilterSheet`.
 */
export function ActiveFilterChips({ filters }: ActiveFilterChipsProps) {
  const inset = useOwnInset(size.screenInset);
  const chips = activeFilterChips(filters);
  if (chips.length === 0) return null;
  return (
    <View
      accessibilityRole="none"
      accessibilityLabel={FILTER_CHIP_WORDS.group}
      style={[styles.chips, { paddingHorizontal: inset }]}
    >
      {chips.map(({ key, ...chip }) => (
        <Chip key={key} {...chip} />
      ))}
      {chips.length > 1 ? (
        <LinkButton
          size="meta"
          label={FILTER_CHIP_WORDS.clearAll}
          onPress={() => clearFilters(filters)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[1.5],
  },
});
