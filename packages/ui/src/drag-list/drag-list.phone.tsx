import { captureUiEvent } from "@repo/observability/identified-posthog";
import { color, curve, layer, motion } from "@repo/theme/phone";
import { gesture } from "@repo/theme/tokens";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AccessibilityInfo,
  type LayoutChangeEvent,
  type View,
} from "react-native";
import { Gesture } from "react-native-gesture-handler";
import {
  Easing,
  type FrameInfo,
  measure,
  scrollTo,
  useAnimatedRef,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useUi } from "../around/around.phone";
import { useDragScroll } from "../drag-scroll/drag-scroll.phone";
import { pressHaptic, selectionHaptic } from "../haptics/haptics.phone";
import { useScrollLock } from "../scroll-lock/scroll-lock.phone";
import {
  dropPlace,
  type DragGroup,
  type DragRow,
  type EdgeHold,
  edgeScroll,
  foldedHeight,
  groupsOf,
  heldGroup,
  heldOffset,
  landingRange,
  NO_EDGE,
  placeOf,
  type RowBox,
  type RowBoxes,
  showGroupBy,
  slideOf,
  type Span,
} from "./drag-list.model";

const SETTLE = Easing.bezier(...curve[motion.standard.curve]);

/** Where the list is on the screen when a row is picked up, and what shows. */
type Shown = { top: number; scroll: number; view: Span };
/** What a finger let go of: where each row was drawn, and what it did. */
type Released = {
  from: number;
  to: number;
  boxes: RowBoxes;
  /** Each row's top in the list, as it was drawn. */
  tops: number[];
  shown: Shown | null;
  /** The phone took the finger away: a call, another gesture. */
  cancelled: boolean;
};
/** It, and what the list was when it was let go. */
type Landing = Released & { keys: string[]; group: string | null };

/**
 * What a move answers: where it landed, in words, or `false` when the list
 * doesn't take it there.
 */
type Moves = (from: number, to: number) => string | false;

/**
 * Drag to reorder a list. A finger on a row's grip lifts it, with a tap you
 * can feel, the rows it passes slide out of its way, and letting go drops it.
 * The screen holds still while a row is held, and scrolls by itself while it
 * is held near the top or the foot.
 *
 * Under a heading that moves (`DragRow.head`), the rows go with it: once the
 * finger has moved they fold away and only the heading follows it, the other
 * groups stay as they are and make room between them, and letting go calls
 * `onMoveGroup(from, place)`, its place among the headings that move.
 *
 * What is let go stays there until the list redraws in its new order, and each
 * row slides to its place from where it was drawn. A list that changes while
 * a row is held (someone else moved one) lets it go and saves nothing.
 */
export function useDragList({
  list,
  rows,
  enabled,
  onMove,
  onMoveGroup,
}: {
  /** The list's name as its drags are recorded: wording fixed in code. */
  list: string;
  /** The rows, in the order drawn. */
  rows: readonly DragRow[];
  enabled: boolean;
  onMove: Moves;
  onMoveGroup?: Moves;
}) {
  const { reduceMotion } = useUi();
  const slide = reduceMotion ? 0 : motion.micro.duration;
  const settle = reduceMotion ? 0 : motion.standard.duration;
  const lockScroll = useScrollLock();
  const scroller = useDragScroll();
  const order = rows.map((row) => row.key).join("\n");
  const heads = rows.map((row) => row.head ?? "").join("\n");
  const grouped = onMoveGroup !== undefined;
  const groupsNow = grouped ? groupsOf(rows) : [];

  // Read on the thread the phone draws with.
  const card = useAnimatedRef<View>();
  const boxes = useSharedValue<(RowBox | undefined)[]>([]);
  const groups = useSharedValue<DragGroup[]>([]);
  /** The row held, or let go and not redrawn yet; -1 for none. */
  const held = useSharedValue(-1);
  /** A finger is on it. */
  const holding = useSharedValue(false);
  /** The finger has moved far enough to be a drag. */
  const lifted = useSharedValue(false);
  const finger = useSharedValue({ by: 0, at: 0, from: 0 });
  const scrolled = useSharedValue(0);
  const edge = useSharedValue<EdgeHold>(NO_EDGE);
  const shown = useSharedValue<Shown | null>(null);
  /** How tall the whole card is, and how much of it is folded away. */
  const whole = useSharedValue(0);
  const fold = useSharedValue(0);
  /** Where each row slides to its place from, and the rows fading in. */
  const origins = useSharedValue<number[]>([]);
  const opening = useSharedValue<{ head: number; last: number } | null>(null);
  const settled = useSharedValue(1);

  const offset = useDerivedValue(() =>
    heldOffset(
      boxes.get(),
      groups.get(),
      held.get(),
      finger.get().by + scrolled.get(),
    ),
  );
  const slides = useDerivedValue(() => {
    const at = held.get();
    if (at < 0 || !lifted.get()) return [];
    const to = dropPlace(boxes.get(), groups.get(), at, offset.get());
    return boxes
      .get()
      .map((_, index) => slideOf(boxes.get(), groups.get(), at, to, index));
  });

  useLayoutEffect(() => {
    groups.set(grouped ? groupsOf(rows) : []);
    // `heads` and `order` say when the rows' groups changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, grouped, heads, order]);

  // Near an edge of the screen, what is held takes the list with it.
  const view = scroller?.view ?? null;
  const creep = useCallback(
    ({ timeSincePreviousFrame }: FrameInfo) => {
      "worklet";
      const at = held.get();
      const start = shown.get();
      const box = boxes.get()[at];
      if (!holding.get() || !lifted.get() || !start || !view || !box) return;
      const { first, last } = landingRange(boxes.get(), groups.get(), at);
      const top = start.top - scrolled.get();
      const next = edgeScroll(edge.get(), timeSincePreviousFrame ?? 0, {
        at: finger.get().at,
        from: finger.get().from,
        view: start.view,
        places: { top: top + first, bottom: top + last + box.h },
      });
      edge.set(next.edge);
      if (next.by === 0) return;
      scrolled.set(scrolled.get() + next.by);
      scrollTo(view, 0, start.scroll + scrolled.get(), false);
    },
    [boxes, edge, finger, groups, held, holding, lifted, scrolled, shown, view],
  );
  const frames = useFrameCallback(creep, false);

  const [lift, setLift] = useState<number | null>(null);
  /** What a finger is on. */
  const inHand = useRef<"row" | "group" | null>(null);
  /** Let go on a new place, until the list redraws, and what to say then. */
  const landing = useRef<(Landing & { said: string }) | null>(null);
  const waits = useRef<ReturnType<typeof setTimeout>>(undefined);

  const whatIs = (index: number) =>
    heldGroup(groupsNow, index) >= 0 ? "group" : "row";
  const record = (
    what: "row" | "group",
    how: "drag" | "step",
    outcome: string,
  ) => captureUiEvent("reorder-ended", { list, what, how, outcome });

  function pickUp(index: number) {
    inHand.current = whatIs(index);
    pressHaptic();
    lockScroll(true);
    frames.setActive(true);
  }
  /** The finger is off it: the screen scrolls again. */
  function letGo() {
    inHand.current = null;
    lockScroll(false);
    frames.setActive(false);
    setLift(null);
  }

  /** Each row slides to its place from where it was let go. */
  function place({ keys, boxes: was, tops, group, shown }: Landing) {
    clearTimeout(waits.current);
    landing.current = null;
    // Where the phone will measure them, a moment from now.
    let y = was[0]?.y ?? 0;
    const now = rows.map((row): RowBox => {
      const box = { y, h: was[keys.indexOf(row.key)]?.h ?? 0 };
      y += box.h;
      return box;
    });
    const opened = groupsNow.find(({ head }) => rows[head]!.key === group);
    boxes.set(now);
    origins.set(
      rows.map((row, index) => {
        const top = tops[keys.indexOf(row.key)];
        return top === undefined ? 0 : top - now[index]!.y;
      }),
    );
    opening.set(opened ?? null);
    settled.set(0);
    settled.set(withTiming(1, { duration: settle, easing: SETTLE }));
    fold.set(withTiming(0, { duration: settle, easing: SETTLE }));
    held.set(-1);
    if (!opened || !shown) return;
    const by = showGroupBy(
      {
        top: shown.top + now[opened.head]!.y,
        bottom: shown.top + now[opened.last]!.y + now[opened.last]!.h,
      },
      shown.view,
    );
    if (by !== 0) {
      scroller?.view.current?.scrollTo({
        y: Math.max(0, shown.scroll + by),
        animated: !reduceMotion,
      });
    }
  }

  function release(released: Released) {
    if (!inHand.current) return;
    letGo();
    const { from, to, cancelled } = released;
    const what = whatIs(from);
    const landed: Landing = {
      ...released,
      keys: rows.map((row) => row.key),
      group: what === "group" ? rows[from]!.key : null,
    };
    if (cancelled || to === placeOf(groupsNow, from)) {
      record(what, "drag", cancelled ? "cancelled" : "same-place");
      place(landed);
      return;
    }
    const refused = () => {
      record(what, "drag", "refused");
      place(landed);
    };
    const moves = what === "group" ? onMoveGroup : onMove;
    const said = moves?.(from, to) ?? false;
    if (said === false) return refused();
    landing.current = { ...landed, said };
    // A list that answers by changing nothing (a parent dropped onto its own
    // sub-item) refused it too.
    waits.current = setTimeout(refused, motion.micro.duration);
  }

  /** Lets go of a row whose list changed, or stopped moving, under it. */
  function drop(what: "row" | "group", outcome: string) {
    record(what, "drag", outcome);
    letGo();
    holding.set(false);
    held.set(-1);
    fold.set(0);
  }

  const drawn = useRef(order);
  useLayoutEffect(() => {
    if (drawn.current === order) return;
    drawn.current = order;
    const landed = landing.current;
    if (landed) {
      record(landed.group === null ? "row" : "group", "drag", "moved");
      place(landed);
      selectionHaptic();
      if (landed.said) {
        AccessibilityInfo.announceForAccessibility(landed.said);
      }
      return;
    }
    if (inHand.current) drop(inHand.current, "list-changed");
    const count = rows.length;
    boxes.modify((now) => {
      "worklet";
      now.length = Math.min(now.length, count);
      return now;
    });
  });
  // The grips went (the meeting started, a write is out) under a held row.
  useEffect(() => {
    if (!enabled && inHand.current) drop(inHand.current, "cancelled");
  });
  // The list went: give the screen its scrolling back.
  useEffect(
    () => () => {
      clearTimeout(waits.current);
      if (inHand.current) lockScroll(false);
    },
    [lockScroll],
  );

  // What the drawing thread calls is the newest of these.
  const latest = useRef({ pickUp, release });
  useLayoutEffect(() => {
    latest.current = { pickUp, release };
  });
  const onPick = useCallback(
    (index: number) => latest.current.pickUp(index),
    [],
  );
  const onRelease = useCallback(
    (released: Released) => latest.current.release(released),
    [],
  );

  const top = scroller?.top ?? 0;
  const bottom = scroller?.bottom ?? 0;
  const y = scroller?.y ?? null;
  const pick = useCallback(
    (index: number, at: number) => {
      "worklet";
      if (held.get() >= 0) return;
      const list = measure(card);
      const page = view && measure(view);
      whole.set(list?.height ?? 0);
      shown.set(
        list && page && y
          ? {
              top: list.pageY,
              scroll: Math.max(0, y.get()),
              view: {
                top: page.pageY + top,
                bottom: page.pageY + page.height - bottom,
              },
            }
          : null,
      );
      finger.set({ by: 0, at, from: at });
      scrolled.set(0);
      edge.set(NO_EDGE);
      settled.set(1);
      fold.set(0);
      lifted.set(false);
      holding.set(true);
      held.set(index);
      scheduleOnRN(onPick, index);
    },
    [
      bottom,
      card,
      edge,
      finger,
      fold,
      held,
      holding,
      lifted,
      onPick,
      scrolled,
      settled,
      shown,
      top,
      view,
      whole,
      y,
    ],
  );
  const follow = useCallback(
    (index: number, by: number, at: number) => {
      "worklet";
      if (!holding.get() || held.get() !== index) return;
      finger.set({ by, at, from: finger.get().from });
      if (lifted.get() || Math.abs(by) <= gesture.drag) return;
      lifted.set(true);
      const group = groups.get()[heldGroup(groups.get(), index)];
      if (group) {
        fold.set(
          withTiming(foldedHeight(boxes.get(), group), { duration: slide }),
        );
      }
      scheduleOnRN(setLift, index);
    },
    [boxes, finger, fold, groups, held, holding, lifted, slide],
  );
  const leave = useCallback(
    (index: number, cancelled: boolean) => {
      "worklet";
      if (!holding.get() || held.get() !== index) return;
      holding.set(false);
      const rows = boxes.get();
      const all = groups.get();
      const by = heldOffset(rows, all, index, finger.get().by + scrolled.get());
      const to = lifted.get() ? dropPlace(rows, all, index, by) : -1;
      const start = shown.get();
      scheduleOnRN(onRelease, {
        from: index,
        to: to < 0 ? placeOf(all, index) : to,
        boxes: rows,
        tops: rows.map(
          (box, at) =>
            (box?.y ?? 0) +
            (at === index
              ? by
              : to < 0
                ? 0
                : slideOf(rows, all, index, to, at)),
        ),
        shown: start && {
          ...start,
          top: start.top - scrolled.get(),
          scroll: start.scroll + scrolled.get(),
        },
        cancelled,
      });
    },
    [boxes, finger, groups, held, holding, lifted, onRelease, scrolled, shown],
  );

  // The card ends where its last row does while a group is folded, and what
  // is under it stays where it was.
  const cardStyle = useAnimatedStyle(() => {
    const away = fold.get();
    return away > 0 && whole.get() > 0
      ? { height: whole.get() - away, marginBottom: away }
      : { height: "auto", marginBottom: 0 };
  });

  const liftedGroup = lift === null ? -1 : heldGroup(groupsNow, lift);
  return {
    enabled,
    /** The view the rows are in. */
    card,
    cardStyle,
    /** How many rows are folded under the heading held, for that row only. */
    folded: (index: number): number | undefined => {
      const group = index === lift ? groupsNow[liftedGroup] : undefined;
      return group && group.last - group.head;
    },
    /** A screen reader moved row `index` one place, or the list didn't. */
    stepped: (index: number, moved: boolean) =>
      record(whatIs(index), "step", moved ? "moved" : "refused"),
    row: {
      boxes,
      groups,
      held,
      lifted,
      offset,
      slides,
      origins,
      opening,
      settled,
      slide,
      pick,
      follow,
      leave,
    },
  };
}

/** One row of it: the gesture its grip takes, and how it moves. */
export function useDragRow(
  { enabled, row }: Pick<ReturnType<typeof useDragList>, "enabled" | "row">,
  index: number,
  /** It has a grip. */
  movable: boolean,
) {
  const { boxes, groups, held, lifted, offset, slides } = row;
  const { origins, opening, settled, slide, pick, follow, leave } = row;
  const style = useAnimatedStyle(() => {
    const at = held.get();
    if (at === index) {
      return {
        transform: [{ translateY: offset.get() }],
        zIndex: layer.sticky,
        opacity: 1,
        backgroundColor: color.held,
      };
    }
    // The card's own surface: a row at rest is drawn on it.
    const rest = { zIndex: 0, backgroundColor: color.pane };
    if (at < 0) {
      const open = opening.get();
      const fades = open !== null && index > open.head && index <= open.last;
      const left = (origins.get()[index] ?? 0) * (1 - settled.get());
      return {
        ...rest,
        transform: [{ translateY: left }],
        opacity: fades ? settled.get() : 1,
      };
    }
    const group = lifted.get()
      ? groups.get()[heldGroup(groups.get(), at)]
      : undefined;
    const gone = group && index > group.head && index <= group.last;
    return {
      ...rest,
      transform: [
        {
          translateY: withTiming(slides.get()[index] ?? 0, { duration: slide }),
        },
      ],
      opacity: withTiming(gone ? 0 : 1, { duration: slide }),
    };
  });
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(0)
        .enabled(movable && enabled)
        .onBegin((event) => pick(index, event.absoluteY))
        .onUpdate((event) => follow(index, event.translationY, event.absoluteY))
        .onFinalize((_event, done) => leave(index, !done)),
    [index, movable, enabled, pick, follow, leave],
  );
  const onLayout = ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    const box = { y: layout.y, h: layout.height };
    boxes.modify((now) => {
      "worklet";
      now[index] = box;
      return now;
    });
  };
  return { style, pan, onLayout };
}
