import { type ReactNode, useState } from "react";
import { StyleSheet, View } from "react-native";
import { CONTROL_WORDS, filterButtonLabel } from "@repo/validation";
import { space } from "@repo/theme/phone";
import { Button } from "./button";
import { Sheet } from "./sheet";

/** A page's or a list's filters. */
export type PageFilter = {
  /** How many are on. */
  count: number;
  /** The sheet's head, when a page names its filters: "Shown on Calendar". */
  title?: string;
  /** Rows of `Choice`, `Picker` and `Chip`. */
  rows: ReactNode;
};

/**
 * The filters in a sheet, where web opens a popover. It has no Apply: each
 * takes effect as it is set, and Done closes it.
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
  return (
    <Sheet
      track="filter-button: title"
      open={open}
      onClose={onClose}
      title={filter.title ?? CONTROL_WORDS.filter}
    >
      <View style={styles.filters}>{filter.rows}</View>
    </Sheet>
  );
}

/**
 * The Filter button in a row of controls inside a page (#8315): a page's own
 * filters are in its view's list (`ViewWord`). With filters on it wears the
 * chapter's color and says how many, so nobody has to remember what they
 * picked.
 */
export function FilterButton({
  count = 0,
  children,
}: {
  count?: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const on = count > 0;
  return (
    <>
      <Button
        variant={on ? "quietOn" : "quiet"}
        symbol="filter"
        label={CONTROL_WORDS.filter}
        count={on ? count : undefined}
        accessibilityLabel={filterButtonLabel(count)}
        onPress={() => setOpen(true)}
      />
      <FilterSheet
        filter={{ count, rows: children }}
        open={open}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  filters: { gap: space[4], paddingTop: space[1], paddingBottom: space[2] },
});
