import type { groupLook } from "./group.look";

type Part = keyof typeof groupLook.parts;

/** What a group holds, and the parts both drawings must show round it. */
export const groupStates: Record<string, { rows: string[]; draws: Part[] }> = {
  "one row": { rows: ["Maya Kim"], draws: ["group"] },
  "a list": {
    rows: ["Maya Kim", "Devon Price", "Sam Ortiz"],
    draws: ["group"],
  },
};
