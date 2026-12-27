import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Look } from "./look";
import { cssOf } from "./web-css";

/**
 * Holds each folder's committed `.css` and the list of them, `ui.css`, to the
 * looks they are generated from. `UPDATE_LOOKS=1` (the `looks:write` script)
 * writes them instead of comparing.
 */
const LOOKS = import.meta.glob<Record<string, Look>>("../*/*.look.ts", {
  eager: true,
});

const files = Object.entries(LOOKS).map(([path, module]) => {
  const looks = Object.values(module);
  expect(looks, `${path} exports its look and nothing else`).toHaveLength(1);
  const folder = path.split("/")[1]!;
  expect(looks[0]!.name, `${path} is named for its folder`).toBe(folder);
  return { name: `${folder}/${folder}.css`, css: cssOf(looks[0]!) };
});

const list =
  "/* GENERATED. Don't edit: npm run looks:write -w packages/ui */\n" +
  files.map(({ name }) => `@import "./${name}";\n`).join("");

describe.each([...files, { name: "ui.css", css: list }])(
  "$name",
  ({ name, css }) => {
    it("is what the looks say", () => {
      const at = fileURLToPath(new URL(`../${name}`, import.meta.url));
      // Read only by the `looks:write` script, never by a cached turbo task.
      // eslint-disable-next-line turbo/no-undeclared-env-vars
      if (process.env.UPDATE_LOOKS) writeFileSync(at, css);
      expect(
        existsSync(at) ? readFileSync(at, "utf8") : null,
        "run npm run looks:write -w packages/ui",
      ).toBe(css);
    });
  },
);

// A role brings its own weight, so an option that only changes the role takes
// the weight the part had (a face's letters went thin at two sizes).
it.each(Object.values(LOOKS).flatMap(Object.values))(
  "$name says its weight again where an option changes the role",
  (look: Look) => {
    const lost = Object.entries(look.parts).flatMap(([part, { base, when }]) =>
      base?.textWeight
        ? Object.values(when ?? {})
            .flatMap((options) => Object.entries(options ?? {}))
            .filter(
              ([, style]) => (style?.text || style?.typed) && !style.textWeight,
            )
            .map(([option]) => `${part}, ${option}`)
        : [],
    );
    expect(lost).toEqual([]);
  },
);
