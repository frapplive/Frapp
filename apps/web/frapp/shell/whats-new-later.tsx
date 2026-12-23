"use client";

import { useEffect, useState, type ComponentType } from "react";
import * as Sentry from "@sentry/nextjs";

/**
 * What's new, fetched once the page is up. The notes are the longest text in
 * the app and nobody waits for them, so they stay out of what every page
 * loads first (#8692). A fetch that fails is reported and nothing opens: the
 * next page load asks again.
 */
export function WhatsNewLater() {
  const [Host, setHost] = useState<ComponentType | null>(null);

  useEffect(() => {
    let gone = false;
    import("./whats-new-host").then(
      (module) => {
        if (!gone) setHost(() => module.WhatsNewHost);
      },
      (error: unknown) => {
        Sentry.captureException(error, {
          level: "warning",
          tags: { surface: "whats-new-load" },
        });
      },
    );
    return () => {
      gone = true;
    };
  }, []);

  return Host ? <Host /> : null;
}
