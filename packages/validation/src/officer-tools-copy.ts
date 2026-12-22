/**
 * Words two officer tools in Chapter settings say (#6031), in the shape of
 * Discord's channel settings (Paul, 2026-11-20): the Reports form and Study
 * zones. Both are web-only (`spec/ui/mobile/navigation.md`
 * § Web-only tools), so only web reads these; they live here with the rest of
 * the settings pages' words so a phone port starts from the same sentences.
 */

export type ReportKindKey = "attendance" | "points" | "roster" | "service";

/** The Reports export form (`/settings?tab=reports&page=reports`). */
export const REPORTS_COPY = {
  report: "Report",
  event: "Event",
  member: "Member",
  dates: "Dates",
  timeWindow: "Time window",
  /** The Dates row's line while Custom has neither date (#6031). */
  customNeedsDate: "Pick a From or To date.",
  from: "From",
  to: "To",
  allEvents: "All events",
  allMembers: "All members",
  thisSemester: "This semester",
  allTime: "All time",
  custom: "Custom",
  downloadPdf: "Download PDF",
  generate: "Generate report",
  export: "Export",
  preview: "Preview",
  kinds: {
    attendance: "Attendance",
    points: "Points",
    roster: "Member roster",
    service: "Service hours",
  } satisfies Record<ReportKindKey, string>,
  /** The group's footnote: what the chosen report holds. */
  holds: {
    attendance: "Each member's status and check-in time.",
    points: "Each member's points by category over the time window.",
    roster: "Every member with their role, join date and balance.",
    service: "Each service entry, approved and pending, with its hours.",
  } satisfies Record<ReportKindKey, string>,
} as const;

/** The Preview group's heading: "Preview · 25 of 132 rows", "Preview · 1 row". */
export function reportPreviewHeading(total: number | null, shown = 25): string {
  if (total === null) return REPORTS_COPY.preview;
  const rows = (n: number) =>
    `${n.toLocaleString("en-US")} ${n === 1 ? "row" : "rows"}`;
  return total > shown
    ? `${REPORTS_COPY.preview} · ${shown.toLocaleString("en-US")} of ${rows(total)}`
    : `${REPORTS_COPY.preview} · ${rows(total)}`;
}

/** Study zones' list and its map editor. */
export const STUDY_ZONES_COPY = {
  zones: "Zones",
  /** At a zone row's end, for a zone switched off. */
  off: "Off",
  name: "Name",
  earns: "Earns",
  points: "Points",
  every: "Every",
  shortestSession: "Shortest session",
  pauseGrace: "Pause grace",
  /** Each Earns box's unit, plural; `studyZoneRuleUnit` picks by the box. */
  pointsUnit: "points",
  minutesUnit: "minutes",
  earnsFootnote:
    "Shorter sessions earn nothing. A session left in the background past its grace ends.",
} as const;

/**
 * The unit after an Earns box, agreeing with what's in it: "1 point",
 * "30 minutes". A box left empty or mid-edit reads plural.
 */
export function studyZoneRuleUnit(
  unit: "points" | "minutes",
  value: string | number,
): string {
  const one = String(value).trim() === "1";
  if (unit === "points") return one ? "point" : STUDY_ZONES_COPY.pointsUnit;
  return one ? "minute" : STUDY_ZONES_COPY.minutesUnit;
}
