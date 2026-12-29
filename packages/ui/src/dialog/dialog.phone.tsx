import { type ReactNode, useEffect, useRef, useState } from "react";
import { Keyboard, ScrollView, StyleSheet, Text, View } from "react-native";
import { type SheetCloseHow, SheetRecord } from "@repo/hooks/sheet-record";
import { scrollbar, size, space } from "@repo/theme/phone";
import { BAR_TALL } from "../bar-foot/bar-foot.phone";
import { BarGrown, BarPull } from "../bar/bar-grown.phone";
import { useBarTab } from "../bar-host/bar-host.phone";
import { BarRow } from "../bar/bar-row.phone";
import { EdgeTaken } from "../edge/edge.phone";
import { phoneLook } from "../look/phone";
import { dialogLook } from "./dialog.look";

const ui = phoneLook(dialogLook);

type DialogProps = {
  open: boolean;
  /** The question: "Discard your changes?". */
  title: string;
  /** One muted line that says something the title doesn't. */
  line?: string;
  /** The answers: `Button`s, the safe one first. They share the bar's row out. */
  actions: ReactNode;
  /**
   * What Android's back, a screen reader's escape, a tap outside and a drag
   * down on the words do: the safe answer. Once the keyboard has been up for
   * a field in the box, a tap or a drag only puts it away and never closes,
   * so what was typed stays; a dialog with no field (a question, a choice)
   * closes on it as before.
   */
  onClose: () => void;
  /**
   * Set while its answer is being carried out and it can't be left: every way
   * out in `onClose`'s note does nothing until that finishes, as web's
   * `Dialog`'s. Its Cancel is greyed by the screen (`pending`).
   */
  busy?: boolean;
  /** A short body under the line: one field, one choice. */
  children?: ReactNode;
  /**
   * The name it is recorded under when it opens and closes (#8313), when
   * its title is built at runtime. Fixed wording needs none.
   */
  track?: string;
  /** Waits over every page until it is answered (`Layer`'s `stays`). */
  stays?: boolean;
};

/**
 * A short question, asked by the bar and answered in the same spot (#9165):
 * the words grow up out of it, and its answers stand where its buttons were.
 * Over a sheet it takes the sheet's place, and the sheet is back as it was
 * when it is answered. Anything longer than a question is a screen or a
 * sheet, not a dialog.
 */
export function Dialog({ open, ...dialog }: DialogProps) {
  return open ? <OpenDialog {...dialog} /> : null;
}

function OpenDialog({
  title,
  line,
  actions,
  onClose,
  busy = false,
  children,
  track,
  stays,
}: Omit<DialogProps, "open">) {
  const from = useBarTab() === null ? size.barRow : BAR_TALL;
  // Whether a field in the box has had the keyboard up while it is open:
  // then the box holds typing, and a tap outside must not throw it away.
  const typed = useRef(false);
  const closeHowRef = useRef<SheetCloseHow>("app");
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => {
      typed.current = true;
    });
    return () => shown.remove();
  }, []);
  // A tap on the dim, or a drag down, puts the keyboard away first. In a box
  // that held typing it does nothing more: what was typed stays until Cancel or Save
  // (2026-12-14, a tap outside dropped an edited name). A box with no field
  // closes, its safe answer.
  const leave = (how: SheetCloseHow) => {
    if (Keyboard.isVisible()) Keyboard.dismiss();
    else if (!typed.current) closeBy(how);
  };
  const closeBy = (how: SheetCloseHow) => {
    if (busy) return;
    closeHowRef.current = how;
    onClose();
  };
  // Words taller than their room (the largest text on a small phone) scroll,
  // and then a drag is the scroll's.
  const [room, setRoom] = useState(0);
  const [tall, setTall] = useState(0);
  const overflows = room > 0 && tall > room + 1;
  return (
    <>
      <SheetRecord name={track ?? title} closeHowRef={closeHowRef} />
      <BarGrown
        testID="dialog"
        alert
        from={from}
        onBack={() => closeBy("back")}
        onGone={onClose}
        onOutside={() => leave("outside")}
        onDragged={() => leave("drag")}
        asks={busy}
        stays={stays}
      >
        <ScrollView
          style={styles.body}
          contentContainerStyle={styles.words}
          scrollEnabled={overflows}
          onLayout={(event) => setRoom(event.nativeEvent.layout.height)}
          onContentSizeChange={(_width, height) => setTall(height)}
          keyboardShouldPersistTaps="handled"
          indicatorStyle={scrollbar.indicatorOnPhone}
        >
          <BarPull still={overflows} testID="dialog-head">
            <Text {...ui("title")} accessibilityRole="header">
              {title}
            </Text>
            {line ? <Text {...ui("line")}>{line}</Text> : null}
          </BarPull>
          {children ? (
            <View {...ui("field")}>
              <EdgeTaken value>{children}</EdgeTaken>
            </View>
          ) : null}
        </ScrollView>
        <BarRow share testID="dialog-answers">
          {actions}
        </BarRow>
      </BarGrown>
    </>
  );
}

const styles = StyleSheet.create({
  body: { flexGrow: 0, flexShrink: 1 },
  words: {
    paddingTop: space[4.5],
    paddingHorizontal: space[5],
    paddingBottom: space[2],
  },
});
