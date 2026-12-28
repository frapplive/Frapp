import type { ScheduledCountProps } from "./scheduled-count.model";

export const scheduledCountStates: Record<string, ScheduledCountProps> = {
  "two waiting": {
    label: "2 scheduled messages · next tomorrow at 9:00 AM",
    failed: 0,
  },
  "one that didn't send": {
    label: "3 scheduled messages · next Friday at 7:00 PM",
    failed: 1,
  },
};
