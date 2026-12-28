import { useState } from "react";
import { filtersOn } from "@repo/hooks/filter-rows";
import { CONTROL_WORDS, filterButtonLabel } from "@repo/validation";
import { Button } from "@repo/ui/phone/button";
import { FilterSheet, type PageFilter } from "@repo/ui/phone/filters";

/**
 * The Filter button in a row of controls inside a page (#8315): a page's own
 * filters are in its view's list (`ViewWord`). With filters on it wears the
 * chapter's color and says how many, so nobody has to remember what they
 * picked.
 */
export function FilterButton({ filter }: { filter: PageFilter }) {
  const [open, setOpen] = useState(false);
  const count = filtersOn(filter.rows).length;
  return (
    <>
      <Button
        variant={count > 0 ? "quietOn" : "quiet"}
        symbol="filter"
        label={CONTROL_WORDS.filter}
        count={count > 0 ? count : undefined}
        says={filterButtonLabel(count)}
        onPress={() => setOpen(true)}
      />
      <FilterSheet filter={filter} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
