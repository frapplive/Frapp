import * as Sentry from "@sentry/react-native";
import type { HouseEvent } from "@repo/house-scene/view";

type Pace = Extract<HouseEvent, { type: "pace" }>;

/**
 * How the house ran on a real phone, one span for each place it stood in:
 * the pictures drawn, how many came late, the longest wait between two, and
 * how sharp it ended up. No simulator shows any of that.
 */
export function reportHousePace(pace: Pace): void {
  const span = Sentry.startInactiveSpan({
    name: `house at ${pace.place}`,
    op: "ui.house",
    forceTransaction: true,
    attributes: {
      "house.frames": pace.frames,
      "house.slow_frames": pace.slow,
      "house.worst_gap_ms": Math.round(pace.worst),
      "house.density": pace.density,
    },
  });
  span.end();
}

/** The page was lost, so a still picture is standing in for the drawing. */
export function reportHouseFailure(reason: string): void {
  Sentry.captureMessage("House stopped drawing", {
    level: "warning",
    extra: { reason },
  });
}
