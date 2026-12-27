import type { iconButtonLook } from "./icon-button.look";
import type { IconButtonProps, IconButtonSize } from "./icon-button.model";

type Part = keyof typeof iconButtonLook.parts;

/** `size` is left out at each side's own. */
export const iconButtonStates: Record<
  string,
  {
    props: IconButtonProps & { size?: Exclude<IconButtonSize, "base"> };
    off?: true;
    draws: Part[];
  }
> = {
  "in a header": {
    props: { symbol: "search", label: "Search" },
    draws: ["frame"],
  },
  "in a row": {
    props: { symbol: "more", label: "More for Calendar", size: "small" },
    draws: ["frame"],
  },
  "one that is on": {
    props: { symbol: "filter", label: "Filter", tone: "on" },
    draws: ["frame"],
  },
  "an answer given": {
    props: { symbol: "thumbsUp", given: true, label: "Good answer" },
    draws: ["frame"],
  },
  "by itself on a pane": {
    props: { symbol: "copy", label: "Copy link", surface: "filled" },
    draws: ["frame"],
  },
  "on a colored card": {
    props: { symbol: "close", label: "Close", surface: "card" },
    draws: ["frame"],
  },
  "on a ticket's bright end": {
    props: { symbol: "close", label: "Close", surface: "paper" },
    draws: ["frame"],
  },
  "with nothing to do": {
    props: { symbol: "forward", label: "Next week" },
    off: true,
    draws: ["frame"],
  },
};
