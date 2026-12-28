import type { ReleaseLineProps } from "./release-line.model";

export const releaseLineStates: Record<string, ReleaseLineProps> = {
  "on its own": {
    change: {
      place: "everywhere",
      line: "The cards in a chat look the same on the web and on the phone.",
    },
  },
  "in a list": {
    change: { place: "phone", line: "A task opens as its card." },
    grouped: true,
  },
  "new in the latest update": {
    change: { place: "web", line: "Dates are easier to pick." },
    grouped: true,
    fresh: true,
  },
};
