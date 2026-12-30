import { join } from "node:path";
import {
  recordedNames,
  undecidedNames,
  undecidedScreens,
} from "@repo/observability/testing/recorded-names";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { describe, expect, it } from "vitest";
import { ROUTE_WORDS } from "../shell/move-screen";

/**
 * A row about a bid vote, a report, a block, an excuse or a recruit never says
 * who (`quiet-features.ts` in `@repo/observability`), so every screen, sheet
 * and toast that looks like one is on that list, or here with why not. The
 * phone's twin: `apps/mobile/frapp/ui/quiet-name-coverage.spec.ts`.
 */
const NOT_QUIET: Record<string, string> = {
  "asked-to-join: decline":
    "Who asked to join the chapter, on its members page.",
  "Copy link": "The same words as on any link.",
  "Copy sign-up link": "The form's own link, which names no one.",
  "Couldn't close the form": "The same words as on a chat's form.",
  "Couldn't open the form": "The same words as on a chat's form.",
  "Couldn't save the code": "The sign-up form's code, which names no one.",
  "Pick your school": "The chapter's own school, on its profile.",
  "council-flow: school search failed":
    "The council's school, not a candidate search.",
  "reports-page: line": "An officer's exports, not a member's report.",
  "Couldn't make the page to print":
    "The sign-up form's code, which names no one.",
};

describe("quiet names", () => {
  it("knows every sheet and toast that looks like a quiet feature's", () => {
    const found = recordedNames(join(import.meta.dirname, "../.."), [
      "app",
      "frapp",
      "lib",
    ]);
    // A scan that finds nothing would pass.
    expect(found.length).toBeGreaterThan(300);
    expect(undecidedNames(found)).toEqual(Object.keys(NOT_QUIET).sort());
    // Reading the whole app takes a few seconds, more on a busy machine.
  }, 60_000);

  it("knows every screen", () => {
    const opens = Object.values(WEB_ADDRESS_PARAMS).flatMap((page) =>
      Object.values(page),
    );
    expect(undecidedScreens([...ROUTE_WORDS, ...opens])).toEqual([]);
  });
});
