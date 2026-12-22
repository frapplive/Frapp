import type { HouseCounts, HouseState } from "@repo/validation/house";

/**
 * The chapter house as both apps' galleries show it (#8609): every state, and
 * the chapters that try its windows, from a founder alone to one of 80.
 */
export const HOUSE_SAMPLES: readonly {
  label: string;
  state: HouseState;
  counts: HouseCounts | null;
}[] = [
  {
    label: "Lit: 30 of 47 are home",
    state: "lit",
    counts: { home: 30, total: 47, yours: "home" },
  },
  {
    label: "Lit, with your window kept for you",
    state: "lit",
    counts: { home: 30, total: 47, yours: "seat" },
  },
  {
    label: "Arriving: your window last",
    state: "arriving",
    counts: { home: 31, total: 47, yours: "home" },
  },
  {
    label: "New faces: two since you were last here",
    state: "newFaces",
    counts: { home: 32, total: 47, yours: "home", arrived: 2 },
  },
  {
    label: "Greyed: a link that no longer works",
    state: "greyed",
    counts: null,
  },
  { label: "Empty: no chapter yet", state: "empty", counts: null },
  { label: "Lights on: sign-in", state: "lightsOn", counts: null },
  {
    label: "Founding day: you alone",
    state: "lit",
    counts: { home: 1, total: 1, yours: "home" },
  },
  {
    label: "80 members, all home",
    state: "lit",
    counts: { home: 80, total: 80, yours: "home" },
  },
];
