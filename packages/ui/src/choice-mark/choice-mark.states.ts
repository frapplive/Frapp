import type { ChoiceMarkProps } from "./choice-mark.model";

/** Every state a mark can be in, and whether either drawing shows its tick. */
export const choiceMarkStates: Record<
  string,
  { props: ChoiceMarkProps; ticked: boolean }
> = {
  "one of several, not picked": {
    props: { shape: "round", checked: false },
    ticked: false,
  },
  "one of several, picked": {
    props: { shape: "round", checked: true },
    ticked: true,
  },
  "any of several, not picked": {
    props: { shape: "square", checked: false },
    ticked: false,
  },
  "any of several, picked": {
    props: { shape: "square", checked: true },
    ticked: true,
  },
  "a task still open past its time": {
    props: { shape: "round", checked: false, late: true },
    ticked: false,
  },
  "a photo, not picked": {
    props: { shape: "round", checked: false, on: "photo" },
    ticked: false,
  },
  "a photo, picked": {
    props: { shape: "round", checked: true, on: "photo" },
    ticked: true,
  },
  "picked, and it can't be changed": {
    props: { shape: "square", checked: true, disabled: true },
    ticked: true,
  },
};
