import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  type RefObject,
} from "react";

/**
 * Whether what is calling is still on screen, for work that ends after it may
 * have gone: closing a form then would close whatever is open instead.
 */
export function useStillHere(): RefObject<boolean> {
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  return here;
}

/**
 * Runs `move`, which takes a page away or puts another in its place, where
 * that page is still there to move. `here` is whether what asked is drawn.
 */
export type MovePage = (move: () => void, here: RefObject<boolean>) => void;

/**
 * How an app moves a page something else may have covered since: each app
 * gives its pages their own. Outside them, only what is drawn moves.
 */
export const MovePageContext = createContext<MovePage>((move, here) => {
  if (here.current) move();
});

/**
 * For a form whose save has landed: runs what closes it, or opens what it
 * made. What the save means (a suggestion settled, a card linked, a toast)
 * isn't a move, and runs whoever is looking.
 */
export function useMovePage(
  here: RefObject<boolean>,
): (move: () => void) => void {
  const movePage = useContext(MovePageContext);
  // As it was while the form was drawn, which is before the save lands.
  const last = useRef(movePage);
  useEffect(() => {
    last.current = movePage;
  });
  return useCallback((move) => last.current(move, here), [here]);
}
