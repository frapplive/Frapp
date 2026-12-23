import { useKeptView } from "@repo/hooks/kept-view";
import type { ScreenScroll } from "@/lib/screen-scroll";

/** Rows drawn at first, and added each time the end comes near. */
const PAGE = 60;

/**
 * A long list drawn a part at a time as the member scrolls (#8788): a council
 * has several hundred candidates. How many were drawn is kept, so coming back
 * lands on the same row.
 */
export function useDrawnRows(keep: string) {
  const [drawn, setDrawn] = useKeptView(`${keep}:drawn`, PAGE);
  return {
    drawn,
    /** Give the screen's scroll here, with how many rows there are in all. */
    grow: ({ y, viewport, content }: ScreenScroll, total: number) => {
      if (total > drawn && content - y - viewport < viewport) {
        setDrawn(drawn + PAGE);
      }
    },
  };
}
