import type { ThreadSummaryProps } from "./thread-summary.model";

const jordan = { id: "jordan", name: "Jordan Hale", src: null };
const maya = { id: "maya", name: "Maya Kim", src: null };

export const threadSummaryStates: Record<string, ThreadSummaryProps> = {
  "two people answered": {
    faces: [jordan, maya],
    count: "3 replies",
    last: "Last reply today at 4 PM",
  },
  "under your own bubble": { faces: [maya], count: "1 reply", own: true },
};
