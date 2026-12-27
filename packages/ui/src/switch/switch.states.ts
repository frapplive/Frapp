import type { PlateSide } from "../stands-on/stands-on";
import type { SwitchProps } from "./switch.model";

type State = {
  props: Pick<SwitchProps, "checked" | "disabled" | "locked">;
  on: PlateSide | null;
};

/** Every state a switch can be in, and what it stands on. */
export const switchStates: Record<string, State> = {
  on: { props: { checked: true }, on: null },
  off: { props: { checked: false }, on: null },
  "on, and saving": { props: { checked: true, disabled: true }, on: null },
  "off, and saving": { props: { checked: false, disabled: true }, on: null },
  "on, on a plate": { props: { checked: true }, on: "rest" },
  "off, on a plate": { props: { checked: false }, on: "rest" },
  "on, on a dark plate's end": { props: { checked: true }, on: "night" },
  "off, on a dark plate's end": { props: { checked: false }, on: "night" },
  "on, on a bright plate's end": { props: { checked: true }, on: "day" },
  "off, on a bright plate's end": { props: { checked: false }, on: "day" },
};
