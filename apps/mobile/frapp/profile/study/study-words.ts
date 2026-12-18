/**
 * The words of Profile › Hours › Study on the phone (#7438) that no shared
 * module already holds. The session's own lines (a refusal, an ending, the
 * End confirm) come from `useStudySession` and `@repo/hooks/study/`, so the
 * two phones word a session the same way until today's screen is deleted.
 */
import type { PointWords } from "@repo/validation";

/** Each line that names points takes the chapter's own word (#7551). */
export const STUDY_WORDS = {
  start: "Start studying",
  starting: "Starting…",
  zone: "Study zone",
  pickZone: "Pick a zone",
  pickZoneFirst: "Study zone needed",
  /** Start's hover word once a refusal withdrew it; the line under it says why. */
  startRefused: "Start unavailable",
  loading: "Loading your study sessions",
  sessionsFailed: "Your study sessions didn't load",
  zonesFailed: "The study zones didn't load",
  noZonesOfficer: "No study zones yet. Add one from Frapp on the web.",
  noZonesMember: "No study zones yet. An officer adds them.",
  insideZone: "Inside the zone",
  paused: "Paused",
  credited: "of credited study time",
  stale: (words: PointWords) =>
    `Location unconfirmed · closes without ${words.points} after 10 minutes`,
  focusTimer: "Focus timer",
  focusOff: "25 minutes of focus, then a short break",
  keepScreenOn: "Keep screen on",
  keepScreenOnDetail: "The phone won't lock while this session runs",
  end: "End session",
  ending: "Ending…",
  primerTitle: "Location check",
  primerBody: (words: PointWords) =>
    `Frapp confirms you're in the study zone when you start, and again every five minutes while you study. That check is what turns your time into chapter ${words.points}.`,
  primerForeground:
    "Location is read only while Frapp is open, never in the background.",
  primerStored: "Nothing is stored beyond the zone check itself.",
  primerContinue: "Continue",
  primerNotNow: "Not now",
  primerOpenSettings: "Open Settings",
  primerBlocked: (step: string) =>
    `Location is turned off for Frapp. ${step}, then start your session.`,
} as const;
