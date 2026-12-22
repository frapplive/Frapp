import {
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
} from "react";
import { captureUiEvent } from "@repo/observability/identified-posthog";

/**
 * How a sheet, a popover or a dialog was closed: dragged down (the phone),
 * its X (or, on the phone, its grabber activated by assistive technology),
 * a form sheet's Cancel (the phone), a press outside it, Back or Escape, or
 * its owner (a commit, a pick, a page that moved on).
 */
export type SheetCloseHow =
  "drag" | "x" | "cancel" | "outside" | "back" | "app";

/**
 * Records a sheet's opening and its closing (#8313), on both apps: draw it
 * inside the sheet, so it mounts as the sheet opens and unmounts as it
 * closes. `name` is the sheet's `track`, or its title where that is fixed
 * wording (`press-name-coverage.spec.ts`). The sheet writes how it is being
 * closed into `closeHowRef` just before it closes; this reads it as it goes,
 * then sets it back to "app" for the next time.
 */
export function SheetRecord({
  name,
  closeHowRef,
}: {
  name: string;
  closeHowRef: RefObject<SheetCloseHow>;
}): null {
  const opened = useEffectEvent(() => {
    captureUiEvent("sheet-opened", { sheet: name });
    return name;
  });
  const closed = useEffectEvent((sheet: string) => {
    captureUiEvent("sheet-closed", { sheet, how: closeHowRef.current });
    closeHowRef.current = "app";
  });
  useEffect(() => {
    const sheet = opened();
    return () => closed(sheet);
  }, []);
  return null;
}

/**
 * The ref {@link SheetRecord} reads, and a marker that writes it. A sheet
 * whose close runs from a gesture built during render (the phone's drag)
 * marks through `markClose`, because the compiler can't see that the
 * gesture calls it only later, and refuses a ref written there.
 */
export function useSheetCloseHow(): {
  closeHowRef: RefObject<SheetCloseHow>;
  markClose: (way: SheetCloseHow) => void;
} {
  const closeHowRef = useRef<SheetCloseHow>("app");
  const markClose = useCallback((way: SheetCloseHow) => {
    closeHowRef.current = way;
  }, []);
  return { closeHowRef, markClose };
}
