import type { components } from "@repo/api-sdk";
import { COUNCIL_CHECK_IN_NAME_MAX } from "@repo/validation";

/**
 * Checking in to a council's event (#8909, `council-events.md` § Checking in):
 * what the big screen, a scan and the short form say, shared by web and phone.
 */
export type CouncilScreen = components["schemas"]["CouncilScreenDto"];
export type CouncilCheckInStart =
  components["schemas"]["CouncilCheckInStartDto"];
export type CouncilCheckInHere = components["schemas"]["CouncilCheckInHereDto"];
export type CouncilCheckInDone = components["schemas"]["CouncilCheckInDoneDto"];

export const COUNCIL_CHECK_IN_WORDS = {
  // The big screen
  scan: "Scan to check in",
  here: "here",
  fullScreen: "Full screen",
  leaveFullScreen: "Leave full screen",
  codeLabel: "Check-in code",
  screenLoading: "Loading the code",
  screenFailed: "The code didn't load",
  screenGone: "This link doesn't work any more",
  offline: "No connection",
  // A scan
  loading: "Checking in",
  failed: "You're not checked in yet",
  youreHere: "You're here",
  shared: (council: string) => `shared with ${council}`,
  changed: "That code has changed",
  changedLine: "Scan the one on the screen now.",
  closed: "Check-in isn't open",
  gone: "This event isn't there any more",
  tryAgain: "Try again",
  // The short form
  title: "Check in",
  name: "Your name",
  chapter: "Your chapter",
  pickChapter: "Choose a chapter",
  role: "Your role",
  noRole: "None of these",
  needsName: "Add your name",
  needsChapter: "Choose your chapter",
  needsRole: "Choose your role",
  signIn: "Sign in to Frapp",
  submit: "Check in",
  submitFailed: "You're not checked in",
  someoneElse: "Check in someone else",
} as const;

/** How the big screen stands: its code, or why there is none. */
export type CouncilScreenState = "code" | "closed" | "offline";

/**
 * A code is good for the window after the one it was drawn in, so a read that
 * fails once changes nothing. Past that the code on screen has stopped working
 * and comes down, rather than turning everyone away.
 */
export function councilScreenState(
  screen: CouncilScreen,
  { readAt, failedAt }: { readAt: number; failedAt: number },
): CouncilScreenState {
  if (!screen.code) return "closed";
  const { rotates_in_ms: left, window_ms: window } = screen.code;
  return failedAt - readAt > left + window ? "offline" : "code";
}

/** What stands over the code, or in its place. */
export const COUNCIL_SCREEN_LINES: Record<CouncilScreenState, string> = {
  code: COUNCIL_CHECK_IN_WORDS.scan,
  closed: COUNCIL_CHECK_IN_WORDS.closed,
  offline: COUNCIL_CHECK_IN_WORDS.offline,
};

const SCREEN_POLL_MS = 4_000;
const CLOSED_POLL_MS = 10_000;

/** When the big screen reads again: as the code changes, or for the count. */
export function councilScreenPollMs(screen: CouncilScreen | undefined): number {
  if (!screen?.code) return CLOSED_POLL_MS;
  return Math.max(
    500,
    Math.min(SCREEN_POLL_MS, screen.code.rotates_in_ms + 150),
  );
}

/** The short form as it is typed. `role` "" is None of these. */
export type CouncilCheckInDraft = {
  name: string;
  chapterId: string | null;
  role: string | null;
};

export const NO_COUNCIL_ROLE = "";

export const NEW_COUNCIL_CHECK_IN: CouncilCheckInDraft = {
  name: "",
  chapterId: null,
  role: null,
};

/** What is still to fill in, in the form's words, or null when it can be sent. */
export function councilCheckInUnmet(
  draft: CouncilCheckInDraft,
  roles: readonly string[],
): string | null {
  const name = draft.name.trim();
  if (!name || name.length > COUNCIL_CHECK_IN_NAME_MAX) {
    return COUNCIL_CHECK_IN_WORDS.needsName;
  }
  if (!draft.chapterId) return COUNCIL_CHECK_IN_WORDS.needsChapter;
  if (roles.length > 0 && draft.role === null) {
    return COUNCIL_CHECK_IN_WORDS.needsRole;
  }
  return null;
}
