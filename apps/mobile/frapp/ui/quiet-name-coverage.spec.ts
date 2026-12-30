import { readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { CHAT_REPORTS_HOME } from "@repo/hooks/settings-old-links";
import { SETTINGS_PAGES } from "@repo/hooks/settings-pages";
import { SETTINGS_INDEX } from "@repo/hooks/settings-search";
import { isQuietRow } from "@repo/observability";
import {
  recordedNames,
  undecidedNames,
  undecidedScreens,
} from "@repo/observability/testing/recorded-names";
import {
  ONE_SHOT_ADDRESS_PARAMS,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation/web-addresses";
import { describe, expect, it } from "vitest";
import { moveScreenFor } from "../shell/move-screen";

/**
 * A row about a bid vote, a report, a block, an excuse or a recruit never says
 * who (`quiet-features.ts` in `@repo/observability`), so every screen, sheet
 * and toast that looks like one is on that list, or here with why not. The
 * shared hooks put up toasts too, so they are read here. Web's twin:
 * `apps/web/frapp/ui/quiet-name-coverage.spec.ts`.
 */
const NOT_QUIET: Record<string, string> = {
  "asked-to-join: decline":
    "Who asked to join the chapter, on its members page.",
  "Copy email": "The same words as on a member's card.",
  "Copy link": "The same words as on any link.",
  "Couldn't export.": "A chat form's answers, and who signed up on a card.",
  "Couldn't make the page to print":
    "The sign-up form's code, which names no one.",
  "Couldn't open the form": "The sign-up form's switch, which names no one.",
  "Pick your school": "The chapter's own school, on its profile.",
  "council-flow: school search failed":
    "The council's school, not a candidate search.",
  "reports-screen: line": "An officer's exports, not a member's report.",
};

const APP = join(import.meta.dirname, "../..");
const HOOKS = join(APP, "../../packages/hooks");

/** The phone's screens by their route files; expo-router's own start with `+` or `_`. */
const screens = () =>
  readdirSync(join(APP, "app"), { recursive: true, encoding: "utf8" })
    .filter((path) => /^[^+_]/.test(basename(path)) && path.endsWith(".tsx"))
    .map((path) => basename(path, ".tsx").replace(/[[\].]/g, ""));

describe("quiet names", () => {
  it("knows every sheet and toast that looks like a quiet feature's", () => {
    const found = [
      ...recordedNames(APP, ["app", "frapp", "lib"]),
      ...recordedNames(HOOKS, ["src"]),
    ];
    // A scan that finds nothing would pass.
    expect(found.length).toBeGreaterThan(300);
    expect(undecidedNames(found)).toEqual(Object.keys(NOT_QUIET).sort());
    // Reading the whole app takes a few seconds, more on a busy machine.
  }, 60_000);

  it("knows every screen", () => {
    const opens = [
      ONE_SHOT_ADDRESS_PARAMS,
      ...Object.values(WEB_ADDRESS_PARAMS),
    ];
    expect(
      undecidedScreens([
        ...screens(),
        // Settings' pages share one route file, and each names itself.
        ...SETTINGS_PAGES.map((page) => page.id),
        ...opens.flatMap((page) => Object.values(page)),
      ]),
    ).toEqual([]);
  });

  it("knows Settings' lists of theirs, whose names leave the list out", () => {
    const isQuiet = (name: string) => isQuietRow({ kind: "screen", name });
    const lists = SETTINGS_INDEX.map((entry) => entry.home).filter(
      ({ page, view }) => view && isQuiet(`${page}/${view}`),
    );
    // Blocked members, at least.
    expect(lists.map(({ view }) => view)).toContain("blocked");
    const loud = [...lists, CHAT_REPORTS_HOME]
      .map(
        (home) =>
          moveScreenFor(["settings-page"], "/settings-page", home).screen,
      )
      .filter((name) => !isQuiet(name));
    expect(loud).toEqual([]);
  });
});
