import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every new-look page reports when its content is there (#7604): the marker
 * is keyed on the address in each of the new look's roots
 * (`shell/content-marker.tsx`), and a page's content waits on every loading
 * shape it shows. So a loading shape must be the shared `Skeleton`, or hold
 * the content itself (`HoldContent`, `useHoldContent`); one that does
 * neither would let a page report before its rows are there.
 */
const FRAPP = join(__dirname, "..");
const APP = join(FRAPP, "..", "app", "(frapp)");

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.tsx?$/.test(entry.name) && !/\.spec\.tsx?$/.test(entry.name)
      ? [path]
      : [];
  });
}

/** Busy shapes that are not a page loading, and why. */
const NOT_A_PAGE: Record<string, string> = {
  "shell/away-card.tsx":
    "what a member missed being summarized, over a channel list that is there",
  "ask/ask-card.tsx": "an answer streaming in after the page is there",
  "ask/ask-sources.tsx": "an answer's sources, after the page is there",
  "events/event-page.tsx":
    "how many came, on a page that is there without it; the page's own bars are `RecordBars`",
  "ui/in-place.tsx": "a line on an open page dimming as its change saves",
  "ui/task-card.tsx": "a card's Claim or Confirm in flight",
  "chat/composer.tsx": "the composer sending or uploading",
  "chat/composer-card.tsx": "a card in the composer dimming as it sends",
  "chat/composer-gif.tsx": "a GIF in the composer dimming as it sends",
  "chat/composer-uploads.tsx":
    "a photo waiting in the composer while it goes up",
  "chat/gif-picker.tsx": "a picker's tiles, inside an open sheet",
  "chat/emoji-picker.tsx": "a picker's panel, inside an open sheet",
  "chat/album-offer.tsx":
    "a message card's photo tiles; the channel is there without them",
  "photos/album-poster.tsx":
    "a cover's words, drawn in the album page's own `Skeleton`",
  "photos/album-viewer.tsx":
    "a photo not read yet, over an album that is there",
  "photos/tile-menu.tsx": "a photo's action pending",
  "start/find/schools.tsx":
    "the last answer's schools dimming while the next one is out",
};

describe("click to content covers the new web (#7604)", () => {
  it("every loading shape holds the page's content", () => {
    const loose = files(FRAPP).filter((path) => {
      const name = relative(FRAPP, path);
      if (name in NOT_A_PAGE) return false;
      const source = readFileSync(path, "utf8");
      const loads =
        /aria-busy=("true"|\{)/.test(source) ||
        /export function \w*Skeleton\b/.test(source);
      const holds = /<Skeleton\b|HoldContent|useHoldContent/.test(source);
      return loads && !holds;
    });
    expect(loose).toEqual([]);
  });

  it("excuses only files that are here", () => {
    const here = new Set(files(FRAPP).map((path) => relative(FRAPP, path)));
    expect(Object.keys(NOT_A_PAGE).filter((name) => !here.has(name))).toEqual(
      [],
    );
  });

  it("each of the new look's roots times its moves", () => {
    const groups = readdirSync(APP).filter((name) => /^\(\w+\)$/.test(name));
    expect(groups).toContain("(shell)");
    for (const root of groups.map((name) =>
      name === "(shell)"
        ? join(FRAPP, "shell", "frapp-shell.tsx")
        : join(APP, name, "layout.tsx"),
    )) {
      expect(readFileSync(root, "utf8"), root).toMatch(/<MoveTiming \/>/);
    }
  });

  // Drawn in place of the shell, so outside its `MoveTiming`.
  it("each page the gate draws says its own name", () => {
    const gate = readFileSync(join(FRAPP, "gate", "app-gate.tsx"), "utf8");
    for (const page of gate.match(/<\w+Page\b/g)!) {
      if (page === "<GatePage") continue;
      expect(gate, page).toMatch(
        new RegExp(`<GatePage screen="[a-z-]+">\\s*${page}\\b`),
      );
    }
  });
});
