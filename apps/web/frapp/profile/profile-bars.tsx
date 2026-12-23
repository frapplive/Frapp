"use client";

import { OWN_PROFILE_WORDS } from "@repo/hooks/own-profile";
import { cn } from "../ui/cn";
import { Group } from "../ui/row";
import { Skeleton, SkeletonFace, SkeletonWords } from "../ui/states";

/** The two numbers under your name, on their way. */
export function FigureBars() {
  return (
    <div aria-hidden="true" className="fr:flex fr:gap-6">
      {[0, 1].map((figure) => (
        <div key={figure} className="fr:w-face-card">
          <SkeletonWords size="heading" />
          <SkeletonWords size="meta" width="long" />
        </div>
      ))}
    </div>
  );
}

/** A label over its value; `wide` takes both columns (bio, roles, email). */
function FactBars({ wide = false }: { wide?: boolean }) {
  return (
    <div
      className={cn(
        "fr:flex fr:min-h-row fr:min-w-0 fr:flex-col fr:justify-center fr:px-control-inset fr:py-2",
        wide && "fr:col-span-2",
      )}
    >
      <SkeletonWords size="meta" width="short" />
      <SkeletonWords width="long" />
    </div>
  );
}

/** Your card, on its way. */
export function CardBars() {
  return (
    <Skeleton label={OWN_PROFILE_WORDS.loading}>
      <Group className="fr:grid fr:grid-cols-2">
        <FactBars wide />
        <FactBars wide />
        <FactBars />
        <FactBars />
        <FactBars />
        <FactBars />
      </Group>
    </Skeleton>
  );
}

/** Your Profile while it loads: your photo and name over your card. */
export function ProfileBars() {
  return (
    <>
      <div
        aria-hidden="true"
        className="fr:flex fr:flex-col fr:items-center fr:gap-3"
      >
        <SkeletonFace size="portrait" />
        <div className="fr:flex fr:w-2/5 fr:flex-col fr:gap-1">
          <SkeletonWords size="display" width="full" />
          <SkeletonWords size="meta" width="medium" />
        </div>
        <FigureBars />
      </div>
      <CardBars />
    </>
  );
}
