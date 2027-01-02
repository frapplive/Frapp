import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDragList } from "@repo/ui/web/drag-list";

/**
 * Dragging a list on web, with what a page gives it: a pointer, Escape and a
 * list that redraws. Where a row lands is `drag-list.spec.ts` in the kit.
 */
const recorded = vi.hoisted(() => vi.fn());
vi.mock("@repo/observability/identified-posthog", () => ({
  captureUiEvent: recorded,
}));

/** Officers [president, treasurer], Members [pledges], Archive []: a capital is a heading. */
const LIST = [
  "Officers",
  "president",
  "treasurer",
  "Members",
  "pledges",
  "Archive",
];
const HEIGHT = 30;
/** How much of it shows, in what scrolls it. */
const SHOWN = 100;

const onMove = vi.fn<(from: number, to: number) => boolean | void>();
const onMoveGroup = vi.fn<(from: number, to: number) => boolean | void>();

function List({
  keys = LIST,
  disabled = false,
  anew = false,
}: {
  keys?: string[];
  disabled?: boolean;
  /** Draws a row that moved as a new one, as a list nested in its groups can. */
  anew?: boolean;
}) {
  const drag = useDragList({
    list: "Things",
    rows: keys.map((key) => ({
      key,
      head: /^[A-Z]/.test(key) ? "moves" : undefined,
    })),
    onMove,
    onMoveGroup,
    disabled,
  });
  return (
    <ul style={{ overflowY: "auto" }}>
      {keys.map((key, index) => (
        <li
          key={anew ? `${index} ${key}` : key}
          ref={drag.rowRef(index)}
          style={drag.rowStyle(index)}
          aria-current={drag.dragging === index}
          {...drag.rowDragProps(index, key)}
        >
          <button type="button" {...drag.handleProps(index, key)} />
        </li>
      ))}
    </ul>
  );
}

const rows = () => screen.getAllByRole("listitem", { hidden: true });
const scroller = () => screen.getByRole("list");
const press = { button: 0, buttons: 1, pointerId: 1, pointerType: "mouse" };
const hold = (at: number, by: number) => {
  const row = rows()[at]!;
  const clientY = at * HEIGHT + 10;
  fireEvent.pointerDown(row, { ...press, clientX: 5, clientY });
  fireEvent.pointerMove(row, { ...press, clientX: 5, clientY: clientY + by });
};
const letGo = (at: number) => fireEvent.pointerUp(rows()[at]!, press);
const outcomes = () =>
  recorded.mock.calls.map(([, facts]) => [facts.what, facts.outcome]);
const held = () => rows().findIndex((row) => row.ariaCurrent === "true");
const grip = (label: string) =>
  screen.getByRole("button", { name: `Reorder ${label}`, hidden: true });

beforeEach(() => {
  vi.useFakeTimers();
  onMove.mockReset();
  onMoveGroup.mockReset();
  recorded.mockReset();
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      const at = rows().indexOf(this);
      return at < 0
        ? new DOMRect(0, 0, 200, SHOWN)
        : new DOMRect(0, at * HEIGHT - scroller().scrollTop, 200, HEIGHT);
    },
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("folds only the group held, and makes room for it between the others", () => {
  render(<List />);
  hold(0, 65);
  expect(held()).toBe(0);
  expect(rows().map((row) => row.style.visibility === "hidden")).toEqual(
    LIST.map((key) => key === "president" || key === "treasurer"),
  );
  // Members and its channel close up behind it, by all three of its rows.
  expect(rows()[3]!.style.transform).toBe(`translateY(-${HEIGHT * 3}px)`);
  // Archive is under it still: only its folded rows are gone.
  expect(rows()[5]!.style.transform).toBe(`translateY(-${HEIGHT * 2}px)`);
  letGo(0);
  expect(onMoveGroup).toHaveBeenCalledExactlyOnceWith(0, 1);
  expect(onMove).not.toHaveBeenCalled();
  expect(outcomes()).toEqual([["group", "moved"]]);
});

it("stays where it was let go until the list redraws", () => {
  const { rerender } = render(<List />);
  hold(1, 35);
  letGo(1);
  expect(onMove).toHaveBeenCalledExactlyOnceWith(1, 2);
  expect(held()).toBe(1);
  rerender(
    <List keys={["Officers", "treasurer", "president", ...LIST.slice(3)]} />,
  );
  expect(held()).toBe(-1);
});

it("goes back if the list doesn't redraw, or doesn't take the move", () => {
  render(<List />);
  hold(1, 35);
  letGo(1);
  act(() => void vi.runOnlyPendingTimers());
  expect(held()).toBe(-1);
  onMove.mockReturnValue(false);
  hold(1, 35);
  letGo(1);
  expect(held()).toBe(-1);
  expect(outcomes().at(-1)).toEqual(["row", "refused"]);
});

describe("lets go and moves nothing", () => {
  it("on Escape, which closes nothing else", () => {
    const close = vi.fn();
    render(
      <div onKeyDown={close}>
        <List />
      </div>,
    );
    hold(0, 65);
    fireEvent.keyDown(rows()[0]!, { key: "Escape" });
    expect(held()).toBe(-1);
    letGo(0);
    expect(onMoveGroup).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    expect(outcomes()).toEqual([["group", "cancelled"]]);
  });

  it("when someone else changes the list under it", () => {
    const { rerender } = render(<List />);
    hold(0, 65);
    rerender(<List keys={LIST.slice(0, 5)} />);
    expect(held()).toBe(-1);
    letGo(0);
    expect(onMoveGroup).not.toHaveBeenCalled();
    expect(outcomes()).toEqual([["group", "list-changed"]]);
  });

  it("when the list stops moving under it", () => {
    const { rerender } = render(<List />);
    hold(0, 65);
    rerender(<List disabled />);
    expect(held()).toBe(-1);
    letGo(0);
    expect(onMoveGroup).not.toHaveBeenCalled();
    expect(outcomes()).toEqual([["group", "cancelled"]]);
    // Nothing of it is left to scroll the list back later.
    scroller().scrollTop = 40;
    rerender(<List />);
    expect(scroller().scrollTop).toBe(40);
  });

  it("back on its own place", () => {
    render(<List />);
    hold(0, 10);
    letGo(0);
    expect(onMoveGroup).not.toHaveBeenCalled();
    expect(outcomes()).toEqual([["group", "same-place"]]);
  });
});

describe("scrolls what it is in", () => {
  it("while held near the foot of what shows, as far as the last place", () => {
    render(<List />);
    hold(0, 85);
    act(() => void vi.advanceTimersByTime(60));
    const soon = scroller().scrollTop;
    expect(soon).toBeGreaterThan(0);
    act(() => void vi.advanceTimersByTime(5000));
    const end = scroller().scrollTop;
    expect(end).toBeGreaterThan(soon);
    act(() => void vi.advanceTimersByTime(1000));
    expect(scroller().scrollTop).toBe(end);
    letGo(0);
    expect(onMoveGroup).toHaveBeenCalledExactlyOnceWith(0, 2);
  });

  it("no further once it is let go", () => {
    render(<List />);
    hold(0, 85);
    act(() => void vi.advanceTimersByTime(200));
    fireEvent.keyDown(rows()[0]!, { key: "Escape" });
    const left = scroller().scrollTop;
    act(() => void vi.advanceTimersByTime(1000));
    expect(scroller().scrollTop).toBe(left);
  });

  it("just enough to show the group it dropped", () => {
    const { rerender } = render(<List />);
    hold(0, 65);
    letGo(0);
    expect(scroller().scrollTop).toBe(0);
    rerender(
      <List keys={[...LIST.slice(3, 5), ...LIST.slice(0, 3), "Archive"]} />,
    );
    // Its last row, the fifth, ends at the foot of what shows.
    expect(scroller().scrollTop).toBeGreaterThanOrEqual(5 * HEIGHT - SHOWN);
    expect(scroller().scrollTop).toBeLessThan(2 * HEIGHT);
  });
});

describe("by its grip's arrows", () => {
  it("moves a group one place, past neither end", () => {
    render(<List />);
    fireEvent.keyDown(grip("Officers"), { key: "ArrowUp" });
    fireEvent.keyDown(grip("Archive"), { key: "ArrowDown" });
    expect(onMoveGroup).not.toHaveBeenCalled();
    fireEvent.keyDown(grip("Members"), { key: "ArrowUp" });
    expect(onMoveGroup).toHaveBeenCalledExactlyOnceWith(3, 0);
  });

  const moved = ["Officers", "treasurer", "president", ...LIST.slice(3)];

  it.each([
    ["the same row", false],
    ["a new one", true],
  ])("keeps the keyboard on %s, through a move and its Undo", (_, anew) => {
    const { rerender } = render(<List anew={anew} />);
    act(() => grip("president").focus());
    fireEvent.keyDown(grip("president"), { key: "ArrowDown" });
    rerender(<List anew={anew} keys={moved} />);
    expect(grip("president")).toHaveFocus();
    rerender(<List anew={anew} />);
    expect(grip("president")).toHaveFocus();
  });

  it("takes no focus back once the keyboard has left it", () => {
    const { rerender } = render(<List />);
    act(() => grip("president").focus());
    fireEvent.keyDown(grip("president"), { key: "ArrowDown" });
    act(() => grip("president").blur());
    rerender(<List keys={moved} />);
    expect(document.body).toHaveFocus();
  });
});
