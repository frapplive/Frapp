// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { AcceptedPlugin } from "postcss";
import { describe, expect, it } from "vitest";

/**
 * The shadcn primitives in `components/ui` open and close on `tw-animate-css`
 * utilities (`animate-in`, `fade-in-0`, `zoom-in-95`, `slide-in-from-*`). Until
 * #5436 nothing provided them, every one compiled to nothing, and no check
 * noticed, because only a real Tailwind run shows it. So this compiles the
 * app's own stylesheet, the same path `next build` takes.
 */
const globalsPath = fileURLToPath(new URL("./globals.css", import.meta.url));

let compiled: Promise<string> | undefined;
const compileGlobals = (): Promise<string> => {
  compiled ??= (async () => {
    const { default: postcss } = await import("postcss");
    const { default: tailwind } = await import("@tailwindcss/postcss");
    // Two postcss type trees meet here (the app's and the plugin's own).
    const plugin = tailwind() as unknown as AcceptedPlugin;
    const result = await postcss([plugin]).process(
      readFileSync(globalsPath, "utf8"),
      { from: globalsPath },
    );
    return result.css;
  })();
  return compiled;
};

/** The body of the first `@keyframes <name>` block, nested braces and all. */
const keyframesBody = (css: string, name: string): string | null => {
  const start = css.indexOf(`@keyframes ${name} {`);
  if (start < 0) return null;
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) return css.slice(start, i + 1);
  }
  throw new Error(`@keyframes ${name} never closes`);
};

describe("globals.css entrance motion (#5436)", () => {
  it("compiles the classes the primitives carry", async () => {
    const css = await compileGlobals();
    expect(css).toMatch(
      /\.data-\\\[state\\=open\\\]\\:animate-in\[data-state="open"\]\s*\{\s*animation:\s*enter\b/,
    );
    expect(css).toMatch(/zoom-in-95\[data-state="open"\]\s*\{[^}]*--tw-enter-scale/);
    expect(css).toMatch(/fade-in-0\[data-state="open"\]\s*\{[^}]*--tw-enter-opacity/);
  }, 30_000);

  it("pins every movement variable the keyframes read under reduced motion", async () => {
    const css = await compileGlobals();
    const reduced = [
      ...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/g),
    ]
      .map((m) => m[1])
      .join("\n");
    // `exit` is emitted only once something uses `animate-out`; nothing does
    // today (the primitives close instantly), but its pins wait for it.
    expect(keyframesBody(css, "enter"), "@keyframes enter is emitted").not.toBeNull();
    for (const name of ["enter", "exit"]) {
      const body = keyframesBody(css, name);
      if (body === null) continue;
      const read = new Set(
        [...body.matchAll(/var\((--tw-[a-z]+-[a-z-]+)/g)]
          .map((m) => m[1] ?? "")
          .filter((v) => v !== "" && !v.endsWith("-opacity")),
      );
      expect(read.size, `@keyframes ${name} reads movement variables`).toBeGreaterThan(0);
      for (const variable of read) {
        expect(
          reduced,
          `${variable} (read by @keyframes ${name}) is pinned under reduced motion`,
        ).toMatch(new RegExp(`${variable}:[^;]*!important`));
      }
    }
  }, 30_000);
});
