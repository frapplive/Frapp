// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { scrollWithin } from "@repo/ui/web/scroll-within";

/**
 * A jump scrolls only its own list, never the window frame or panes around
 * it (the jump to unread that shifted the whole app, #6450).
 */

afterEach(() => {
  document.body.innerHTML = "";
});

/** A 100px-tall list of 20px rows, scrolled to `scrollTop`, inside a frame. */
function list(scrollTop: number) {
  const frame = document.createElement("div");
  const box = document.createElement("div");
  frame.append(box);
  document.body.append(frame);
  Object.defineProperties(box, {
    clientHeight: { value: 100 },
    scrollHeight: { value: 400 },
    clientTop: { value: 0 },
  });
  box.scrollTop = scrollTop;
  box.getBoundingClientRect = () => ({ top: 50 }) as DOMRect;
  box.scrollTo = vi.fn() as never;
  frame.scrollTo = vi.fn() as never;
  /** The row at `index`, laid out where the list's scroll puts it. */
  const row = (index: number) => {
    const node = document.createElement("div");
    box.append(node);
    node.getBoundingClientRect = () =>
      ({ top: 50 + index * 20 - scrollTop, height: 20 }) as DOMRect;
    return node;
  };
  return { frame, box, row };
}

describe("scrollWithin", () => {
  it("centres the row in its own list and leaves the frame alone", () => {
    const { frame, box, row } = list(0);
    scrollWithin(row(10), { block: "center", container: box });
    expect(box.scrollTo).toHaveBeenCalledWith({ top: 160, behavior: "auto" });
    expect(frame.scrollTo).not.toHaveBeenCalled();
  });

  it("stops at the list's end instead of scrolling past it", () => {
    const { box, row } = list(0);
    scrollWithin(row(19), { block: "center", container: box });
    expect(box.scrollTo).toHaveBeenCalledWith({ top: 300, behavior: "auto" });
  });

  it("puts a row at the top for start", () => {
    const { box, row } = list(100);
    scrollWithin(row(2), { block: "start", container: box });
    expect(box.scrollTo).toHaveBeenCalledWith({ top: 40, behavior: "auto" });
  });

  it("doesn't move for nearest when the row is already in view", () => {
    const { box, row } = list(0);
    scrollWithin(row(2), { container: box });
    expect(box.scrollTo).not.toHaveBeenCalled();
  });

  it("finds the nearest list that scrolls when none is named", () => {
    const { frame, box, row } = list(0);
    box.style.overflowY = "auto";
    frame.style.overflowY = "hidden";
    scrollWithin(row(10), { block: "center" });
    expect(box.scrollTo).toHaveBeenCalledWith({ top: 160, behavior: "auto" });
    expect(frame.scrollTo).not.toHaveBeenCalled();
  });

  it("does nothing without a row", () => {
    const { box } = list(0);
    scrollWithin(null, { container: box });
    expect(box.scrollTo).not.toHaveBeenCalled();
  });
});
