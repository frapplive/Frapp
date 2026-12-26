import type { paperChipLook } from "./paper-chip.look";
import type { PaperChipProps } from "./paper-chip.model";

type Part = keyof typeof paperChipLook.parts;

/**
 * Every state a chip on paper can be in, and the parts either drawing must
 * show in it, in order. Written out, not worked out from the model.
 */
export const paperChipStates: Record<
  string,
  { props: PaperChipProps; draws: Part[] }
> = {
  "a type to pick": {
    props: { word: "Social", color: "pink", on: "ticket" },
    draws: ["frame", "dot", "word"],
  },
  "the type picked": {
    props: { word: "Social", color: "pink", picked: true, on: "ticket" },
    draws: ["frame", "check", "tick", "word"],
  },
  "a type with no color, picked": {
    props: { word: "Other", color: "plain", picked: true, on: "ticket" },
    draws: ["frame", "check", "tick", "word"],
  },
  "who may read something": {
    props: { word: "Everyone in the chapter", size: "small", on: "ticket" },
    draws: ["frame", "word"],
  },
  "a role": {
    props: { word: "Philanthropy", roleColor: "#7ac29a", size: "small" },
    draws: ["frame", "dot", "word"],
  },
  "a role with no color": {
    props: { word: "Second floor", roleColor: null, size: "small" },
    draws: ["frame", "dot", "word"],
  },
  "words alone": { props: { word: "2 more" }, draws: ["frame", "word"] },
};
