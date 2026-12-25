import { type ReactNode, useState } from "react";
import { StyleSheet, View } from "react-native";
import { CONTROL_WORDS, filterButtonLabel } from "@repo/validation";
import { space } from "@repo/theme/phone";
import { Button, IconButton } from "./button";
import { Sheet } from "./sheet";

type FilterButtonProps = {
  /** How many filters are on. */
  count?: number;
  /**
   * `symbol` is the round glass button a `Header` carries; `worded` is the
   * quiet button (44), for a row of controls on a screen (the Directory's
   * list picker and Filter, #8315).
   */
  form?: "symbol" | "worded";
  /** The sheet's head, when a page names its filters: "Shown on Calendar". */
  title?: string;
  /** The filters: rows of `Choice`, `Picker` and `Chip`. */
  children: ReactNode;
};

/**
 * The one Filter button: it opens the page's filters in a
 * sheet, where web opens a popover. With filters on it wears the chapter's
 * colour and says how many, so nobody has to remember what they picked. The
 * sheet has no Apply: each filter takes effect as it is set, and Done closes
 * it.
 */
export function FilterButton({
  count = 0,
  form = "symbol",
  title = CONTROL_WORDS.filter,
  children,
}: FilterButtonProps) {
  const [open, setOpen] = useState(false);
  const on = count > 0;
  return (
    <>
      {form === "symbol" ? (
        <IconButton
          surface="glass"
          symbol="filter"
          label={filterButtonLabel(count)}
          track="Filter"
          tone={on ? "on" : "plain"}
          held={open}
          onPress={() => setOpen(true)}
        />
      ) : (
        <Button
          variant={on ? "quietOn" : "quiet"}
          symbol="filter"
          label={CONTROL_WORDS.filter}
          count={on ? count : undefined}
          accessibilityLabel={filterButtonLabel(count)}
          onPress={() => setOpen(true)}
        />
      )}
      <Sheet
        track="filter-button: title"
        open={open}
        onClose={() => setOpen(false)}
        title={title}
      >
        <View style={styles.filters}>{children}</View>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  filters: {
    gap: space[4],
    paddingTop: space[1],
    paddingBottom: space[2],
  },
});
