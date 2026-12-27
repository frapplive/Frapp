"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useHomePlaces, type HomePart } from "@repo/hooks/home-places";
import type { ReadsState } from "@repo/hooks/first-try";
import { SkeletonLine } from "@repo/ui/web/skeleton";
import { LIST_HEADING_CLASS } from "./list-heading";

/**
 * One section's place over the sidebar's channels: while its reads are out
 * it is as tall as it was last time (`home-places.ts`), so nothing under it
 * moves when it lands. On a first visit it draws nothing until every section
 * can be drawn with the channels.
 */
export function HomePlace({
  part,
  state,
  asLoaded = true,
  children,
}: {
  part: HomePart;
  state: ReadsState;
  /** False while the member has it unfolded further than it opens. */
  asLoaded?: boolean;
  /** The section, or `null` while it has nothing to show. */
  children: ReactNode;
}) {
  const { held, settled, waiting, landed } = useHomePlaces();
  const place = useRef<HTMLDivElement>(null);
  const coming = state === "coming";
  // Before paint, so a list opened again never flashes its bars.
  useLayoutEffect(() => {
    if (!coming) landed(part);
  }, [coming, landed, part]);
  useLayoutEffect(() => {
    if (waiting || state !== "in" || !asLoaded || !place.current) return;
    settled(part, place.current.offsetHeight);
  });
  return (
    <div
      ref={place}
      style={coming ? { minHeight: held[part] } : undefined}
      className="fr:shrink-0"
    >
      {waiting
        ? null
        : (children ?? (coming && held[part] ? <PlaceBars /> : null))}
    </div>
  );
}

/** A heading and a line under it. Not the kit's `Skeleton`: that holds the page as not ready, and the sidebar is there to use the whole time. */
function PlaceBars() {
  return (
    <div aria-hidden="true">
      <div className={LIST_HEADING_CLASS}>
        <SkeletonLine width="short" size="meta" />
      </div>
      <div className="fr:px-3 fr:py-2">
        <SkeletonLine width="long" />
      </div>
    </div>
  );
}
