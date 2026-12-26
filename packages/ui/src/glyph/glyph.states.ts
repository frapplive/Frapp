import type { glyphLook } from "./glyph.look";
import type { GlyphProps } from "./glyph.model";

type Part = keyof typeof glyphLook.parts;

/** Every mark, and the parts either drawing shows of it. */
export const glyphStates: Record<string, { props: GlyphProps; draws: Part[] }> =
  {
    "a plus, on a page": {
      props: { name: "plus", tone: "page" },
      draws: ["frame", "pen"],
    },
    "a cross, on a task's card": {
      props: { name: "cross", tone: "card" },
      draws: ["frame", "pen"],
    },
    "a check in a disc": {
      props: { name: "check", tone: "good", size: "small" },
      draws: ["frame", "pen"],
    },
    "a dash in a disc": {
      props: { name: "dash", tone: "ink", size: "small" },
      draws: ["frame", "pen"],
    },
  };
