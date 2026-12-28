import {
  type FilterRow,
  filtersOn,
  filterValueLabel,
} from "@repo/hooks/filter-rows";
import { FILTER_CHIP_WORDS } from "@repo/validation";

/** What a list's filters are, for the line that says which are on. */
export type ActiveFilterChipsProps = { filters: readonly FilterRow[] };

/** A chip for each filter that is on, whose cross puts it back to any. */
export const activeFilterChips = (filters: readonly FilterRow[]) =>
  filtersOn(filters).map((filter) => {
    const value = filterValueLabel(filter);
    return {
      key: filter.key,
      about: filter.chip ? undefined : filter.label,
      label: filter.chip ?? value,
      removeLabel: FILTER_CHIP_WORDS.remove(filter.label, value),
      onRemove: () => filter.onChange(filter.anyValue),
    };
  });
