import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { motion } from "@repo/theme/tokens";
import { FIRST_SCREEN_SCENE, firstScreenArrival } from "@repo/validation";
import { ChapterInUse } from "./chapter-in-use";

/** The first screen's picture of a chapter using Frapp (#8311). */
const lessMotion = (reduce: boolean) =>
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches: reduce,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );

/** The arrivals started: each part's delay, in the order they were drawn. */
function arrivals() {
  const animate = vi.fn(() => ({ cancel: vi.fn() }));
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    value: animate,
  });
  return () =>
    (animate.mock.calls as unknown as [unknown, KeyframeAnimationOptions][])
      .map(([, options]) => options)
      .filter((options) => options.duration === motion.context.duration)
      .map((options) => options.delay);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Element.prototype, "animate");
});

describe("ChapterInUse", () => {
  it("is one picture with one line for a screen reader, and takes no press", () => {
    render(<ChapterInUse />);
    const picture = screen.getByRole("img", { name: FIRST_SCREEN_SCENE.label });
    for (const post of FIRST_SCREEN_SCENE.posts) {
      expect(within(picture).getByText(post.words)).toBeInTheDocument();
      if (post.card) {
        expect(within(picture).getByText(post.card.title)).toBeInTheDocument();
      }
    }
    expect(
      within(picture).getByText(FIRST_SCREEN_SCENE.chapter),
    ).toBeInTheDocument();
    expect(
      picture.querySelectorAll("button, a, input, [tabindex]"),
    ).toHaveLength(0);
    expect(picture).toHaveClass("fr:pointer-events-none");
  });

  it("brings its parts in one after another, each into the place it keeps", () => {
    lessMotion(false);
    const started = arrivals();
    render(<ChapterInUse />);
    const parts = FIRST_SCREEN_SCENE.posts.length + 1;
    expect(started()).toEqual(
      Array.from({ length: parts }, (_, index) => firstScreenArrival(index)),
    );
  });

  it("is whole from the start for someone who asks for less motion", () => {
    lessMotion(true);
    const started = arrivals();
    render(<ChapterInUse />);
    expect(started()).toEqual([]);
    expect(
      screen.getByText(FIRST_SCREEN_SCENE.posts.at(-1)!.words),
    ).toBeInTheDocument();
  });
});
