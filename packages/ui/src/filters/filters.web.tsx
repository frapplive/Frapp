"use client";

import type { FilterRow } from "@repo/hooks/filter-rows";
import { Field } from "../field/field.web";
import { Picker } from "../picker/picker.web";
import { type FilterPick, filterPicks } from "./filters.model";

/**
 * A list's filters, as the header's `FilterButton` opens them: a row for each,
 * its name then a `Picker` of its options, or two side by side for a range's
 * From and To. A pick is the commit, as every picker's is. The rows are
 * `FilterRow`s, built once per screen for web and the phone (whose
 * `FilterSheet` this is on web).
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
  const picks = filterPicks(filter);
  if (filter.ends) {
    return (
      <div
        role="group"
        aria-label={filter.label}
        className="fr:flex fr:flex-col fr:gap-2 fr:border-b fr:border-line fr:pb-3"
      >
        <span className="fr:text-label fr:text-text-muted">{filter.label}</span>
        <div className="fr:grid fr:grid-cols-2 fr:gap-2.5">
          {picks.map((pick) => (
            <Field key={pick.row.key} label={pick.row.label}>
              <FilterPicker {...pick} />
            </Field>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="fr:flex fr:items-center fr:justify-between fr:gap-4">
      <span className="fr:text-label fr:text-text-muted">{filter.label}</span>
      {picks.map((pick) => (
        <FilterPicker key={pick.row.key} {...pick} />
      ))}
    </div>
  );
}

function FilterPicker({ row, label }: FilterPick) {
  return (
    <Picker
      label={label}
      value={row.value}
      onChange={row.onChange}
      options={row.options.map(({ value, label }) => ({ value, label }))}
      says={(option) =>
        row.options.find(({ value }) => value === option.value)?.short ??
        option.label
      }
    />
  );
}
