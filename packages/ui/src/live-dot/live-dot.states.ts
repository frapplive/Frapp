import type { LiveDotProps } from "./live-dot.model";

export const liveDotStates: Record<string, LiveDotProps> = {
  recording: { tone: "live", label: "Recording" },
  paused: { tone: "paused", label: "Paused" },
  "still to be sent": { tone: "kept" },
};
