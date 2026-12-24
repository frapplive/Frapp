// @vitest-environment node
import { fileURLToPath } from "node:url";
import type { AcceptedPlugin, Rule } from "postcss";
import { describe, expect, it } from "vitest";
import { TOOLBAR_HIDDEN_CLASS } from "../chat/row-toolbar";
import { FOCUS_CLASS, FOCUS_INSIDE_CLASS } from "./focus";

/**
 * The ring is made by classes that depend on each other in the stylesheet: a
 * width names a style, and `outline-none` sets that style to none. Only the
 * compiled CSS shows whether a ring is drawn, so this compiles the classes and
 * reads what they come to.
 */
async function compiled(classes: string): Promise<Rule[]> {
  const { default: postcss } = await import("postcss");
  const { default: tailwind } = await import("@tailwindcss/postcss");
  // Two postcss type trees meet here (the app's and the plugin's own).
  const plugin = tailwind() as unknown as AcceptedPlugin;
  const { root } = await postcss([plugin]).process(
    `@import "tailwindcss/theme.css" layer(theme) prefix(fr);
     @import "tailwindcss/utilities.css" layer(utilities) source(none);
     @import "@repo/theme/frapp.css";
     @source inline("${classes}");`,
    { from: fileURLToPath(new URL("./focus.css", import.meta.url)) },
  );
  const rules: Rule[] = [];
  root.walkRules(/^(:is\(:where\()?\.fr/, (rule) => void rules.push(rule));
  return rules;
}

/** What the rules set on a control, the later over the earlier. */
function drawn(rules: readonly Rule[]): Record<string, string> {
  const set: Record<string, string> = {};
  for (const rule of rules) {
    rule.walkDecls((decl) => {
      set[decl.prop] = decl.value;
    });
  }
  const style = set["outline-style"] ?? "";
  // As a custom property is read: once every rule has had its say.
  set["outline-style"] = style.replace(
    /^var\((--[\w-]+)\)$/,
    (_, name: string) => set[name] ?? "solid",
  );
  return set;
}

describe.each([
  ["FOCUS_CLASS", FOCUS_CLASS],
  ["FOCUS_INSIDE_CLASS", FOCUS_INSIDE_CLASS],
])("%s", (_name, classes) => {
  it("draws a solid ring for the keyboard, and nothing at rest or after a mouse", async () => {
    const rules = await compiled(classes);
    expect(rules).toHaveLength(classes.split(" ").length);
    const forKeyboard = (rule: Rule) =>
      rule.selector.includes(":focus-visible") ||
      rule.toString().includes("&:focus-visible");
    const rest = rules.filter((rule) => !forKeyboard(rule));
    for (const rule of rules.filter(forKeyboard)) {
      expect(rule.toString()).toContain('[data-last-input="pointer"]');
    }
    expect(drawn(rest)).toMatchObject({ "outline-style": "none" });
    // A state's rules come after the plain ones, and weigh more.
    expect(drawn([...rest, ...rules.filter(forKeyboard)])).toMatchObject({
      "outline-style": "solid",
      "outline-width": "3px",
    });
  }, 30_000);
});

// Paul, 2026-11-06: a click held a message's action bar open (#8632).
describe("what shows on hover, for someone on a keyboard", () => {
  it.each([
    ["the message's bar", TOOLBAR_HIDDEN_CLASS],
    ["a control over its own row", "fr:focus-visible-within:opacity-shown"],
  ])(
    "%s shows for the keyboard's focus, and lets go after a mouse",
    async (_what, classes) => {
      const rules = await compiled(classes);
      expect(rules).toHaveLength(classes.split(" ").length);
      const css = rules.map(String).join("\n");
      expect(css).toContain(":has(:focus-visible)");
      expect(css).toContain('[data-last-input="pointer"]');
      expect(css).not.toContain(":focus-within");
    },
    30_000,
  );
});
