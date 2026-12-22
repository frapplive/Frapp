import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HOUSE_STATES, type HouseCounts } from "@repo/validation/house";
import { House } from "./house";

const COUNTS: HouseCounts = { home: 30, total: 47, yours: "home" };
const SEAT: HouseCounts = { ...COUNTS, yours: "seat" };
const CHAPTER = { name: "Northfield" };

/** jsdom has no matchMedia; a test says what the device asked for. */
function prefersReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation(() => ({
      matches: reduce,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}

/**
 * What web adds to the shared drawing (`house.spec.ts` in
 * `@repo/validation` holds where everything goes): its words, its mark and
 * its motion.
 */
describe("House", () => {
  const cancel = vi.fn();
  const animate = vi.fn<
    (...args: Parameters<Element["animate"]>) => { cancel: () => void }
  >(() => ({ cancel }));

  beforeEach(() => {
    prefersReducedMotion(false);
    animate.mockClear();
    cancel.mockClear();
    // jsdom has no Web Animations.
    Element.prototype.animate = animate as never;
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(Element.prototype, "animate");
  });

  it("tells its count in words", () => {
    render(<House counts={COUNTS} state="lit" chapter={CHAPTER} />);
    expect(
      screen.getByRole("img", {
        name: "The chapter's house: 30 of 47 are home",
      }),
    ).toBeInTheDocument();
  });

  it.each(HOUSE_STATES)("draws the %s state", (state) => {
    render(<House counts={COUNTS} state={state} chapter={CHAPTER} />);
    expect(screen.getByRole("img")).toHaveAttribute("data-house-state", state);
  });

  it("has the chapter's mark over the door, and none on an empty house", () => {
    const { container, rerender } = render(
      <House counts={COUNTS} state="lit" chapter={CHAPTER} />,
    );
    expect(container).toHaveTextContent("N");
    rerender(<House state="empty" />);
    expect(container).toHaveTextContent("");
  });

  it("paints its door by the accent, in its own chapter's colour when it has one", () => {
    const { container, rerender } = render(
      <House counts={COUNTS} state="lit" chapter={CHAPTER} />,
    );
    expect(
      container.querySelector("path.fr\\:fill-accent-primary"),
    ).toBeInTheDocument();
    const house = screen.getByRole("img");
    expect(house.style.getPropertyValue("--accent-primary")).toBe("");
    rerender(
      <House
        counts={COUNTS}
        state="lit"
        chapter={{ ...CHAPTER, accent: "#7c5cff" }}
      />,
    );
    expect(house.style.getPropertyValue("--accent-primary")).toBe("#7c5cff");
  });

  it("gives two houses on one page their own gradients", () => {
    const { container } = render(
      <>
        <House counts={COUNTS} state="lit" />
        <House counts={COUNTS} state="greyed" />
      </>,
    );
    const ids = [
      ...container.querySelectorAll("linearGradient, radialGradient"),
    ].map(({ id }) => id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("lets the window kept for you breathe", () => {
    render(<House counts={SEAT} state="lit" />);
    expect(
      animate.mock.calls.filter(
        ([, options]) =>
          typeof options === "object" && options.iterations === Infinity,
      ),
    ).toHaveLength(1);
  });

  it("turns on only your light when you join, and stops its motion when it leaves", () => {
    const { rerender, unmount } = render(<House counts={SEAT} state="lit" />);
    animate.mockClear();
    rerender(
      <House
        counts={{ ...COUNTS, home: 31 }}
        state="arriving"
        chapter={CHAPTER}
      />,
    );
    expect(animate).toHaveBeenCalledTimes(1);
    cancel.mockClear();
    unmount();
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("is still for someone who asked for less motion", () => {
    prefersReducedMotion(true);
    for (const state of HOUSE_STATES) {
      render(<House counts={SEAT} state={state} />);
    }
    expect(animate).not.toHaveBeenCalled();
  });

  it("scales the whole house to the width it is given", () => {
    render(<House counts={COUNTS} state="lit" width={180} />);
    expect(screen.getByRole("img")).toHaveStyle({
      width: "180px",
      height: "125px",
    });
  });
});
