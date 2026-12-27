import type { unreadLook } from "./unread.look";
import type { UnreadCountProps } from "./unread.model";

type Part = keyof typeof unreadLook.parts;

/** Every count there can be, and the parts both drawings must show. */
export const unreadStates: Record<
  string,
  { props: UnreadCountProps; draws: Part[] }
> = {
  one: { props: { count: 1 }, draws: ["count", "figure"] },
  "more than it says": { props: { count: 240 }, draws: ["count", "figure"] },
  "on a sidebar's row": {
    props: { count: 12, size: "base" },
    draws: ["count", "figure"],
  },
  none: { props: { count: 0 }, draws: [] },
};
