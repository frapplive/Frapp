import type { AddLineProps } from "./add-line.model";

/** Every state it can be in. */
export const addLineStates: Record<string, Omit<AddLineProps, "onAdd">> = {
  "ready to type in": {
    label: "Add an agenda item",
    placeholder: "Add an item",
  },
  "it can't be typed in now": {
    label: "Add an agenda item",
    placeholder: "Add an item",
    disabled: true,
  },
};
