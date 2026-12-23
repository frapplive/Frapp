"use client";

import Link from "next/link";
import { captureLandingCta } from "../../lib/posthog/client";
import type { LandingCta, LandingCtaSurface } from "../../lib/posthog/events";

/**
 * A link whose press is recorded with where it sat. Use it where no page view
 * on this site follows: a link into the web app, or to a part of the page.
 */
export function RecordedLink({
  cta,
  surface,
  ...link
}: { cta: LandingCta; surface: LandingCtaSurface } & React.ComponentProps<
  typeof Link
>) {
  return <Link {...link} onClick={() => captureLandingCta(cta, surface)} />;
}
