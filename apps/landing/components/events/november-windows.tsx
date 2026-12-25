"use client";

import { captureLandingCta } from "../../lib/posthog/client";

/** The month's windows, one to look into at a time. */
export function NovemberWindows(group: React.ComponentProps<"div">) {
  return (
    <div
      {...group}
      role="radiogroup"
      onChange={() => captureLandingCta("look-in-window", "scene")}
    />
  );
}
