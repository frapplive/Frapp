import { StyleSheet, View } from "react-native";
import {
  clearFilters,
  filterValueLabel,
  filtersOn,
  type FilterRow,
} from "@repo/hooks/filter-rows";
import { FILTER_CHIP_WORDS } from "@repo/validation";
import { size, space } from "@repo/theme/phone";
import { Chip } from "@repo/ui/phone/chip";
import { useOwnInset } from "@repo/ui/phone/edge";
import { LinkButton } from "@repo/ui/phone/link-button";

/**
 * The line under a list's head while a filter is on, as web's
 * `ui/active-filter-chips.tsx` draws it: one picked chip per filter, saying
 * its row and its value, whose X puts it back to any; and Clear all once two
 * or more are on. With nothing on it draws nothing. It stands at the screen's
 * inset by itself, as a group does. What picks them is
 * `FilterSheet`.
 */
export function ActiveFilterChips({
  filters,
}: {
  filters: readonly FilterRow[];
}) {
  const inset = useOwnInset(size.screenInset);
  const on = filtersOn(filters);
  if (on.length === 0) return null;
  return (
    <View
      accessibilityRole="none"
      accessibilityLabel={FILTER_CHIP_WORDS.group}
      style={[styles.chips, { paddingHorizontal: inset }]}
    >
      {on.map((filter) => {
        const value = filterValueLabel(filter);
        return (
          <Chip
            key={filter.key}
            about={filter.chip ? undefined : filter.label}
            label={filter.chip ?? value}
            onRemove={() => filter.onChange(filter.anyValue)}
            removeLabel={FILTER_CHIP_WORDS.remove(filter.label, value)}
          />
        );
      })}
      {on.length > 1 ? (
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
