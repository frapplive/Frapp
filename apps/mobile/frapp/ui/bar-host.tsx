import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { NavigationContext } from "expo-router/react-navigation";
import { useMainActionTaken } from "@repo/hooks/main-action";
import type { BarMain } from "./bar";
import { Button } from "./button";
import { useInFront } from "./in-front";

/** What the screen in front asks of the bar. */
export type BarSays = {
  /** The tab whose own screen it is. */
  place: string;
  /** Goes to another tab, by the navigator that holds them. */
  toPlace: (key: string) => void;
  main: BarMain | null;
};

/** The bar as it stands: what the screen in front, or the last one, asked. */
export type DrawnBar = BarSays & {
  /** A screen without the bar is in front, so it waits below the edge. */
  away: boolean;
  folded: boolean;
  onUnfold: () => void;
};

type Host = {
  say: (id: string, says: BarSays) => void;
  leave: (id: string) => void;
  /** How far the list in front moved, and where it is now. */
  scrolled: (y: number, by: number) => void;
};

const HostContext = createContext<Host | null>(null);

/**
 * The tab a screen is the own page of, set by the tab navigator's layout
 * (`frappTabScreenLayout`), so every tab has the bar under it, one that
 * failed included. `null` on a pushed screen, which has none yet.
 */
export const BarPlaceContext = createContext<string | null>(null);

/** How far a list is read down, in one go, before the bar folds. */
const FOLD_AFTER = 32;
/** How far back up before it opens again. */
const UNFOLD_AFTER = 16;

/**
 * Holds the phone's one bar over every screen (#9140), so it stays where it
 * is while the screens change under it: each screen says what it needs of
 * the bar (`Screen`'s `main`), and `draw` draws it for whichever is in front.
 * Under a screen that asks for none it slides away and waits, as it was.
 */
export function BarHost({
  children,
  draw,
}: {
  children: ReactNode;
  draw: (bar: DrawnBar) => ReactNode;
}) {
  const [asking, setAsking] = useState<ReadonlyMap<string, BarSays>>(
    () => new Map(),
  );
  const [folded, setFolded] = useState(false);
  const run = useRef(0);
  const host = useMemo<Host>(
    () => ({
      say: (id, says) =>
        setAsking((before) => {
          const next = new Map(before);
          next.delete(id);
          next.set(id, says);
          return next;
        }),
      leave: (id) =>
        setAsking((before) => {
          if (!before.has(id)) return before;
          const next = new Map(before);
          next.delete(id);
          return next;
        }),
      scrolled: (y, by) => {
        // How far in the one direction, however slowly.
        const before = run.current;
        run.current = Math.sign(before) === Math.sign(by) ? before + by : by;
        if (y <= FOLD_AFTER || run.current < -UNFOLD_AFTER) setFolded(false);
        else if (run.current > FOLD_AFTER) setFolded(true);
      },
    }),
    [],
  );
  const front = [...asking.values()].at(-1) ?? null;
  const [last, setLast] = useState(front);
  if (front && front !== last) {
    setLast(front);
    // Another place opens with its places showing.
    if (front.place !== last?.place) setFolded(false);
  }
  const shown = front ?? last;
  const onUnfold = useCallback(() => setFolded(false), []);
  return (
    <HostContext value={host}>
      {children}
      {shown
        ? draw({ ...shown, away: front === null, folded, onUnfold })
        : null}
    </HostContext>
  );
}

/**
 * Says what this screen needs of the bar, for as long as it is in front.
 * `Screen` calls it; a screen only passes `main`. The button steps aside
 * while an empty screen draws the same one under its picture (#9088).
 *
 * With no bar over it (a component drawn outside the shell, as a spec may),
 * the button is drawn in place.
 */
export function BarTeller({ main }: { main: BarMain | null }) {
  const host = useContext(HostContext);
  const place = useContext(BarPlaceContext);
  const inFront = useInFront();
  const taken = useMainActionTaken();
  const navigation = useContext(NavigationContext);
  const id = useId();
  const says = place !== null && inFront;
  const shown = taken ? null : main;

  // The press goes through a ref, so a screen that hands a new function each
  // render doesn't tell the bar anything new.
  const press = useRef(main?.onPress);
  useEffect(() => {
    press.current = main?.onPress;
  });
  const { label, symbol, track, unmet = null } = shown ?? {};
  useEffect(() => {
    if (!host || !says || place === null) return;
    host.say(id, {
      place,
      toPlace: (key) => navigation?.navigate(key as never),
      main:
        label !== undefined && symbol !== undefined
          ? {
              label,
              symbol,
              track,
              unmet,
              onPress: () => press.current?.(),
            }
          : null,
    });
  }, [host, says, place, id, label, symbol, track, unmet, navigation]);
  useEffect(() => {
    if (!host || !says) return;
    return () => host.leave(id);
  }, [host, says, id]);

  if (host || !shown) return null;
  return <Button variant="main" {...shown} />;
}

/** Tells the bar how the list in front moved, or `null` where it has no say. */
export function useBarScroll(): Host["scrolled"] | null {
  const host = useContext(HostContext);
  const place = useContext(BarPlaceContext);
  return host && place !== null ? host.scrolled : null;
}
