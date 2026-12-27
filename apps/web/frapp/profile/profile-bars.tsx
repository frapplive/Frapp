"use client";

import { OWN_PROFILE_WORDS } from "@repo/hooks/own-profile";
import { FactBars } from "../ui/fact-row";
import { NameCardBars } from "../ui/name-card-bars";
import { Skeleton, SkeletonWords } from "@repo/ui/web/skeleton";

/** Your numbers, on their way: the strip they stand in. */
export function FigureBars() {
  return (
    <div
      aria-hidden="true"
      className="fr:flex fr:rounded-pane fr:border fr:border-line fr:py-3"
    >
      {[0, 1, 2].map((figure) => (
        <div key={figure} className="fr:flex-1 fr:px-4">
          <SkeletonWords size="title" width="short" />
          <SkeletonWords size="label" width="medium" />
        </div>
      ))}
    </div>
  );
}

/** Your Profile while it loads. */
export function ProfileBars() {
  return (
    <Skeleton
      label={OWN_PROFILE_WORDS.loading}
      className="fr:flex fr:flex-col fr:gap-5"
    >
      <NameCardBars />
      <FigureBars />
      <FactBars />
    </Skeleton>
  );
}
