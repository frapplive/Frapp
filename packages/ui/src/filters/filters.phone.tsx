import { useState } from "react";
import {
  clearFilters,
  filterValueLabel,
  filtersOn,
} from "@repo/hooks/filter-rows";
import { CONTROL_WORDS } from "@repo/validation";
import { PickerList } from "../picker/picker.phone";
import { Group } from "../group/group.phone";
import { Row } from "../row/row.phone";
import { Sheet } from "../sheet/sheet.phone";
import { filterPicks, type PageFilter } from "./filters.model";

export type { PageFilter } from "./filters.model";

/**
 * The filters, where web opens a popover: a row for each with what it is set
 * to, and a pressed row's choices in the rows' place. A pick comes back to
 * the rows and takes effect at once, so there is no Apply; with any on, Clear
 * is at the foot. A lone filter is its choices, with no rows before them.
 */
export function FilterSheet({
  filter,
  open,
  onClose,
}: {
  filter: PageFilter;
  open: boolean;
  onClose: () => void;
}) {
  const [picking, setPicking] = useState<string | null>(null);
  const picks = filter.rows.flatMap(filterPicks);
  const lone = picks.length === 1;
  const picked = lone ? picks[0] : picks.find(({ row }) => row.key === picking);
  const back = () => setPicking(null);
  const close = () => {
    back();
    onClose();
  };
  const on = filtersOn(filter.rows).length > 0;
  return (
    <Sheet
      track="filter-sheet: title"
      open={open}
      onClose={close}
      title={picked?.label ?? CONTROL_WORDS.filter}
      onStepBack={picked && !lone ? back : undefined}
      // A list of choices scrolls by itself.
      scrolls={picked === undefined}
      edge={picked ? "flush" : "inset"}
      fact={picked ? undefined : filter.fact}
      aside={
        on && !picked
          ? {
              label: CONTROL_WORDS.clear,
              track: "Clear filters",
              onPress: () => clearFilters(filter.rows),
            }
          : undefined
      }
    >
      {picked ? (
        <PickerList
          key={picked.row.key}
          label={picked.label}
          value={picked.row.value}
          options={picked.row.options.map(({ value, label }) => ({
            value,
            label,
          }))}
          onPick={(next) => {
            if (lone) close();
            else back();
            if (next !== picked.row.value) picked.row.onChange(next);
          }}
        />
      ) : (
        <Group>
          {picks.map(({ row, label }) => (
            <Row
              key={row.key}
              size="base"
              title={label}
              track={`Filter: ${row.key}`}
              value={filterValueLabel(row)}
              onOpen={() => setPicking(row.key)}
            />
          ))}
        </Group>
      )}
    </Sheet>
  );
}
