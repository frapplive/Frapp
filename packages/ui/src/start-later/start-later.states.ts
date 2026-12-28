import type { StartLaterProps } from "./start-later.model";

export const startLaterStates: Record<string, Omit<StartLaterProps, "lead">> = {
  "a quiet way on": { label: "Copy link" },
  "one of a pair": { label: "I have a link", strong: true },
  "not yet": { label: "Send again in 0:24", track: "Send again", held: true },
};
