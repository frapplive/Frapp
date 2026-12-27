import type { lockedLook } from "./locked.look";
import type { LockedValueProps } from "./locked.model";

type Part = keyof typeof lockedLook.parts;

/** Every way a locked value is drawn, and the parts either drawing must show. */
export const lockedStates: Record<
  string,
  { props: LockedValueProps; draws: Part[] }
> = {
  "at a row's end": {
    props: { children: "Founders", why: "Your rank or higher" },
    draws: ["value", "words"],
  },
  "in a field's place": {
    props: { children: "Westfield University", tone: "body" },
    draws: ["value", "words"],
  },
};
