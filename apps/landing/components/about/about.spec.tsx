// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { RELEASE_NOTES } from "@repo/validation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FRONT_PAGE } from "./front-page";
import { Lake } from "./lake";

describe("the newspaper in the diner", () => {
  const { month, lead, rest } = FRONT_PAGE;
  const thatMonth = RELEASE_NOTES.filter(
    ({ date }) =>
      new Date(date).toLocaleDateString("en-US", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }) === month,
  );

  it.each([lead, ...rest])(
    "has a line What's new had that month: %s",
    (line) => {
      const lines = thatMonth.flatMap(({ changes, web = [], phone = [] }) => [
        ...changes,
        ...web,
        ...phone,
      ]);
      expect(lines).toContain(line);
    },
  );
});

describe("the jump into the lake", () => {
  let root: ReturnType<typeof createRoot>;
  let still: boolean;
  /** Tells the page whether the middle of the lake is on screen. */
  let scroll: (seen: boolean) => void;
  beforeEach(() => {
    still = false;
    const watching = new Map<Element, (seen: boolean) => void>();
    scroll = (seen) => watching.forEach((tell) => tell(seen));
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", () => ({ matches: still }));
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        seen = new Set<Element>();
        constructor(private told: (entries: object[]) => void) {}
        observe(el: Element) {
          this.seen.add(el);
          watching.set(el, (isIntersecting) =>
            this.told([
              {
                isIntersecting,
                rootBounds: { height: 900 },
                intersectionRect: { height: isIntersecting ? 1 : 0 },
                boundingClientRect: { height: 1 },
              },
            ]),
          );
        }
        disconnect() {
          this.seen.forEach((el) => watching.delete(el));
        }
      },
    );
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    document.body.innerHTML = "<div id='lake'></div>";
    root = createRoot(document.getElementById("lake")!);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const open = () => act(async () => root.render(<Lake />));
  const look = (seen: boolean) => act(async () => scroll(seen));
  const wait = (ms: number) =>
    act(async () => {
      vi.advanceTimersByTime(ms);
    });
  const jump = () =>
    document.querySelector<HTMLElement>("[class*=scene]")!.dataset.jump;

  it("waits on the dock until half the lake is on screen", async () => {
    await open();
    await look(false);
    await wait(10_000);
    expect(jump()).toBeUndefined();
    await look(true);
    expect(jump()).toBe("on");
  });

  it("happens once, and scrolling back doesn't bring it back", async () => {
    await open();
    await look(true);
    await wait(3_200);
    expect(jump()).toBe("over");
    await look(false);
    await look(true);
    await wait(100);
    expect(jump()).toBe("over");
  });

  it("is over from the start with reduced motion", async () => {
    still = true;
    await open();
    await wait(0);
    await wait(0);
    expect(jump()).toBe("over");
  });
});
