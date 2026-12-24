"use client";

import {
  clearFilters,
  filterValueLabel,
  filtersOn,
  type FilterRow,
} from "@repo/hooks/filter-rows";
import { FILTER_CHIP_WORDS } from "@repo/validation";
import { Chip } from "./chip";
import { Field } from "./field";
import { Picker } from "./picker";
import { LinkButton } from "./section-header";

/**
 * A list's filters, as the Filter button and the chips under it draw
 * them. The rows themselves are `FilterRow`s from
 * `@repo/hooks/filter-rows`, built once per screen for web and the phone.
 *
 * `FilterRowsBody` is what the header's `FilterButton` opens: a row per
 * filter, its name then a `Picker` of its options (a search line past eight),
 * or two side by side for a range's From and To. A pick is the commit, as
 * every picker is.
 *
 * `ActiveFilterChips` is the line under the header while a filter is on: one
 * picked chip per filter, saying its row and its value, whose X puts it back
 * to any; and Clear all once two or more are on. With nothing on it draws
 * nothing, so nothing sits between the header and the first row at rest.
 */
export function FilterRowsBody({ filters }: { filters: readonly FilterRow[] }) {
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      {filters.map((filter) => (
        <FilterRowLine key={filter.key} filter={filter} />
      ))}
    </div>
  );
}

function FilterRowLine({ filter }: { filter: FilterRow }) {
  if (filter.ends) {
    return (
      <div
        role="group"
        aria-label={filter.label}
        className="fr:flex fr:flex-col fr:gap-2 fr:border-b fr:border-line fr:pb-3"
      >
        <span className="fr:text-label fr:text-text-muted">{filter.label}</span>
        <div className="fr:grid fr:grid-cols-2 fr:gap-2.5">
          {filter.ends.map((end) => (
            <Field key={end.key} label={end.label}>
              <FilterPicker
                filter={end}
                label={`${filter.label}, ${end.label}`}
              />
            </Field>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="fr:flex fr:items-center fr:justify-between fr:gap-4">
      <span className="fr:text-label fr:text-text-muted">{filter.label}</span>
      <FilterPicker filter={filter} label={filter.label} />
    </div>
  );
}

function FilterPicker({ filter, label }: { filter: FilterRow; label: string }) {
  return (
    <Picker
      label={label}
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
    <div
      role="group"
      aria-label={FILTER_CHIP_WORDS.group}
      className="fr:flex fr:flex-wrap fr:items-center fr:gap-1.5 fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5"
    >
      {on.map((filter) => {
        const value = filterValueLabel(filter);
        return (
          <Chip
            key={filter.key}
            onRemove={() => filter.onChange(filter.anyValue)}
            removeLabel={FILTER_CHIP_WORDS.remove(filter.label, value)}
          >
            {filter.chip ?? (
              <>
                <span className="fr:font-regular fr:text-text-muted">
                  {filter.label}
                </span>
                {value}
              </>
            )}
          </Chip>
        );
      })}
      {on.length > 1 ? (
        <LinkButton size="meta" onClick={() => clearFilters(filters)}>
          {FILTER_CHIP_WORDS.clearAll}
        </LinkButton>
      ) : null}
    </div>
  );
}
