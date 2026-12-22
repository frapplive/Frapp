"use client";

import { useMemo } from "react";
import { hasCouncilChapters } from "@repo/validation";
import {
  CHAPTERS_ROW,
  MORE_PLACES,
  PLACE_ROWS,
  type NavRow,
} from "./sidebar-look";
import { useShellAccess } from "./use-shell-access";

/** The sidebar's rows, and what More holds, for this member. */
export function useSidebarRows(): {
  rows: NavRow[];
  more: (typeof MORE_PLACES)[number][];
} {
  const { access, places } = useShellAccess();
  return useMemo(() => {
    const rows: NavRow[] = PLACE_ROWS.filter(({ key }) => places.has(key));
    if (hasCouncilChapters(access)) {
      const after = rows.findIndex((entry) => entry.key === "messages") + 1;
      rows.splice(after, 0, CHAPTERS_ROW);
    }
    return { rows, more: MORE_PLACES.filter((place) => places.has(place)) };
  }, [access, places]);
}
