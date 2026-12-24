import { readdirSync } from "node:fs";
import { basename, join } from "node:path";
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

/**
 * A row about a bid vote, a report, a block, an excuse or a recruit never says
 * who (`quiet-features.ts` in `@repo/observability`), so every screen, sheet
 * and toast that looks like one is on that list, or here with why not. The
 * shared hooks put up toasts too, so they are read here. Web's twin:
 * `apps/web/frapp/ui/quiet-name-coverage.spec.ts`.
 */
const NOT_QUIET: Record<string, string> = {
  "Copy email": "The same words as on a member's card.",
  "Copy link": "The same words as on any link.",
  "Couldn't export.": "A chat form's answers, and who signed up on a card.",
  Details: "The same word as on any record.",
  Export: "An officer's exports, not a member's report.",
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
        ...opens.flatMap((page) => Object.values(page)),
      ]),
    ).toEqual([]);
  });
});
