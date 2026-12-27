import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { SYMBOLS } from "./symbols";

/**
 * Holds `symbol-paths.ts` to Lucide's own drawing of every icon `SYMBOLS`
 * names. `npm run symbols:write -w packages/theme` writes it instead of
 * comparing.
 */
type Shape = readonly [
  tag: string,
  attributes: Readonly<Record<string, string>>,
];

const LUCIDE = join(
  dirname(createRequire(import.meta.url).resolve("lucide-react/package.json")),
);
const AT = fileURLToPath(new URL("./symbol-paths.ts", import.meta.url));

const OPENS =
  /^m *(-?(?:\d*\.\d+|\d+))[ ,]*(-?(?:\d*\.\d+|\d+))[ ,]*(?=([-.\d])?)/;

/** One line for every shape, so a clear color has no darker crossings. */
function lineOf([tag, attributes]: Shape): string {
  const n = (key: string) => Number(attributes[key] ?? 0);
  switch (tag) {
    case "path":
      // A path may open with "m", which now counts from where the last shape
      // ended, and bare numbers after it are lines from there.
      return attributes.d!.replace(
        OPENS,
        (_, x: string, y: string, more) =>
          `M${x} ${y}${more === undefined ? "" : "l"}`,
      );
    case "line":
      return `M${n("x1")} ${n("y1")}L${n("x2")} ${n("y2")}`;
    case "circle": {
      const r = n("r");
      const across = 2 * r;
      // One smaller than the pen is a dot: a point inside closes its middle.
      const middle = r < 1 ? `M${n("cx")} ${n("cy")}h.01` : "";
      return `M${n("cx") - r} ${n("cy")}a${r} ${r} 0 1 0 ${across} 0a${r} ${r} 0 1 0 ${-across} 0z${middle}`;
    }
    case "rect": {
      const rx = n("rx") || n("ry");
      const wide = n("width") - 2 * rx;
      const tall = n("height") - 2 * rx;
      const turn = (x: number, y: number) =>
        rx ? `a${rx} ${rx} 0 0 1 ${x} ${y}` : "";
      return (
        `M${n("x") + rx} ${n("y")}h${wide}${turn(rx, rx)}v${tall}${turn(-rx, rx)}` +
        `h${-wide}${turn(-rx, -rx)}v${-tall}${turn(rx, -rx)}z`
      );
    }
    default:
      throw new Error(`Lucide drew a ${tag}: say here how it is one line`);
  }
}

async function written(): Promise<string> {
  const icons = [...new Set<string>(Object.values(SYMBOLS))].sort();
  const lines = await Promise.all(
    icons.map(async (icon) => {
      const module = (await import(
        /* @vite-ignore */ join(LUCIDE, "dist/esm/icons", `${icon}.mjs`)
      )) as { __iconData: { node: readonly Shape[] } };
      return `  "${icon}":\n    "${module.__iconData.node.map(lineOf).join("")}",\n`;
    }),
  );
  const license = readFileSync(join(LUCIDE, "LICENSE"), "utf8")
    .trim()
    .split("\n")
    .map((line) => ` * ${line}`.trimEnd())
    .join("\n");
  return (
    "// GENERATED. Don't edit: npm run symbols:write -w packages/theme\n" +
    `/*!\n * Lucide's drawing of each icon \`symbols.ts\` names, in a 24 box.\n *\n${license}\n */\n` +
    `export const SYMBOL_PATHS = {\n${lines.join("")}} as const;\n`
  );
}

it("draws every symbol as Lucide does", async () => {
  const wanted = await written();
  // Read only by the `symbols:write` script, never by a cached turbo task.
  // eslint-disable-next-line turbo/no-undeclared-env-vars
  if (process.env.UPDATE_SYMBOLS) writeFileSync(AT, wanted);
  expect(
    existsSync(AT) ? readFileSync(AT, "utf8") : null,
    "run npm run symbols:write -w packages/theme",
  ).toBe(wanted);
});
