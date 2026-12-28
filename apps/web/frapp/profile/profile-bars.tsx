"use client";

import { OWN_PROFILE_WORDS } from "@repo/hooks/own-profile";
import { FactBars } from "@repo/ui/web/fact";
import { FigureBars } from "@repo/ui/web/figures";
import { Skeleton, SkeletonNameCard } from "@repo/ui/web/skeleton";

/** Your Profile while it loads. */
export function ProfileBars() {
  return (
    <Skeleton
      label={OWN_PROFILE_WORDS.loading}
      className="fr:flex fr:flex-col fr:gap-5"
    >
      <SkeletonNameCard />
      <FigureBars />
      <FactBars />
    </Skeleton>
  );
}
