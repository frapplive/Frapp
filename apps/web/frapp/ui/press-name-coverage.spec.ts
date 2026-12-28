import { join } from "node:path";
import {
  findBuiltPressNames,
  type PressNameRules,
} from "@repo/observability/testing/press-names";
import { describe, expect, it } from "vitest";

/**
 * Every click, dialog, popover and toast the web app records is named in
 * code (#8313): a kit control's `track`, or its words where they are fixed
 * wording. Words built at runtime could carry a member's name or a title
 * into PostHog, so a control drawing them without a `track` fails here. The
 * phone's twin, which also reads the shared hooks:
 * `apps/mobile/frapp/ui/press-name-coverage.spec.ts`.
 */
const WEB_PRESS_NAME_RULES: PressNameRules = {
  elements: {
    Button: ["label"],
    ButtonLink: ["label"],
    NewButton: ["thing"],
    // Named by the hover word where it has one, else the label.
    IconButton: ["word", "label"],
    IconLink: ["word", "label"],
    LinkButton: ["label"],
    WordLink: ["label"],
    SendButton: ["label"],
    Switch: ["label"],
    Checkbox: ["children"],
    Radio: ["children"],
    CopyButton: ["word", "label"],
    CopyWordsButton: ["label"],
    ViewSwitch: ["label"],
    Choice: ["label"],
    Tabs: ["label"],
    Dialog: ["title"],
    Popover: ["label"],
  },
  toast: "toast",
};

describe("press names (#8313)", () => {
  it("the web's new tree names every recorded control in code", () => {
    const built = findBuiltPressNames(
      join(import.meta.dirname, ".."),
      WEB_PRESS_NAME_RULES,
    ).map(
      (found) =>
        `${found.file}:${found.line} ${found.what}: ${found.expression} (give it a track)`,
    );
    expect(built).toEqual([]);
  });
});
