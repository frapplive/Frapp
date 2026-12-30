import { COUNCIL_EVENT_ROLE_STARTS } from "./council-events";
import type { EmailReach } from "./email-reach";

/**
 * A council's list of its chapters' officers (#8921,
 * `spec/behavior/council-officers.md`): the jobs a council looks for in every
 * chapter, which of a chapter's own roles do each, and the words both apps
 * show.
 */

/** Every role in a chapter's top tier. */
export const COUNCIL_EXEC_BOARD = "Exec board";

/** The jobs, in the order both sides list them. */
export const COUNCIL_JOBS = [
  COUNCIL_EXEC_BOARD,
  ...COUNCIL_EVENT_ROLE_STARTS,
] as const;
export type CouncilJob = (typeof COUNCIL_JOBS)[number];

/** Roles one job can be matched to. */
export const COUNCIL_JOB_ROLES_MAX = 20;

/**
 * Where a chapter stands on a job. `matched`: it picked the roles. `own`: they
 * filled themselves in (an officer every chapter has, a role of that name, or
 * its exec board). `none`: it said it has nobody. `open`: not answered.
 */
export const COUNCIL_JOB_STATES = ["matched", "own", "none", "open"] as const;
export type CouncilJobState = (typeof COUNCIL_JOB_STATES)[number];

/**
 * Whether a council gets an officer's email. `hidden`: Apple keeps it.
 * `missing`: they have none. `off`: they don't share it.
 */
export const OFFICER_EMAIL_STATES = [
  "shared",
  "hidden",
  "missing",
  "off",
] as const;
export type OfficerEmailState = (typeof OFFICER_EMAIL_STATES)[number];

/** An address nobody holds back, by whether it can be written to. */
export const OFFICER_EMAIL_STATE_OF: Record<EmailReach, OfficerEmailState> = {
  ok: "shared",
  hidden: "hidden",
  none: "missing",
};

/** A role that isn't the chapter's, or that everyone in it holds. */
export const COUNCIL_OFFICER_ROLE_CODE = "council_officer.role";

export const COUNCIL_OFFICERS_WORDS = {
  // The council's Chapters page.
  views: "Chapters or officers",
  chapters: "Chapters",
  officers: "Officers",
  jobs: "Officer role",
  noOne: "No one to email",
  states: {
    empty: "No one has this role",
    none: "They don't have this role",
    open: "Not matched yet",
  },
  emailOff: "Email not shared",
  noEmail: "No email",
  loadFailed: "Couldn't load the officers",
  loading: "Loading officers",

  // The chapter's School and council page.
  /** The page Needs you opens. */
  matchPage: "Match roles",
  matchTitle: "Officers your council can email",
  /** The same list for a chapter in no council. */
  matchTitleAlone: "Officers other chapters can message",
  choose: "Choose a role",
  dontHave: "We don't have this",
  /** Why the last role ticked stays: another answer takes its place. */
  lastRole: "Choose another first",
  roles: (count: number) => `${count} roles`,
  matchFailed: "Couldn't save that.",
  matchLoadFailed: "Couldn't load your officers",
  matchLoading: "Loading your officers",

  // Needs you.
  match: (left: number) =>
    left === 1 ? "Match 1 role" : `Match ${left} roles`,

  // An officer's own Settings.
  share: (councils: string) => `Share your email with ${councils}`,
  shareFailed: "Couldn't change that.",
  shareLoadFailed: "Couldn't load your council's setting",
} as const;
