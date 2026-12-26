import { useState } from "react";
import {
  clearFilters,
  filterValueLabel,
  filtersOn,
  type FilterRow,
} from "@repo/hooks/filter-rows";
import { CONTROL_WORDS } from "@repo/validation";
import { PickerList } from "./picker";
import { Group, Row, RowValue } from "./row";
import { Sheet } from "./sheet";

/** A page's or a list's filters. */
export type PageFilter = {
  /** In order, a sort among them (`isSort`). */
  rows: readonly FilterRow[];
  /** How many the list now holds, beside the way out: "12 of 41". */
  fact?: string;
};

/** A row that is picked: a filter, or one end of a range. */
type Pick = { row: FilterRow; label: string };

/** Each filter as a row; a range (`ends`) as its From and its To. */
const picksOf = (rows: readonly FilterRow[]): Pick[] =>
  rows.flatMap(
    (row) =>
      row.ends?.map((end) => ({
        row: end,
        label: `${row.label}, ${end.label.toLowerCase()}`,
      })) ?? [{ row, label: row.label }],
  );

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
  const picks = picksOf(filter.rows);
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
              label={`${label}, ${filterValueLabel(row)}`}
              track={`Filter: ${row.key}`}
              trailing={<RowValue>{filterValueLabel(row)}</RowValue>}
              onOpen={() => setPicking(row.key)}
            />
          ))}
        </Group>
      )}
    </Sheet>
  );
}
