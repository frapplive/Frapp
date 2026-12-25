import { type RefObject, useCallback, useEffect } from "react";
import { Keyboard, type ScrollView, TextInput, type View } from "react-native";
import type { ScreenScroll } from "@/lib/screen-scroll";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { size, space, timing } from "@repo/theme/phone";

/** What the bar takes over the keyboard, with a step under and over it. */
const TAKEN = size.barRow + space[2] * 2;

/**
 * Keeps the field someone is typing in clear of the bar. Over the keyboard an
 * opened page still has the bar (Save, Back), and the phone brings a field
 * only as far up as the keyboard, which leaves it under the bar.
 *
 * It looks once the keyboard has come to rest, and again when the cursor
 * goes on to another field (the returned `onFocus`, which every field in the
 * content bubbles to). A field outside the content is someone else's: the
 * bar's own search, a sheet's. One taller than the room keeps its first line
 * in sight, since that may be the line pressed.
 */
export function useClearOfBar(
  scroller: RefObject<ScrollView | null>,
  content: RefObject<View | null>,
  at: RefObject<ScreenScroll>,
  on: boolean,
): (() => void) | undefined {
  const roof = useSafeAreaInsets().top + space[2];
  const clear = useCallback(() => {
    const field = TextInput.State.currentlyFocusedInput?.();
    const top = Keyboard.metrics?.()?.screenY;
    const inside = content.current;
    if (!field || !inside || top === undefined) return;
    field.measureLayout(inside, () =>
      field.measureInWindow((_x, y, _width, height) => {
        const under = Math.min(y + height - (top - TAKEN), y - roof);
        if (under > 0)
          scroller.current?.scrollTo({
            y: at.current.y + under,
            animated: true,
          });
      }),
    );
  }, [scroller, content, at, roof]);
  useEffect(() => {
    if (!on) return;
    const shown = Keyboard.addListener("keyboardDidShow", clear);
    return () => shown.remove();
  }, [on, clear]);
  const moved = useCallback(() => {
    if (Keyboard.isVisible?.()) setTimeout(clear, timing.sheetSettle);
  }, [clear]);
  return on ? moved : undefined;
}
