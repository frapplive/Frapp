// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { CSSProperties } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { timing } from "@repo/theme/tokens";
import { START_ATTRIBUTE, START_RETRY_ATTRIBUTE } from "../root/watch-start";

vi.mock("next/navigation", () => ({
  usePathname: () => "/chat",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

import { AppFrame } from "./app-frame";
import { START_NOTES_CSS } from "./start-notes";

const THEME = readFileSync(
  fileURLToPath(import.meta.resolve("@repo/theme/frapp.css")),
  "utf8",
);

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

const GREY = "rgb(1, 2, 3)";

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

  // Hand-written, so a name the theme doesn't have is no error: the words
  // only come out in their usual white.
  it("greys what is held in the theme's own colours", () => {
    const used = Array.from(START_NOTES_CSS.matchAll(/var\(--fr-([\w-]+)\)/g));
    expect(used).toHaveLength(START_NOTES_CSS.split("var(").length - 1);
    for (const [, name] of used) expect(THEME).toContain(`--${name}:`);
  });

  it("greys beside a slow start only what needs the app", () => {
    render(
      <div style={{ "--fr-color-text-off": GREY } as CSSProperties}>
        <AppFrame />
      </div>,
    );
    const grey = (selector: string) =>
      Array.from(
        document.querySelectorAll(`nav ${selector}`),
        (control) => getComputedStyle(control).color === GREY,
      );
    expect(grey("button")).not.toContain(true);
    say("slow");
    expect(grey("button")).not.toContain(false);
    expect(grey('[data-frame-row="more"]')).toEqual([true, true]);
    expect(grey("a")).not.toContain(true);
  });

  it("says it is slow when the app itself keeps the frame up for long", () => {
    vi.useFakeTimers();
    render(<AppFrame />);
    act(() => void vi.advanceTimersByTime(timing.startSlow));
    expect(shows("Still loading")).toBe(true);
  });

  it("draws the gate's own card in their place", () => {
    render(<AppFrame card={<p>the gate says</p>} />);
    expect(screen.getByText("the gate says")).toBeTruthy();
    expect(document.querySelector(`[${START_RETRY_ATTRIBUTE}]`)).toBeNull();
  });

  // Pressed with no connection, a row trades Frapp for the browser's own
  // error page.
  it("holds the sidebar's rows only while the gate's card is up", () => {
    const sidebar = () => document.querySelector("nav")!;
    const { rerender } = render(<AppFrame card={<p>the gate says</p>} />);
    expect(sidebar().hasAttribute("inert")).toBe(true);
    rerender(<AppFrame />);
    expect(sidebar().hasAttribute("inert")).toBe(false);
  });
});
