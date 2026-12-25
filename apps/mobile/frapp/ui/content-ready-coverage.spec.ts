import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every new-look phone screen reports when its content is there (#7604): the
 * route's marker sits over every screen (`shell/move-timer.tsx`, in
 * `FrappShell` and `StartLayout`), and a screen's content waits on every loading
 * shape it shows on the focused screen. So a loading shape must be the shared
 * `Skeleton`, or hold the content itself (`useHoldContent`).
 * Web's twin: `apps/web/frapp/ui/content-ready-coverage.spec.ts`.
 */
const FRAPP = join(import.meta.dirname, "..");

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.tsx?$/.test(entry.name) && !/\.spec\.tsx?$/.test(entry.name)
      ? [path]
      : [];
  });
}

/** Busy shapes that are not a screen loading, and why. */
const NOT_A_SCREEN: Record<string, string> = {
  "ui/states.tsx": "the shared Skeleton itself",
  "ui/button.tsx": "a pressed button's pending state",
  "ui/bar-main.tsx": "the bar's button in flight",
  "ui/bar-middle.tsx": "the bar's quiet choice in flight",
  "ask/ask-card.tsx": "an answer streaming in after the screen is there",
  "ask/ask-sources.tsx": "a source's link resolving under an answer",
  "chat/away-card.tsx":
    "what a member missed being summarized, over a channel list that is there",
  "ui/drop-words.tsx": "a message's own send in flight",
  "chat/composer-uploads.tsx": "a photo uploading in the composer",
  "chat/gif-picker.tsx": "a picker's tiles, inside an open sheet",
  "chat/album-offer.tsx":
    "the album offer's Keep in flight and its dialog's photos, after the conversation is there",
  "chat/signed-in-card.tsx":
    "another phone being signed out, over a conversation that is there",
  "calendar/tasks-view.tsx":
    "a flyer's Claim in flight; its bars hold the page",
  "ui/code-boxes.tsx": "a whole code being checked",
};

describe("click to content covers the new phone (#7604)", () => {
  it("every loading shape holds the screen's content", () => {
    const loose = files(FRAPP).filter((path) => {
      const name = relative(FRAPP, path);
      if (name in NOT_A_SCREEN) return false;
      const source = readFileSync(path, "utf8");
      const loads =
        /accessibilityState=\{\{[^}]*busy|aria-busy/.test(source) ||
        /export function \w*Skeleton\b/.test(source);
      const holds = /<Skeleton\b|useHoldContent/.test(source);
      return loads && !holds;
    });
    expect(loose).toEqual([]);
  });

  it("the shell and the screens before it are timed", () => {
    expect(
      readFileSync(join(FRAPP, "shell", "frapp-shell.tsx"), "utf8"),
    ).toMatch(/<MoveTiming>\s*<BarHost[^{]*\{.*\}>\{children\}<\/BarHost>/);
    expect(
      readFileSync(join(FRAPP, "start", "start-layout.tsx"), "utf8"),
    ).toMatch(/<MoveTiming>\s*<Routes\b/);
  });
});
