import { size } from "@repo/theme/phone";
import { type ReactNode, type RefObject, useState } from "react";
import { StyleSheet, type View } from "react-native";
import { type Box, openBeside, Popover } from "../popover/popover.phone";
import { Sheet } from "../sheet/sheet.phone";

/**
 * How a picker's choices open, whatever is pressed for them (a pill, a row):
 * a few beside it, more from the bar, where there is room to type and scroll.
 */
export function usePickerList({
  label,
  anchor,
  short,
  wide,
  list,
}: {
  label: string;
  /** What is pressed, which the list opens beside. */
  anchor: RefObject<View | null>;
  /** Few enough choices to open beside it. */
  short: boolean;
  /** As wide as the page, under a whole row. */
  wide?: boolean;
  list: (beside: boolean, close: () => void) => ReactNode;
}): { open: () => void; isOpen: boolean; node: ReactNode } {
  const [inSheet, setInSheet] = useState(false);
  const [at, setAt] = useState<Box | null>(null);
  const close = () => {
    setInSheet(false);
    setAt(null);
  };
  return {
    open: () => (short ? openBeside(anchor.current, setAt) : setInSheet(true)),
    isOpen: inSheet || at !== null,
    node: (
      <>
        <Popover
          at={at}
          label={label}
          onClose={close}
          wide={wide}
          style={styles.beside}
        >
          {list(true, close)}
        </Popover>
        <Sheet
          track="picker: label"
          scrolls={false}
          edge="flush"
          open={inSheet}
          onClose={close}
          title={label}
        >
          {list(false, close)}
        </Sheet>
      </>
    ),
  };
}

const styles = StyleSheet.create({ beside: { minWidth: size.menu } });
