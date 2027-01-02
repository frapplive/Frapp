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

const onMove = vi.fn<(from: number, to: number) => boolean | void>();
const onMoveGroup = vi.fn<(from: number, to: number) => boolean | void>();

function List({
  keys = LIST,
  disabled = false,
}: {
  keys?: string[];
  disabled?: boolean;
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
    <ul>
      {keys.map((key, index) => (
        <li
          key={key}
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

beforeEach(() => {
  vi.useFakeTimers();
  onMove.mockReset();
  onMoveGroup.mockReset();
  recorded.mockReset();
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      const at = rows().indexOf(this);
      return new DOMRect(0, at * HEIGHT, 200, HEIGHT);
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
    fireEvent.pointerMove(rows()[0]!, { ...press, clientX: 5, clientY: 90 });
    letGo(0);
    expect(onMoveGroup).not.toHaveBeenCalled();
  });

  it("back on its own place", () => {
    render(<List />);
    hold(0, 10);
    letGo(0);
    expect(onMoveGroup).not.toHaveBeenCalled();
    expect(outcomes()).toEqual([["group", "same-place"]]);
  });
});

it("moves a group one place with its grip's arrows, past neither end", () => {
  render(<List />);
  const grip = (label: string) =>
    screen.getByRole("button", { name: `Reorder ${label}` });
  fireEvent.keyDown(grip("Officers"), { key: "ArrowUp" });
  fireEvent.keyDown(grip("Archive"), { key: "ArrowDown" });
  expect(onMoveGroup).not.toHaveBeenCalled();
  fireEvent.keyDown(grip("Members"), { key: "ArrowUp" });
  expect(onMoveGroup).toHaveBeenCalledExactlyOnceWith(3, 0);
});
