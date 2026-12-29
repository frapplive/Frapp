"use client";

import type { ReactNode } from "react";
import { size, space } from "@repo/theme/tokens";
import { cn } from "../ui/cn";
import { useElementWidth } from "../ui/element-width";

/** The wall and the days stand side by side from here: two walls and the gap. */
const BESIDE_WIDTH = size.wall * 2 + space[6];

/** Whether the wall has room beside the days, for {@link CalendarColumns}. */
export function useWallBeside() {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  return { ref, beside: width === null || width >= BESIDE_WIDTH };
}

/** The calendar on the wall, and the days beside it, or under it. */
export function CalendarColumns({
  room: { ref, beside },
  wall,
  children,
}: {
  room: ReturnType<typeof useWallBeside>;
  wall: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      ref={ref}
      className={cn(
        "fr:flex fr:flex-1 fr:gap-6",
        beside ? "fr:items-start" : "fr:flex-col",
      )}
    >
      <div
        className={cn(
          "fr:flex fr:flex-col fr:gap-8",
          beside && "fr:sticky fr:top-0 fr:w-wall fr:shrink-0",
        )}
      >
        {wall}
      </div>
      <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:gap-6 fr:self-stretch">
        {children}
      </div>
    </div>
  );
}
