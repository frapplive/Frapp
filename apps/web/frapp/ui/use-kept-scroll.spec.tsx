import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageAddressContext } from "@repo/ui/web/page-move";
import { PaneBody } from "./pane";
import { PaneFrameContext, type PaneFrame } from "./pane-frame";

/**
 * A list is scrolled where it was left (#8644). jsdom lays nothing out, so
 * the box's own scroll is played here: 40 a row in a box of 100, clamped as
 * a browser clamps it.
 */
const ROW = 40;
const BOX = 100;
const tops = new WeakMap<Element, number>();
const endOf = (node: Element) =>
  Math.max(0, node.querySelectorAll("li").length * ROW - BOX);

vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(BOX);
vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(
  function (this: HTMLElement) {
    return this.querySelectorAll("li").length * ROW;
  },
);
vi.spyOn(Element.prototype, "scrollTop", "get").mockImplementation(function (
  this: Element,
) {
  return Math.min(tops.get(this) ?? 0, endOf(this));
});
vi.spyOn(Element.prototype, "scrollTop", "set").mockImplementation(function (
  this: Element,
  value: number,
) {
  tops.set(this, Math.min(value, endOf(this)));
});

function List({
  keep,
  fresh,
  rows,
}: {
  keep?: string;
  fresh?: boolean;
  rows: number;
}) {
  return (
    <PaneBody keep={keep} fresh={fresh} data-testid="box">
      <ul>
        {Array.from({ length: rows }, (_, at) => (
          <li key={at} />
        ))}
      </ul>
    </PaneBody>
  );
}

const box = () => screen.getByTestId("box");
const scrollTo = (top: number) => {
  box().scrollTop = top;
  fireEvent.scroll(box());
};
/** Lets a MutationObserver say what changed. */
const settle = () => act(async () => {});

afterEach(cleanup);

describe("a list that keeps its place", () => {
  it("opens where it was scrolled", () => {
    const first = render(<List keep="photos" rows={50} />);
    scrollTo(800);
    first.unmount();
    render(<List keep="photos" rows={50} />);
    expect(box().scrollTop).toBe(800);
  });

  it("waits for rows still loading, and keeps the place meanwhile", async () => {
    const first = render(<List keep="photos" rows={50} />);
    scrollTo(800);
    first.unmount();
    const again = render(<List keep="photos" rows={0} />);
    fireEvent.scroll(box());
    again.rerender(<List keep="photos" rows={10} />);
    await settle();
    expect(box().scrollTop).toBe(300);
    fireEvent.scroll(box());
    again.rerender(<List keep="photos" rows={50} />);
    await settle();
    expect(box().scrollTop).toBe(800);
  });

  it("stops at the member's own scroll", async () => {
    const first = render(<List keep="photos" rows={50} />);
    scrollTo(800);
    first.unmount();
    const again = render(<List keep="photos" rows={10} />);
    fireEvent.wheel(box());
    scrollTo(40);
    again.rerender(<List keep="photos" rows={50} />);
    await settle();
    expect(box().scrollTop).toBe(40);
  });

  it("leaves a row something else scrolled to where it is", async () => {
    const first = render(<List keep="tasks" rows={50} />);
    scrollTo(800);
    first.unmount();
    const again = render(<List keep="tasks" rows={10} />);
    // A held row, scrolled to once its section drew.
    again.rerender(<List keep="tasks" rows={30} />);
    box().scrollTop = 500;
    await settle();
    again.rerender(<List keep="tasks" rows={50} />);
    await settle();
    expect(box().scrollTop).toBe(500);
  });

  it("gives each view in the same box its own place", () => {
    const list = render(<List keep="calendar:schedule" rows={50} />);
    scrollTo(600);
    list.rerender(<List keep="calendar:month" rows={50} />);
    expect(box().scrollTop).toBe(0);
    list.rerender(<List keep="calendar:schedule" rows={50} />);
    expect(box().scrollTop).toBe(600);
  });

  it("goes to its top for a link to what is there, open or not", async () => {
    const first = render(<List keep="directory" rows={50} />);
    scrollTo(800);
    first.rerender(<List keep="directory" fresh rows={50} />);
    expect(box().scrollTop).toBe(0);
    // The mark comes off the address.
    first.rerender(<List keep="directory" rows={50} />);
    expect(box().scrollTop).toBe(0);
    scrollTo(800);
    first.unmount();
    const again = render(<List keep="directory" fresh rows={0} />);
    again.rerender(<List keep="directory" rows={50} />);
    await settle();
    expect(box().scrollTop).toBe(0);
  });

  it("opens at the top with no name", () => {
    const first = render(<List rows={50} />);
    scrollTo(800);
    first.unmount();
    render(<List rows={50} />);
    expect(box().scrollTop).toBe(0);
  });
});

/** An event gone back to is where it was left (#9526). */
describe("a record's body", () => {
  function Record({ at, back }: { at: string; back: boolean }) {
    return (
      <PageAddressContext
        value={{
          pathname: "/events",
          search: new URLSearchParams(at) as never,
        }}
      >
        <PaneFrameContext value={{ cameBack: () => back } as PaneFrame}>
          <List rows={50} />
        </PaneFrameContext>
      </PageAddressContext>
    );
  }

  it("opens at its top, and where it was left once gone back to", () => {
    const first = render(<Record at="event=e1" back={false} />);
    scrollTo(300);
    first.unmount();
    const next = render(<Record at="event=e2" back={false} />);
    expect(box().scrollTop).toBe(0);
    next.unmount();
    const back = render(<Record at="event=e1" back />);
    expect(box().scrollTop).toBe(300);
    back.unmount();
    render(<Record at="event=e1" back={false} />);
    expect(box().scrollTop).toBe(0);
  });

  it("opens at its top once gone back to, where it wasn't scrolled this time", () => {
    const first = render(<Record at="event=e4" back={false} />);
    scrollTo(300);
    first.unmount();
    render(<Record at="event=e4" back={false} />).unmount();
    render(<Record at="event=e4" back />);
    expect(box().scrollTop).toBe(0);
  });

  it("keeps its place as a mark is taken off its address", () => {
    const first = render(<Record at="event=e3&attend=1" back={false} />);
    scrollTo(300);
    first.rerender(<Record at="event=e3" back={false} />);
    expect(box().scrollTop).toBe(300);
    first.unmount();
    render(<Record at="event=e3" back />);
    expect(box().scrollTop).toBe(300);
  });
});

/**
 * A page moved to the side is drawn narrower, its rows taller, and back in the
 * middle as it was (#9526). Laid out here as a browser would: a wall beside
 * the rows that stays put where the box is wide and stands over them where it
 * isn't, and rows twice as tall.
 */
describe("a list drawn at another width and back", () => {
  const WALL = 300;
  let width = 1000;
  let shown = true;
  let report: () => void = () => {};
  /** How much taller the rows are until the page has measured itself. */
  let unmeasured = 0;
  const narrow = () => width < 500;
  const rowsTop = () => (narrow() ? WALL : 0) + unmeasured;
  const rowHeight = () => (narrow() ? ROW * 2 : ROW);
  const whole = (node: Element) =>
    rowsTop() + node.querySelectorAll("li").length * rowHeight();
  const rect = (top: number, height: number) =>
    ({ top, height, bottom: top + height }) as DOMRect;

  function Wall({ rows }: { rows: number }) {
    return (
      <PaneBody keep="calendar" data-testid="box">
        <div data-testid="columns">
          <div data-testid="wall" />
          <Rows rows={rows} />
        </div>
      </PaneBody>
    );
  }
  const Rows = ({ rows }: { rows: number }) => (
    <ul>
      {Array.from({ length: rows }, (_, at) => (
        <li key={at} />
      ))}
    </ul>
  );

  /** The box is drawn at `to`, 0 for out of sight, and the browser says so. */
  const drawAt = (to: number) => {
    shown = to > 0;
    if (shown) width = to;
    act(() => report());
  };

  beforeEach(() => {
    width = 1000;
    shown = true;
    unmeasured = 0;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(next: () => void) {
          report = next;
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    const spy = (name: "clientWidth" | "clientHeight", of: () => number) =>
      vi
        .spyOn(
          name === "clientHeight" ? HTMLElement.prototype : Element.prototype,
          name,
          "get",
        )
        .mockImplementation(() => (shown ? of() : 0));
    spy("clientWidth", () => width);
    spy("clientHeight", () => BOX);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(
      function (this: HTMLElement) {
        return whole(this);
      },
    );
    vi.spyOn(Element.prototype, "scrollTop", "get").mockImplementation(
      function (this: Element) {
        return shown ? Math.min(tops.get(this) ?? 0, whole(this) - BOX) : 0;
      },
    );
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        if (this === box()) return rect(0, BOX);
        const from = -box().scrollTop;
        if (this.tagName === "LI") {
          const at = [...this.parentElement!.children].indexOf(this);
          return rect(from + rowsTop() + at * rowHeight(), rowHeight());
        }
        if (this.tagName === "UL") return rect(from + rowsTop(), whole(box()));
        if (this === screen.getByTestId("wall"))
          return rect(narrow() ? from : 0, WALL);
        return rect(from, whole(box()));
      },
    );
    const style = window.getComputedStyle;
    vi.spyOn(window, "getComputedStyle").mockImplementation((node) =>
      (node as HTMLElement).dataset?.testid === "wall" && !narrow()
        ? ({ position: "sticky", display: "block" } as CSSStyleDeclaration)
        : style(node),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    cleanup();
    vi.mocked(window.getComputedStyle).mockRestore();
    vi.mocked(Element.prototype.getBoundingClientRect).mockRestore();
  });

  /** The row at the top, and how far past its top the box is. */
  const atTop = () => {
    const into = box().scrollTop - rowsTop();
    return [Math.floor(into / rowHeight()), into % rowHeight()];
  };

  it("keeps the row at its top, and is where it was left once it is back", () => {
    render(<Wall rows={50} />);
    scrollTo(710);
    expect(atTop()).toEqual([17, 30]);
    drawAt(364);
    expect(atTop()).toEqual([17, 30]);
    // The browser says it moved, which is no one's scroll.
    fireEvent.scroll(box());
    drawAt(0);
    drawAt(364);
    drawAt(1000);
    expect(box().scrollTop).toBe(710);
  });

  it("puts back what the browser moved as it drew the rows again", () => {
    render(<Wall rows={50} />);
    scrollTo(710);
    width = 364;
    scrollTo(900);
    expect(atTop()).toEqual([17, 30]);
    width = 1000;
    scrollTo(500);
    expect(box().scrollTop).toBe(710);
  });

  it("is where someone scrolled it to at the side", () => {
    render(<Wall rows={50} />);
    scrollTo(710);
    drawAt(364);
    fireEvent.wheel(box());
    scrollTo(WALL + 5 * ROW * 2 + 10);
    drawAt(1000);
    expect(atTop()).toEqual([5, 10]);
  });

  it("is at the same row when it is drawn again, at the side and then whole", () => {
    const first = render(<Wall rows={50} />);
    scrollTo(710);
    drawAt(364);
    first.unmount();
    const side = render(<Wall rows={50} />);
    expect(atTop()).toEqual([17, 30]);
    fireEvent.scroll(box());
    side.unmount();
    const again = render(<Wall rows={50} />);
    expect(atTop()).toEqual([17, 30]);
    fireEvent.scroll(box());
    drawAt(1000);
    expect(box().scrollTop).toBe(710);
    again.unmount();
    render(<Wall rows={50} />);
    expect(box().scrollTop).toBe(710);
  });

  it("is where it was whole, drawn whole again after it was at the side", () => {
    const first = render(<Wall rows={50} />);
    scrollTo(710);
    drawAt(364);
    first.unmount();
    width = 1000;
    render(<Wall rows={50} />);
    expect(box().scrollTop).toBe(710);
  });

  it("is at the same row once a page that is drawn again has measured itself", () => {
    const first = render(<Wall rows={50} />);
    scrollTo(710);
    drawAt(364);
    first.unmount();
    unmeasured = 4000;
    const side = render(<Wall rows={50} />);
    // The browser moves it as what was over the rows is gone.
    unmeasured = 0;
    scrollTo(900);
    expect(atTop()).toEqual([17, 30]);
    fireEvent.scroll(box());
    side.unmount();
    render(<Wall rows={50} />);
    expect(atTop()).toEqual([17, 30]);
  });

  it("is where it was last scrolled to, at whichever width", () => {
    const first = render(<Wall rows={50} />);
    scrollTo(710);
    drawAt(364);
    fireEvent.wheel(box());
    scrollTo(WALL + 5 * ROW * 2 + 10);
    drawAt(1000);
    first.unmount();
    render(<Wall rows={50} />);
    expect(atTop()).toEqual([5, 10]);
  });

  it("stays at its top", () => {
    render(<Wall rows={50} />);
    scrollTo(0);
    drawAt(364);
    drawAt(1000);
    expect(box().scrollTop).toBe(0);
  });
});
