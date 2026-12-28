"use client";

import { clearFilters } from "@repo/hooks/filter-rows";
import { FILTER_CHIP_WORDS } from "@repo/validation";
import { Chip } from "../chip/chip.web";
import { LinkButton } from "../link-button/link-button.web";
import {
  activeFilterChips,
  type ActiveFilterChipsProps,
} from "./active-filter-chips.model";

/**
 * The line over a list while a filter is on: a chip for each, and Clear all
 * once two or more are. With nothing on it draws nothing, so nothing sits
 * between the header and the first row at rest.
 */
export function ActiveFilterChips({ filters }: ActiveFilterChipsProps) {
  const chips = activeFilterChips(filters);
  if (chips.length === 0) return null;
  return (
    <div
      role="group"
      aria-label={FILTER_CHIP_WORDS.group}
      className="fr:flex fr:flex-wrap fr:items-center fr:gap-1.5 fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5"
    >
      {chips.map(({ key, ...chip }) => (
        <Chip key={key} {...chip} />
      ))}
      {chips.length > 1 ? (
        <LinkButton
          label={FILTER_CHIP_WORDS.clearAll}
          size="meta"
          onClick={() => clearFilters(filters)}
        />
      ) : null}
    </div>
  );
}
