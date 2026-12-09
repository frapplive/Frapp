import { StyleSheet, Text, View } from "react-native";
import {
  clearFilters,
  filterValueLabel,
  filtersOn,
  type FilterRow,
} from "@repo/hooks/filter-rows";
import { FILTER_CHIP_WORDS } from "@repo/validation";
import { color, space, text } from "../theme";
import { Chip } from "./chip";
import { Picker } from "./picker";
import { LinkButton } from "./section-header";

/**
 * A list's filters on the phone, as web's `ui/active-filter-chips.tsx` draws
 * them (rulebook § 9, "Filtering a list"), for a screen whose filters are
 * `FilterRow`s from `@repo/hooks/filter-rows` (Backwork's, 3C12, #7304).
 *
 * `FilterRowsBody` is what the `FilterButton`'s sheet holds: a row per
 * filter, its name then a `Picker` of its options. A pick is the commit.
 *
 * `ActiveFilterChips` is the line under the field while a filter is on: one
 * picked chip per filter, saying its row and its value, whose X puts it
 * back to any; and Clear all once two or more are on. With nothing on it
 * draws nothing.
 */
export function FilterRowsBody({ filters }: { filters: readonly FilterRow[] }) {
  return (
    <View style={styles.rows}>
      {filters.map((filter) => (
        <View key={filter.key} style={styles.row}>
          <Text style={styles.label}>{filter.label}</Text>
          <Picker
            label={filter.label}
            value={filter.value}
            onChange={filter.onChange}
            options={filter.options.map((option) => ({
              value: option.value,
              label: option.label,
            }))}
            says={(option) =>
              filter.options.find((o) => o.value === option.value)?.short ??
              option.label
            }
          />
        </View>
      ))}
    </View>
  );
}

export function ActiveFilterChips({
  filters,
}: {
  filters: readonly FilterRow[];
}) {
  const on = filtersOn(filters);
  if (on.length === 0) return null;
  return (
    <View
      accessibilityRole="none"
      accessibilityLabel={FILTER_CHIP_WORDS.group}
      style={styles.chips}
    >
      {on.map((filter) => {
        const value = filterValueLabel(filter);
        return (
          <Chip
            key={filter.key}
            label={`${filter.label}: ${value}`}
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
  rows: { gap: space[2], paddingBottom: space[4] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[4],
  },
  label: { ...text("label"), color: color.textMuted },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[1.5],
  },
});
