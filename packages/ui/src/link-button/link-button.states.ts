import type { linkButtonLook } from "./link-button.look";
import type { LinkButtonProps } from "./link-button.model";

type Part = keyof typeof linkButtonLook.parts;

/** Every state a link can be in, and the symbols beside its words, in order. */
export const linkButtonStates: Record<
  string,
  { props: LinkButtonProps; draws: Part[]; symbols?: string[] }
> = {
  "in a heading": { props: { label: "Add people" }, draws: ["frame", "label"] },
  "in a small line": {
    props: { label: "Clear all", size: "meta" },
    draws: ["frame", "label"],
  },
  "the lesser way": {
    props: { label: "Enter the result", tone: "quiet" },
    draws: ["frame", "label"],
  },
  "among a page's words": {
    props: { label: "Settings", tone: "words" },
    draws: ["frame", "label"],
  },
  "in a card, with nothing else to say it is a press": {
    props: { label: "Try again", tone: "words", underlined: true },
    draws: ["frame", "label"],
  },
  "on its way": {
    props: {
      label: "Try another sign-in",
      tone: "words",
      underlined: true,
      pending: true,
    },
    draws: ["frame", "label"],
  },
  "to a page of its own": {
    props: { label: "All meetings", opens: true },
    draws: ["frame", "label"],
    symbols: ["open"],
  },
  "the way back": {
    props: { label: "Roles", symbol: "back" },
    draws: ["frame", "label"],
    symbols: ["back"],
  },
  "with nothing to do": {
    props: { label: "Mark all read", disabled: true },
    draws: ["frame", "label"],
  },
  "not yet": {
    props: { label: "Start a vote", unmet: "Nobody is ready" },
    draws: ["frame", "label"],
  },
};
