import { join } from "node:path";
import {
  findBuiltPressNames,
  type PressNameRules,
} from "@repo/observability/testing/press-names";
import { describe, expect, it } from "vitest";

/**
 * Every press, sheet and toast the phone records is named in code (#8313):
 * a kit control's `track`, or its label where the label is fixed wording.
 * A label built at runtime could carry a member's name or a title into
 * PostHog, so one without a `track` fails here. The shared hooks build menu
 * rows and toast lines the kit draws, so they are read too. Web's twin:
 * `apps/web/frapp/ui/press-name-coverage.spec.ts`.
 */
const PHONE_PRESS_NAME_RULES: PressNameRules = {
  elements: {
    Button: ["label"],
    NewButton: ["thing"],
    IconButton: ["label"],
    LinkButton: ["label"],
    SendButton: ["label"],
    Switch: ["label"],
    Checkbox: ["children"],
    Radio: ["children"],
    CopyButton: ["label"],
    CopyWordsButton: ["label"],
    Sheet: ["title", "label"],
    MenuSheet: ["title", "label"],
    Dialog: ["title"],
    ViewSwitch: ["label"],
    Choice: ["label"],
    Tabs: ["label"],
  },
  toast: "toast",
};

const FRAPP = join(import.meta.dirname, "..");
const HOOKS = join(import.meta.dirname, "../../../../packages/hooks/src");

describe("press names (#8313)", () => {
  it.each([
    ["the phone's new tree", FRAPP, PHONE_PRESS_NAME_RULES],
    ["the shared hooks", HOOKS, { elements: {}, toast: "toast" }],
  ] as const)("%s names every recorded control in code", (_, root, rules) => {
    const built = findBuiltPressNames(root, rules).map(
      (found) =>
        `${found.file}:${found.line} ${found.what}: ${found.expression} (give it a track)`,
    );
    expect(built).toEqual([]);
  });
});
