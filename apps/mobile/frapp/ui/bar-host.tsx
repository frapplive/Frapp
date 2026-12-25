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
  useSyncExternalStore,
} from "react";
import type { GestureResponderEvent } from "react-native";
import { useRouter } from "expo-router";
import { NavigationContext } from "expo-router/react-navigation";
import { GateOpenProvider, useGateOpen } from "@repo/hooks/kept-gate";
import { useMainActionTaken } from "@repo/hooks/main-action";
import { backLabel, CONTROL_WORDS } from "@repo/validation";
import type { BarLeave } from "./bar";
import { type BarAsks, leavesItself } from "./bar-asks";
import { BarInPlace } from "./bar-in-place";
import type { BarMain } from "./bar-main";
import type { BarFact, BarOption, BarSearch } from "./bar-middle";
import { useInFront } from "./in-front";

/** What the screen in front asks of the bar, as the bar hears it. */
type BarSays = {
  /** The tab whose own screen it is; `null` on a page opened over them. */
  place: string | null;
  /** Goes to another tab, by the navigator that holds them. */
  toPlace: (key: string) => void;
  /** Runs what takes this page away, once it has no work to lose. */
  guard: (leave: () => void) => void;
  leave: BarLeave | null;
  main: BarMain | null;
  search: BarSearch | null;
  fact: BarFact | null;
  options: readonly BarOption[];
  holds: boolean;
  /**
   * Whether the gate that screen is behind has opened (`useGateOpen`): the
   * bar is drawn above it, and keeps the same places while the check is out.
   */
  gateOpen: boolean;
};

/** The bar as it stands: what the screen in front, or the last one, asked. */
export type DrawnBar = Omit<BarSays, "holds" | "gateOpen"> & {
  /** The screen that asked. */
  screen: string;
  holds: ReactNode;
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
  held: Held;
};

const HostContext = createContext<Host | null>(null);

/**
 * Where a screen stands for the bar, set by the navigators' layouts: the tab
 * it is the own page of (`frappTabScreenLayout`), or `OPENED` for one pushed
 * over them (`frappStackScreenLayout`), so every screen has its bar, one that
 * failed included. `null` off both (the gate), which has none.
 */
export const BarPlaceContext = createContext<string | typeof OPENED | null>(
  null,
);
export const OPENED = Symbol("opened");

/** The tab this screen is the own page of, or `null`. */
export function useBarTab(): string | null {
  const place = useContext(BarPlaceContext);
  return typeof place === "string" ? place : null;
}

/** How far a list is read down, in one go, before the bar folds. */
const FOLD_AFTER = 32;
/** How far back up before it opens again. */
const UNFOLD_AFTER = 16;

/** About how long one page takes to give way to the next (ms). */
const PAGE_MOVES = 400;

/**
 * One press at a time: Back and the button stay under the thumb while the
 * page changes, so the second tap of a double would be the next page's.
 */
function oneAtATime() {
  let last = -Infinity;
  return <Args extends unknown[]>(press: (...args: Args) => void) =>
    (...args: Args) => {
      const now = Date.now();
      if (now - last < PAGE_MOVES) return;
      last = now;
      press(...args);
    };
}

/**
 * Holds the phone's one bar over every screen (#9140), so it stays where it
 * is while the screens change under it: each screen says what it needs of
 * the bar (`Screen`'s `bar`), and `draw` draws it for whichever is in front.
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
  const [held] = useState(heldStore);
  const [once] = useState(oneAtATime);
  const host = useMemo<Host>(
    () => ({
      held,
      say: (id, says) => {
        const { leave, main } = says;
        const heard = {
          ...says,
          leave: leave && { ...leave, onPress: once(leave.onPress) },
          main: main && { ...main, onPress: once(main.onPress) },
        };
        setAsking((before) => {
          const next = new Map(before);
          next.delete(id);
          next.set(id, heard);
          return next;
        });
      },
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
    [held, once],
  );
  const front = [...asking].at(-1) ?? null;
  const [last, setLast] = useState(front);
  // The tab under a page opened from it: where the bar goes back to.
  const [tab, setTab] = useState<Pick<BarSays, "place" | "toPlace"> | null>(
    null,
  );
  if (front && front[1] !== last?.[1]) {
    setLast(front);
    const [, says] = front;
    if (says.place !== null) {
      // The newest, even for the same tab: the tabs may be other ones, after
      // someone changes chapter.
      setTab(says);
      // Another place opens with its places showing.
      if (says.place !== tab?.place) setFolded(false);
    }
  }
  const shown = front ?? last;
  const onUnfold = useCallback(() => setFolded(false), []);
  return (
    <HostContext value={host}>
      {children}
      {shown ? (
        <GateOpenProvider value={shown[1].gateOpen}>
          {draw({
            ...shown[1],
            screen: shown[0],
            place: tab?.place ?? null,
            toPlace: tab?.toPlace ?? shown[1].toPlace,
            holds: shown[1].holds ? (
              <HeldNode id={shown[0]} held={held} />
            ) : null,
            away: front === null,
            folded,
            onUnfold,
          })}
        </GateOpenProvider>
      ) : null}
    </HostContext>
  );
}

/**
 * What a page puts in the bar's middle itself, kept outside React's state:
 * the recorder's level moves many times a second, and only it draws again.
 */
type Held = {
  set: (id: string, node: ReactNode) => void;
  read: (id: string) => ReactNode;
  subscribe: (listener: () => void) => () => void;
};

function heldStore(): Held {
  const nodes = new Map<string, ReactNode>();
  const listeners = new Set<() => void>();
  return {
    set(id, node) {
      if (nodes.get(id) === node) return;
      if (node) nodes.set(id, node);
      else nodes.delete(id);
      listeners.forEach((listener) => listener());
    },
    read: (id) => nodes.get(id),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function HeldNode({ id, held }: { id: string; held: Held }) {
  return useSyncExternalStore(held.subscribe, () => held.read(id));
}

/** What `asks` says, without what it does: another of these is told anew. */
const wordsOf = (asks: BarAsks) =>
  JSON.stringify({ ...asks, holds: Boolean(asks.holds) });
type Words = Omit<BarAsks, "holds"> & { holds: boolean };

/**
 * Says what this screen needs of the bar, for as long as it is in front.
 * `Screen` calls it; a screen only passes its `bar`. The button steps aside
 * while an empty screen draws the same one under its picture (#9088).
 *
 * With no bar over it (a component drawn outside the shell, as a spec may),
 * what the bar would hold is drawn in place.
 */
export function BarTeller({ bar }: { bar: BarAsks }) {
  const host = useContext(HostContext);
  const place = useContext(BarPlaceContext);
  const inFront = useInFront();
  const taken = useMainActionTaken();
  const gateOpen = useGateOpen();
  const navigation = useContext(NavigationContext);
  const router = useRouter();
  const id = useId();
  const says = place !== null && inFront;
  const asks: BarAsks = taken ? { ...bar, main: null } : bar;
  const guard = asks.guard ?? ((leave: () => void) => leave());
  const leaving =
    asks.onCancel ?? (() => guard(asks.onBack ?? (() => router.back())));
  const leaves = place === OPENED || leavesItself(asks);

  // The presses go through a ref, so a screen that hands new functions each
  // render doesn't tell the bar anything new.
  const now = useRef({ asks, guard, leaving });
  useEffect(() => {
    now.current = { asks, guard, leaving };
  });
  const words = wordsOf(asks);
  const cancels = asks.onCancel !== undefined;
  useEffect(() => {
    if (!host || !says) return;
    const {
      main,
      search,
      fact,
      options = [],
      backTo,
      holds,
    } = JSON.parse(words) as Words;
    host.say(id, {
      place: typeof place === "string" ? place : null,
      toPlace: (key) => navigation?.navigate(key as never),
      guard: (leave) => now.current.guard(leave),
      leave: leaves
        ? {
            ...wayOut(cancels, backTo),
            onPress: () => now.current.leaving(),
          }
        : null,
      main: main
        ? {
            ...main,
            onPress: (event) => now.current.asks.main?.onPress(event),
          }
        : null,
      search: search
        ? {
            ...search,
            onChange: (value) => now.current.asks.search?.onChange(value),
          }
        : null,
      fact: fact ?? null,
      options: options.map((option, at) => ({
        ...option,
        onPress: (event: GestureResponderEvent) =>
          now.current.asks.options?.[at]?.onPress(event),
      })),
      holds,
      gateOpen,
    });
  }, [host, says, place, id, words, leaves, cancels, navigation, gateOpen]);
  useEffect(() => {
    if (!host || !says) return;
    return () => host.leave(id);
  }, [host, says, id]);
  useEffect(() => {
    host?.held.set(id, asks.holds ?? null);
  });
  useEffect(() => () => host?.held.set(id, null), [host, id]);

  if (host) return null;
  return (
    <BarInPlace
      asks={asks}
      leave={
        leaves || place === null
          ? { ...wayOut(cancels, asks.backTo), onPress: leaving }
          : null
      }
    />
  );
}

const wayOut = (
  cancels: boolean,
  backTo: string | undefined,
): Omit<BarLeave, "onPress"> =>
  cancels
    ? { kind: "cancel", label: CONTROL_WORDS.cancel, track: "Cancel" }
    : {
        kind: "back",
        label: backTo ? backLabel(backTo) : CONTROL_WORDS.back,
        track: "Back",
      };

/** Tells the bar how the list in front moved, or `null` where it has no say. */
export function useBarScroll(): Host["scrolled"] | null {
  const host = useContext(HostContext);
  const tab = useBarTab();
  return host && tab !== null ? host.scrolled : null;
}
