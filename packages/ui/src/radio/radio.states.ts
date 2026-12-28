import type { rowLook } from "../row/row.look";
import type { RowSize } from "../row/row.model";
import type { radioLook } from "./radio.look";

type Part = keyof typeof radioLook.parts;

const picture: Part[] = ["picture", "ring", "name"];

/** Two pictures to pick from, and which is picked. */
export const radioStates: Record<
  string,
  { value: "roomy" | "tight" | null; disabled?: boolean; draws: Part[] }
> = {
  "nothing picked yet": { value: null, draws: [...picture, ...picture] },
  "one picked": { value: "tight", draws: [...picture, ...picture] },
  "picked, and can't change": {
    value: "roomy",
    disabled: true,
    draws: [...picture, ...picture],
  },
};

type RowPart = keyof typeof rowLook.parts;

const row: RowPart[] = ["row", "title"];

/** Two rows to pick from, which are rows as any list draws them. */
export const radioRowStates: Record<
  string,
  {
    value: "roomy" | "tight" | null;
    disabled?: boolean;
    size?: RowSize;
    /** The line under the second. */
    meta?: string;
    draws: RowPart[];
  }
> = {
  "nothing picked yet": { value: null, draws: [...row, ...row] },
  "one picked": { value: "tight", draws: [...row, ...row] },
  "one with a line": {
    value: "roomy",
    meta: "More on the screen",
    draws: [...row, ...row, "meta"],
  },
  "in a long list": {
    value: "roomy",
    size: "compact",
    draws: [...row, ...row],
  },
  "picked, and can't change": {
    value: "roomy",
    disabled: true,
    draws: [...row, ...row],
  },
};
