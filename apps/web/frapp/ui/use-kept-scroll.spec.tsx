import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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
