"use client";

import Link from "next/link";
import { captureLandingCta } from "../../lib/posthog/client";
import type { LandingCta, LandingCtaSurface } from "../../lib/posthog/events";

/**
 * Next doesn't scroll for a press on the address the page is already at, and
 * then doesn't for the press after it either. So a press on Pricing at the
 * bottom of Pricing, or on the logo at the bottom of Home, is kept from Next
 * and goes to the top here.
 */
function goAgain(event: React.MouseEvent<HTMLAnchorElement>): boolean {
  const link = event.currentTarget;
  const newTab =
    event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
  if (newTab || link.href !== window.location.href) return false;
  event.preventDefault();
  window.scrollTo({ top: 0 });
  return true;
}

/**
 * A link whose press is recorded with where it sat. Use it where no page view
 * on this site follows, such as a link into the web app.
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

/**
 * A link to a page of this site. The page view that follows is its record, so
 * only a press on the page it's already on, which goes to the top, needs one.
 */
export function PageLink({
  surface,
  ...link
}: { surface: LandingCtaSurface } & React.ComponentProps<typeof Link>) {
  return (
    <Link
      {...link}
      onClick={(event) => {
        if (goAgain(event)) captureLandingCta("back-to-top", surface);
      }}
    />
  );
}
