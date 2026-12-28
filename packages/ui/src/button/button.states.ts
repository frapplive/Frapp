import type { buttonLook } from "./button.look";
import type { ButtonProps, ButtonSize, ButtonStands } from "./button.model";

type Part = keyof typeof buttonLook.parts;

/**
 * Every state a button can be in, the parts either drawing must show, and the
 * symbols and marks beside its words, in order. `size` is left out at each side's own.
 */
export const buttonStates: Record<
  string,
  {
    props: ButtonProps & { size?: Exclude<ButtonSize, "base"> };
    stands?: ButtonStands;
    draws: Part[];
    symbols?: string[];
    marks?: string[];
  }
> = {
  "the main action": {
    props: { label: "Take attendance", variant: "main" },
    draws: ["frame", "label"],
  },
  "in the chapter's color": {
    props: { label: "Make the event", variant: "accent" },
    draws: ["frame", "label"],
  },
  "beside it": { props: { label: "More time" }, draws: ["frame", "label"] },
  "one that destroys": {
    props: { label: "Remove", variant: "danger" },
    draws: ["frame", "label"],
  },
  "one that throws work away": {
    props: { label: "Discard", variant: "quietDanger" },
    draws: ["frame", "label"],
  },
  "one that is on": {
    props: { label: "Filter", variant: "quietOn", symbol: "filter", count: 2 },
    draws: ["frame", "label", "count"],
    symbols: ["filter"],
  },
  "one that holds a yes": {
    props: { label: "2 hours", variant: "quietOk", opensMenu: true },
    draws: ["frame", "label"],
    symbols: ["expand"],
  },
  "words alone": {
    props: { label: "Have a password?", variant: "plain" },
    draws: ["frame", "label"],
  },
  "in a row": {
    props: { label: "Edit", size: "small", symbol: "edit" },
    draws: ["frame", "label"],
    symbols: ["edit"],
  },
  "a page's question": {
    props: { label: "Next person", variant: "accent", size: "stage" },
    draws: ["frame", "label"],
  },
  "one of its answers, the one given": {
    props: {
      label: "Yes",
      variant: "main",
      size: "answer",
      symbol: "check",
      picked: true,
    },
    draws: ["frame", "label"],
    symbols: ["check"],
  },
  "with an account's mark": {
    props: { label: "Continue with Google", brand: "google", wide: true },
    draws: ["frame", "label"],
    marks: ["google"],
  },
  "over the house": {
    props: { label: "Continue with email", size: "large" },
    stands: { onHouse: true },
    draws: ["frame", "label"],
  },
  "over the house, and not yet": {
    props: {
      label: "Continue",
      size: "large",
      unmet: "Add your email first",
    },
    stands: { onHouse: true },
    draws: ["frame", "label"],
  },
  "the main action, not yet": {
    props: { label: "Mark done", variant: "main", unmet: "Add the link first" },
    draws: ["frame", "label"],
  },
  "the main action, on its way": {
    props: { label: "Saving", variant: "main", pending: true },
    draws: ["frame", "label"],
  },
  "in the chapter's color, not yet": {
    props: { label: "Next person", variant: "accent", unmet: "Vote first" },
    draws: ["frame", "label"],
  },
  "beside it, on its way": {
    props: { label: "Sending back", pending: true },
    draws: ["frame", "label"],
  },
  "words alone, on their way": {
    props: { label: "Send again", variant: "plain", pending: true },
    draws: ["frame", "label"],
  },
};
