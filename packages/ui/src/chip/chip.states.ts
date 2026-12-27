import type { chipLook } from "./chip.look";
import type { ChipProps } from "./chip.model";

type Part = keyof typeof chipLook.parts;

const nothing = () => undefined;

/** Every state a chip can be in, and the parts either drawing must show. */
export const chipStates: Record<string, { props: ChipProps; draws: Part[] }> = {
  "a fact": { props: { label: "Tabled" }, draws: ["frame", "label"] },
  "a fact in the chapter's color": {
    props: { label: "Pro", tone: "on" },
    draws: ["frame", "label"],
  },
  "a role in its own color": {
    props: { label: "Treasurer", tint: "#7ac29a" },
    draws: ["frame", "label"],
  },
  "a filter that is off": {
    props: { label: "Mentions", onPress: nothing, pressed: false },
    draws: ["frame", "label"],
  },
  "a filter that is on": {
    props: { label: "Mentions", onPress: nothing, pressed: true },
    draws: ["frame", "label"],
  },
  "someone picked": {
    props: {
      label: "Jordan Ellis",
      onRemove: nothing,
      removeLabel: "Remove Jordan Ellis",
    },
    draws: ["frame", "label", "remove"],
  },
  "a filter's value": {
    props: {
      about: "Type",
      label: "Social",
      onRemove: nothing,
      removeLabel: "Remove Type: Social",
    },
    draws: ["frame", "about", "label", "remove"],
  },
  "a group picked": {
    props: {
      label: "Alumni and friends of the chapter",
      count: 62,
      onRemove: nothing,
      removeLabel: "Remove Alumni and friends of the chapter",
    },
    draws: ["frame", "label", "count", "remove"],
  },
  "a group offered": {
    props: { label: "Alumni", count: 62, offer: "Add", onPress: nothing },
    draws: ["frame", "label", "count", "offer"],
  },
  "picked, and can't be taken away": {
    props: { label: "Everyone invited", fixed: true },
    draws: ["frame", "label"],
  },
  "picked, and wrong": {
    props: {
      label: "jordan@",
      wrong: true,
      onRemove: nothing,
      removeLabel: "Remove jordan@",
    },
    draws: ["frame", "label", "remove"],
  },
};
