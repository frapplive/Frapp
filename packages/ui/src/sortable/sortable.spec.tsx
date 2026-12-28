import { type ReactNode, useState } from "react";
import { AccessibilityInfo } from "react-native";
import { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  words,
} from "../../testing/parts";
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
// A drag needs a finger: a spec runs what it was given.
vi.mock("react-native-gesture-handler", () => {
  type Call = (event?: { translationY: number }) => void;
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
  let frames: (() => void)[] = [];
  beforeEach(() => {
    vi.clearAllMocks();
    said.mockImplementation(() => {});
    frames = [];
    vi.stubGlobal("requestAnimationFrame", (run: () => void) =>
      frames.push(run),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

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
  const drag = (list: ReactTestInstance, at: number, by: number) => {
    const calls = gestureOf(list, at);
    calls.onBegin();
    calls.onUpdate({ translationY: by });
    act(() => calls.onFinalize());
  };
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
    frames.forEach((run) => run());
    expect(selectionHaptic).toHaveBeenCalledTimes(1);
    expect(said).toHaveBeenCalledWith("Formal moves, 3 of 3");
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
    gestureOf(list, 0).onBegin();
    act(() => hide());
    expect(lock.mock.calls).toEqual([[true], [false]]);
  });

  it("says nothing of a drop the list refused", () => {
    const { list, rows } = listed();
    measured(rows);
    drag(list, 2, -60);
    frames.forEach((run) => run());
    expect(selectionHaptic).not.toHaveBeenCalled();
    expect(said).not.toHaveBeenCalled();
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

  it("offers no move while a write is out", () => {
    const { list } = listed({ waiting: true });
    expect(
      heard(list).flatMap(({ props }) => props.accessibilityActions),
    ).toEqual([]);
  });
});
