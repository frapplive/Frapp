import * as Sentry from "@sentry/nextjs";
import type { HouseEvent } from "@repo/house-scene/view";

type Pace = Extract<HouseEvent, { type: "pace" }>;

/**
 * How the house ran on a real computer, one span for each place it stood in,
 * named as the phone's are (its `house-report.ts`), so both are read together.
 */
export function reportHousePace(pace: Pace): void {
  Sentry.startInactiveSpan({
    name: `house at ${pace.place}`,
    op: "ui.house",
    forceTransaction: true,
    attributes: {
      "house.frames": pace.frames,
      "house.slow_frames": pace.slow,
      "house.worst_gap_ms": Math.round(pace.worst),
      "house.density": pace.density,
    },
  }).end();
}

/** The drawing is gone, so the page stands on Frapp's plain ground. */
export function reportHouseFailure(reason: string): void {
  Sentry.captureMessage("House stopped drawing", {
    level: "warning",
    extra: { reason },
  });
}
