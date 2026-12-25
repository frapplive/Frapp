// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SLOW_START_MS,
  START_ATTRIBUTE,
  START_RETRY_ATTRIBUTE,
} from "../root/watch-start";

vi.mock("next/navigation", () => ({
  usePathname: () => "/chat",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

import { AppFrame } from "./app-frame";

const frame = () => document.querySelector(`[${START_ATTRIBUTE}]`)!;
const say = (note: string) => frame().setAttribute(START_ATTRIBUTE, note);
const shows = (words: string) =>
  screen
    .queryAllByText(words)
    .some((line) => line.closest("[role]") !== null && isShown(line));
/** jsdom reads `display`, which none of the node's parents may take away. */
function isShown(node: Element | null): boolean {
  for (let at = node; at; at = at.parentElement) {
    if (getComputedStyle(at).display === "none") return false;
  }
  return true;
}
const shape = () => isShown(document.querySelector("[data-frame-members]"));

/** What the frame says in the page's place, by the attribute alone. */
describe("the frame's notes", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("shows only the page's shape at first", () => {
    render(<AppFrame />);
    expect(shape()).toBe(true);
    expect(shows("Frapp didn't load")).toBe(false);
    expect(shows("Still loading")).toBe(false);
  });

  it.each([
    ["offline", "Frapp didn't load", "No connection.", true],
    ["broken", "Frapp didn't load", "Try again in a moment.", true],
    ["slow", "Still loading", "Slow connection.", false],
  ] as const)(
    "%s: one card in the page's place, and the sidebar stays",
    (note, title, line, retry) => {
      render(<AppFrame />);
      say(note);
      expect(shows(title)).toBe(true);
      expect(shows(line)).toBe(true);
      expect(shape()).toBe(false);
      expect(
        Array.from(
          document.querySelectorAll(`[${START_RETRY_ATTRIBUTE}]`),
          isShown,
        ).includes(true),
      ).toBe(retry);
      expect(screen.getAllByRole("link", { name: "Messages" })).not.toEqual([]);
    },
  );

  it("says it is slow when the app itself keeps the frame up for long", () => {
    vi.useFakeTimers();
    render(<AppFrame />);
    act(() => void vi.advanceTimersByTime(SLOW_START_MS));
    expect(shows("Still loading")).toBe(true);
  });

  it("draws the gate's own card in their place", () => {
    render(<AppFrame card={<p>the gate says</p>} />);
    expect(screen.getByText("the gate says")).toBeTruthy();
    expect(document.querySelector(`[${START_RETRY_ATTRIBUTE}]`)).toBeNull();
  });
});
