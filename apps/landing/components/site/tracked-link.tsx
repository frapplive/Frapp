"use client";

import Link from "next/link";
import { captureLandingCta } from "../../lib/posthog/client";
import type { LandingCta, LandingCtaSurface } from "../../lib/posthog/events";

/** A link whose click is counted as a call to action. */
export function TrackedLink({
  cta,
  surface,
  href,
  className,
  children,
}: {
  cta: LandingCta;
  surface: LandingCtaSurface;
  href: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={className} onClick={() => captureLandingCta(cta, surface)}>
      {children}
    </Link>
  );
}
