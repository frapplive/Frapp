import type { WarnStripProps } from "./warn-strip.model";

export const warnStripStates: Record<
  string,
  Omit<WarnStripProps, "action"> & { answers: string | null }
> = {
  "with what answers it": {
    symbol: "pause",
    lead: "Your sign-up form is closed. Nobody new can fill it out.",
    answers: "Open form",
  },
  "nothing to press": {
    symbol: "home",
    lead: "2 chapters are left off this form.",
    answers: null,
  },
};
