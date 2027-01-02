import { type ReactNode, useState } from "react";
import { AccessibilityInfo } from "react-native";
import {
  type FrameInfo,
  measure,
  scrollTo,
  useFrameCallback,
} from "react-native-reanimated";
import { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  words,
} from "../../testing/parts";
import {
  type DragScroll,
  DragScrollProvider,
} from "../drag-scroll/drag-scroll.phone";
import { selectionHaptic } from "../haptics/haptics.phone";
import { ScrollLockProvider } from "../scroll-lock/scroll-lock.phone";
import { sortableLook } from "./sortable.look";
import { Sortable as PhoneList } from "./sortable.phone";
import { sortableStates } from "./sortable.states";
import { Sortable as WebList } from "./sortable.web";

vi.mock("../haptics/haptics.phone", () => ({
  commitHaptic: vi.fn(),
  pressHaptic: vi.fn(),
  selectionHaptic: vi.fn(),
}));
// Their menus open over the page, which there is none of here.
vi.mock("../menu/menu.web", () => ({
  ContextMenu: ({ children }: { children: ReactNode }) => children,
  MoreMenu: () => null,
}));
vi.mock("../menu/menu.phone", () => ({
  MoreMenu: () => null,
  useThingMenu: () => ({
    actions: { accessibilityActions: [], onAccessibilityAction: vi.fn() },
    node: null,
  }),
}));
const recorded = vi.hoisted(() => vi.fn());
vi.mock("@repo/observability/identified-posthog", () => ({
  captureUiEvent: recorded,
}));
// A drag needs a finger: a spec runs what it was given.
vi.mock("react-native-gesture-handler", () => {
  type Call = (event?: object, done?: boolean) => void;
  const pan = () => {
    const calls: Record<string, Call> = {};
    const it = new Proxy(calls, {
      get: (_, name: string) =>
        name === "calls"
          ? calls
          : (given: Call) => {
              calls[name] = given;
              return it;
            },
    });
    return it;
  };
  return { Gesture: { Pan: pan }, GestureDetector: "GestureDetector" };
});

// Web listens for a press let go anywhere on the page.
vi.stubGlobal("window", {
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});

const ROWS = ["Formal moves", "A second washer", "Quiet hours"].map(
  (title, index) => ({ key: `k${index}`, label: title, title }),
);

describe.each(Object.entries(sortableStates))("%s", (_, { row, draws }) => {
  const props = { label: "Agenda items", rows: [row], onMove: vi.fn() };

  it("reads the same on both", () => {
    const web = draw(WebList, { ...props, movable: true });
    const phone = draw(PhoneList, { ...props, movable: true });
    expect(partsOnWeb(sortableLook, web)).toEqual(draws);
    expect(partsOnPhone(sortableLook, phone)).toEqual(draws);
    const { onWeb, onPhone } = drawnAlike(sortableLook, web, phone, undefined, {
      by: "touch",
    });
    expect(onWeb).toEqual(onPhone);
    expect(words(web)).toEqual(expect.arrayContaining([row.title]));
    expect(words(phone)).toEqual(expect.arrayContaining([row.title]));
  });

  it("has no grip in a list that doesn't move", () => {
    const still = { ...props, movable: false };
    const parts = draws.filter((part) => part !== "grip");
    expect(partsOnWeb(sortableLook, draw(WebList, still))).toEqual(parts);
    expect(partsOnPhone(sortableLook, draw(PhoneList, still))).toEqual(parts);
  });
});

it("draws nothing with no rows and nothing after them", () => {
  const none = { label: "Notes", rows: [], movable: false, onMove: vi.fn() };
  expect(words(draw(WebList, none))).toEqual([]);
  expect(partsOnPhone(sortableLook, draw(PhoneList, none))).toEqual([]);
});

it("holds a row by the handle at its end", () => {
  const list = draw(PhoneList, {
    label: "Channels",
    rows: ROWS.slice(0, 1),
    movable: true,
    grip: "handle",
    onMove: vi.fn(),
  });
  expect(partsOnPhone(sortableLook, list)).toEqual([
    "row",
    "main",
    "words",
    "title",
    "grip",
  ]);
});

/** Web's drag and its focus need a page: `sortable.spec.tsx` in the web app. */
describe("moving a row on the phone", () => {
  const said = vi.spyOn(AccessibilityInfo, "announceForAccessibility");
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    said.mockImplementation(() => {});
  });
  afterEach(() => vi.useRealTimers());

  const listed = (more: object = {}) => {
    const onMove = vi.fn();
    const list = draw(PhoneList, {
      label: "Agenda items",
      rows: ROWS,
      movable: true,
      onMove,
      ...more,
    });
    return { list, onMove, rows: rowsOf(list) };
  };
  const rowsOf = (list: ReactTestInstance) =>
    list.findAll(
      ({ type, props }) =>
        (type as unknown) === "Animated.View" &&
        props.testID === "sortable.row",
    );
  /** Each row's own press, which a screen reader is on. */
  const heard = (list: ReactTestInstance) =>
    list.findAll(
      ({ props }) =>
        props.testID === "sortable.main" && props.accessibilityActions,
    );
  const gestureOf = (list: ReactTestInstance, at: number) =>
    list.findAll(({ type }) => (type as unknown) === "GestureDetector")[at]!
      .props.gesture.calls;
  const hold = (list: ReactTestInstance, at: number, by: number) => {
    act(() => gestureOf(list, at).onBegin({ absoluteY: 0 }));
    act(() =>
      gestureOf(list, at).onUpdate({ translationY: by, absoluteY: by }),
    );
  };
  const letGo = (list: ReactTestInstance, at: number, done = true) =>
    act(() => gestureOf(list, at).onFinalize({}, done));
  const drag = (list: ReactTestInstance, at: number, by: number) => {
    hold(list, at, by);
    letGo(list, at);
  };
  const outcomes = () =>
    recorded.mock.calls.map(([name, facts]) => [name, facts]);
  const measured = (rows: ReactTestInstance[]) =>
    rows.forEach((row, index) =>
      row.props.onLayout({
        nativeEvent: { layout: { y: index * 52, height: 52 } },
      }),
    );

  it("drops it where it was let go, and holds one that didn't go far", () => {
    const { list, onMove, rows } = listed();
    measured(rows);
    drag(list, 0, 10);
    expect(onMove).not.toHaveBeenCalled();
    drag(list, 0, 110);
    expect(onMove).toHaveBeenCalledWith(0, 2);
  });

  it("holds the screen still under a row, and says where it landed", () => {
    const lock = vi.fn();
    const Agenda = () => {
      const [rows, setRows] = useState(ROWS);
      const onMove = (from: number, to: number) =>
        setRows((now) => {
          const next = now.filter((_, index) => index !== from);
          next.splice(to, 0, now[from]!);
          return next;
        });
      return (
        <ScrollLockProvider value={lock}>
          <PhoneList label="Agenda items" rows={rows} movable onMove={onMove} />
        </ScrollLockProvider>
      );
    };
    const list = draw(Agenda, {});
    measured(rowsOf(list));
    drag(list, 0, 110);
    expect(lock.mock.calls).toEqual([[true], [false]]);
    expect(selectionHaptic).toHaveBeenCalledTimes(1);
    expect(said).toHaveBeenCalledWith("Formal moves, 3 of 3");
    expect(outcomes()).toEqual([
      [
        "reorder-ended",
        { list: "Agenda items", what: "row", how: "drag", outcome: "moved" },
      ],
    ]);
  });

  it("gives the screen its scrolling back when a held list goes", () => {
    const lock = vi.fn();
    const rows = { label: "Agenda items", rows: ROWS, onMove: vi.fn() };
    let hide = () => {};
    const Page = () => {
      const [movable, setMovable] = useState(true);
      hide = () => setMovable(false);
      return (
        <ScrollLockProvider value={lock}>
          <PhoneList {...rows} movable={movable} />
        </ScrollLockProvider>
      );
    };
    const list = draw(Page, {});
    const finger = gestureOf(list, 0);
    hold(list, 0, 110);
    act(() => hide());
    expect(lock.mock.calls).toEqual([[true], [false]]);
    act(() => finger.onFinalize({}, true));
    expect(rows.onMove).not.toHaveBeenCalled();
  });

  it("moves nothing when the phone takes the finger away", () => {
    const { list, onMove, rows } = listed();
    measured(rows);
    hold(list, 0, 110);
    letGo(list, 0, false);
    expect(onMove).not.toHaveBeenCalled();
    expect(outcomes()[0]![1]).toMatchObject({ outcome: "cancelled" });
  });

  it("lets a row go when someone else changes the list under it", () => {
    const onMove = vi.fn();
    let change = () => {};
    const Agenda = () => {
      const [rows, setRows] = useState(ROWS);
      change = () => setRows(ROWS.slice(1));
      return (
        <PhoneList label="Agenda items" rows={rows} movable onMove={onMove} />
      );
    };
    const list = draw(Agenda, {});
    measured(rowsOf(list));
    hold(list, 1, 60);
    act(() => change());
    letGo(list, 1);
    expect(onMove).not.toHaveBeenCalled();
    expect(outcomes()).toHaveLength(1);
    expect(outcomes()[0]![1]).toMatchObject({ outcome: "list-changed" });
  });

  it("holds one row at a time", () => {
    const { list, onMove, rows } = listed();
    measured(rows);
    hold(list, 0, 20);
    hold(list, 2, -110);
    letGo(list, 2);
    expect(onMove).not.toHaveBeenCalled();
    act(() => gestureOf(list, 0).onUpdate({ translationY: 110 }));
    letGo(list, 0);
    expect(onMove).toHaveBeenCalledExactlyOnceWith(0, 2);
  });

  it("says nothing of a drop the list refused", () => {
    const { list, rows } = listed();
    measured(rows);
    drag(list, 2, -60);
    act(() => void vi.runAllTimers());
    expect(selectionHaptic).not.toHaveBeenCalled();
    expect(said).not.toHaveBeenCalled();
    expect(outcomes()[0]![1]).toMatchObject({ outcome: "refused" });
  });

  it("moves one place by a screen reader, past neither end", () => {
    const { list, onMove } = listed();
    const [first, second, last] = [0, 1, 2].map(
      (at) =>
        heard(list).filter(
          ({ props }) => props.accessibilityLabel === ROWS[at]!.label,
        )[0]!,
    );
    const offers = (row: ReactTestInstance) =>
      row.props.accessibilityActions.map(({ name }: { name: string }) => name);
    expect(offers(first!)).toEqual(["moveDown"]);
    expect(offers(second!)).toEqual(["moveUp", "moveDown"]);
    expect(offers(last!)).toEqual(["moveUp"]);
    act(() =>
      second!.props.onAccessibilityAction({
        nativeEvent: { actionName: "moveUp" },
      }),
    );
    expect(onMove).toHaveBeenCalledWith(1, 0);
    expect(said).toHaveBeenCalledWith("A second washer, 1 of 3");
  });

  describe("a heading with its rows", () => {
    // Officers [president treasurer] Members [pledges] Archive []
    const GROUPS = [
      "Officers",
      "president",
      "treasurer",
      "Members",
      "pledges",
      "Archive",
    ].map((title) => ({
      key: title,
      label: title,
      title,
      heading: /^[A-Z]/.test(title),
    }));
    const grouped = (more: object = {}) => {
      const onMoveGroup = vi.fn();
      const made = listed({ rows: GROUPS, onMoveGroup, ...more });
      measured(made.rows);
      return { ...made, onMoveGroup };
    };
    const opacities = (list: ReactTestInstance) =>
      rowsOf(list).map(
        ({ props }) => Object.assign({}, ...props.style.flat()).opacity,
      );

    it("folds only the group held, and says how many go with it", () => {
      const { list } = grouped();
      hold(list, 0, 3);
      expect(opacities(list)).toEqual([1, 1, 1, 1, 1, 1]);
      act(() => gestureOf(list, 0).onUpdate({ translationY: 20 }));
      expect(opacities(list)).toEqual([1, 0, 0, 1, 1, 1]);
      expect(words(list).join(" ")).toMatch(/Officers\s+2 president/);
      letGo(list, 0);
      expect(words(list).join(" ")).not.toMatch(/2/);
    });

    it("moves the group to its place among the headings", () => {
      const { list, onMove, onMoveGroup } = grouped();
      drag(list, 0, 104);
      expect(onMoveGroup).toHaveBeenCalledExactlyOnceWith(0, 1);
      expect(onMove).not.toHaveBeenCalled();
    });

    describe("on a screen that scrolls", () => {
      const scrollBy = vi.fn();
      const view = { current: { scrollTo: scrollBy } };
      /** The list starts at the top of a screen that shows 200 of it. */
      const Screen = ({ keys = GROUPS }: { keys?: typeof GROUPS }) => (
        <DragScrollProvider
          value={
            {
              view,
              y: { get: () => 0 },
              top: 0,
              bottom: 0,
            } as unknown as DragScroll
          }
        >
          <PhoneList
            label="Officers"
            rows={keys}
            movable
            onMove={vi.fn()}
            onMoveGroup={onMoveGroup}
          />
        </DragScrollProvider>
      );
      const onMoveGroup = vi.fn();
      beforeEach(() => {
        vi.mocked(measure).mockReturnValue({
          x: 0,
          y: 0,
          width: 300,
          height: 200,
          pageX: 0,
          pageY: 0,
        });
      });
      afterEach(() => void vi.mocked(measure).mockReturnValue(null));
      /** So many of the screen's frames go by. */
      const frames = (count: number) => {
        const [frame] = vi.mocked(useFrameCallback).mock.lastCall!;
        for (let at = 0; at < count; at += 1)
          frame({ timeSincePreviousFrame: 16 } as FrameInfo);
      };
      const reached = () => vi.mocked(scrollTo).mock.lastCall?.[2] ?? 0;

      it("scrolls it while held near the foot, as far as the last place", () => {
        const list = draw(Screen, {});
        measured(rowsOf(list));
        frames(10);
        expect(scrollTo).not.toHaveBeenCalled();
        hold(list, 0, 195);
        frames(4);
        const soon = reached();
        expect(soon).toBeGreaterThan(0);
        frames(300);
        const end = reached();
        expect(end).toBeGreaterThan(soon);
        expect(end).toBeLessThan(GROUPS.length * 52);
        frames(50);
        expect(reached()).toBe(end);
        letGo(list, 0);
        expect(onMoveGroup).toHaveBeenCalledExactlyOnceWith(0, 2);
      });

      it("scrolls just enough to show the group it dropped", () => {
        let move = () => {};
        const Moving = () => {
          const [keys, setKeys] = useState(GROUPS);
          move = () =>
            setKeys([...GROUPS.slice(3, 5), ...GROUPS.slice(0, 3), GROUPS[5]!]);
          return <Screen keys={keys} />;
        };
        const list = draw(Moving, {});
        measured(rowsOf(list));
        drag(list, 0, 104);
        expect(scrollBy).not.toHaveBeenCalled();
        act(() => move());
        // Its last row, the fifth, ends at the foot of what shows.
        const [{ y }] = scrollBy.mock.lastCall as [{ y: number }];
        expect(y).toBeGreaterThanOrEqual(5 * 52 - 200);
        expect(y).toBeLessThan(2 * 52);
      });
    });

    it("stays behind a heading that is fixed", () => {
      const rows = GROUPS.map((row, at) =>
        at ? row : { ...row, fixed: true },
      );
      const { list, onMoveGroup } = grouped({ rows });
      // The first grip is the president's: Officers has none.
      drag(list, 2, -500);
      expect(onMoveGroup).not.toHaveBeenCalled();
      drag(list, 4, -500);
      expect(onMoveGroup).toHaveBeenCalledExactlyOnceWith(5, 0);
    });

    it("moves a heading alone in a list that keeps no groups", () => {
      const { list, onMove } = grouped({ onMoveGroup: undefined });
      hold(list, 0, 60);
      expect(opacities(list)).toEqual([1, 1, 1, 1, 1, 1]);
      letGo(list, 0);
      expect(onMove).toHaveBeenCalledExactlyOnceWith(0, 1);
    });
  });

  it("offers no move while a write is out", () => {
    const { list } = listed({ waiting: true });
    expect(
      heard(list).flatMap(({ props }) => props.accessibilityActions),
    ).toEqual([]);
  });
});
