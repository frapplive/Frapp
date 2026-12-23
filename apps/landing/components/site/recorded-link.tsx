"use client";

import Link from "next/link";
import { captureLandingCta } from "../../lib/posthog/client";
import type { LandingCta, LandingCtaSurface } from "../../lib/posthog/events";

/**
 * Next doesn't scroll for a press on the address the page is already at, and
 * then doesn't for the press after it either. So a second press on Pricing, or
 * the logo at the bottom of Home, is kept from Next and goes there here.
 */
function goAgain(event: React.MouseEvent<HTMLAnchorElement>) {
  const link = event.currentTarget;
  const newTab =
    event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
  if (newTab || link.href !== window.location.href) return;
  event.preventDefault();
  if (link.hash) document.getElementById(link.hash.slice(1))?.scrollIntoView();
  else window.scrollTo({ top: 0 });
}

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
  return (
    <Link
      {...link}
      onClick={(event) => {
        captureLandingCta(cta, surface);
        goAgain(event);
      }}
    />
  );
}
