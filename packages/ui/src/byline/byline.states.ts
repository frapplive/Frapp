import type { BylineProps } from "./byline.model";

export const bylineStates: Record<string, BylineProps> = {
  "a name and a time": { name: "Jordan Hale", time: "4:12 PM" },
  "a role's color, and holly": {
    name: "Maya Kim",
    tint: "#8ab4f8",
    flair: { candles: null },
    time: "Friday at 4:12 PM",
  },
  "a flagged message": {
    name: "Sam Ortiz",
    time: "4:12 PM",
    flag: { says: "Important", important: true },
  },
  "over your own bubble": { name: "You", own: true, time: "4:14 PM" },
};
