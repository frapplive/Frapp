import * as Sentry from "@sentry/nextjs";

let reported = false;

/** The house can't be drawn, so the page goes on without it. One report says so, however many houses it has. */
export function reportHouseFailure(reason: string): void {
  if (reported) return;
  reported = true;
  Sentry.captureMessage("House stopped drawing", {
    level: "warning",
    extra: { reason },
  });
}
