"use client";

import { useMemo } from "react";
import { useShellLook } from "@repo/hooks/shell-look";
import {
  hasCouncilCalendar,
  hasCouncilChapters,
  hasCouncilRecruitment,
} from "@repo/validation";
import {
  CHAPTERS_ROW,
  COUNCIL_CALENDAR_ROW,
  COUNCIL_RECRUITMENT_ROW,
  MORE_PLACES,
  PLACE_ROWS,
  type NavRow,
} from "./sidebar-look";

/**
 * The sidebar's rows, and what More holds, for this member: as this browser
 * last saw them while the live answers are out (`useShellLook`).
 */
export function useSidebarRows(): {
  rows: NavRow[];
  more: (typeof MORE_PLACES)[number][];
} {
  const { access, places } = useShellLook();
  return useMemo(() => {
    const rows: NavRow[] = PLACE_ROWS.filter(({ key }) => places.includes(key));
    const after = rows.findIndex((entry) => entry.key === "messages") + 1;
    rows.splice(
      after,
      0,
      ...(hasCouncilCalendar(access) ? [COUNCIL_CALENDAR_ROW] : []),
      ...(hasCouncilRecruitment(access) ? [COUNCIL_RECRUITMENT_ROW] : []),
      ...(hasCouncilChapters(access) ? [CHAPTERS_ROW] : []),
    );
    return {
      rows,
      more: MORE_PLACES.filter((place) => places.includes(place)),
    };
  }, [access, places]);
}
