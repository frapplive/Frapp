import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Web draws the new look at 90% of the tokens (#7025): `frapp.css` holds
 * web's values, and web code that does arithmetic with a size reads
 * `webSpace`, `webSize`, `webRadius`, `webType` or `webFloat`. Reading the
 * phone's `space`, `size`, `radius`, `type` or `float` would compute a layout
 * 10% larger than the stylesheet draws it (a fold width, a photo's edge, a
 * virtual list's row), and nothing on screen would say so.
 *
 * So no source file in the new tree imports those five. A spec may: it can
 * read a role's name, or a set's own numbers.
 */
const PHONE_SCALE = new Set(["space", "size", "radius", "type", "float"]);
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const IMPORT = /import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*"@repo\/theme\/tokens"/g;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(full);
    return /\.tsx?$/.test(entry.name) && !/\.spec\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

describe("the new tree reads web's sizes", () => {
  it("imports no phone-scale size from the tokens", () => {
    const found: string[] = [];
    for (const file of sources(ROOT)) {
      for (const match of readFileSync(file, "utf8").matchAll(IMPORT)) {
        for (const part of match[1]!.split(",")) {
          // `type as typeRoles` imports `type`; `type Foo` is a type import.
          const name = part.trim().replace(/^type\s+(?=\w+\s*(as|$))/, "").split(/\s+as\s+/)[0]!.trim();
          if (PHONE_SCALE.has(name)) found.push(`${path.relative(ROOT, file)}: ${name}`);
        }
      }
    }
    expect(found).toEqual([]);
  });
});
