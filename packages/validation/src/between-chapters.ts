import {
  COUNCIL_EXEC_BOARD,
  COUNCIL_JOBS,
  type CouncilJob,
} from "./council-officers";

/**
 * Conversations that people from more than one chapter are in: a council's job
 * channels, its announcements, and two officers writing to each other
 * (`spec/behavior/chat/between-chapters.md`). The test every surface asks
 * before it offers what only a chapter's own channel has, and the words both
 * apps show.
 */

/** The channel types that people from more than one chapter are in. */
export const BETWEEN_CHAPTERS_TYPES = [
  "COUNCIL_JOB",
  "COUNCIL_ANNOUNCEMENTS",
  "SHARED_DM",
] as const;
export type BetweenChaptersType = (typeof BETWEEN_CHAPTERS_TYPES)[number];

/** Whether people from more than one chapter are in this conversation. */
export function isBetweenChapters(channel: { type?: string | null }): boolean {
  return (BETWEEN_CHAPTERS_TYPES as readonly unknown[]).includes(channel.type);
}

/** Whether a conversation is two people's, in one chapter or between two. */
export function isOneToOne(channel: { type?: string | null }): boolean {
  return channel.type === "DM" || channel.type === "SHARED_DM";
}

/**
 * How many messages someone at another chapter can be sent before they first
 * write back. `shared_first_texts()` in the database is the same number.
 */
export const SHARED_FIRST_TEXTS = 3;

/** How many conversations one person can start in a day, from every chapter together. */
export const SHARED_STARTS_PER_DAY = 20;

/** How long someone has to be in a chapter before they start one from it. */
export const SHARED_START_AFTER_HOURS = 24;

/**
 * Where a client caches the caller's conversations between chapters. The
 * chapter's own lists never hold them, so whatever is true of a channel by
 * its id reads this one too.
 */
export const SHARED_CONVERSATIONS_KEY = ["channels", "shared"] as const;

/**
 * The job a channel is for, from the key it is stored under
 * (`chat_channels.council_job`, the label in lower case), or null for one that
 * isn't a job's.
 */
export function councilJobOf(
  key: string | null | undefined,
): CouncilJob | null {
  return COUNCIL_JOBS.find((job) => job.toLowerCase() === key) ?? null;
}

/** "Presidents", "Secretaries". The exec board is already several people. */
export function councilJobPlural(job: CouncilJob): string {
  if (job === COUNCIL_EXEC_BOARD) return job;
  return job.endsWith("y") ? `${job.slice(0, -1)}ies` : `${job}s`;
}

/**
 * "17 presidents", "1 president", "12 exec board members". A null job is a
 * council's announcements, which officers of every job read: "34 officers".
 */
export function councilJobPeople(job: CouncilJob | null, n: number): string {
  if (job === COUNCIL_EXEC_BOARD) {
    return `${n} exec board ${n === 1 ? "member" : "members"}`;
  }
  const one = job ?? "Officer";
  const many = job ? councilJobPlural(job) : "Officers";
  return `${n} ${(n === 1 ? one : many).toLowerCase()}`;
}

/** Frapp's team stopped this person from writing to other chapters. */
export const SHARED_STOPPED_CODE = "chat.shared_stopped";

/** Nobody is there to read a conversation any more. */
export const SHARED_CLOSED_CODE = "chat.shared_closed";
/** A file, a GIF or a card before the other person has written. */
export const SHARED_TEXT_ONLY_CODE = "chat.shared_text_only";
/** One text more than {@link SHARED_FIRST_TEXTS} before they have. */
export const SHARED_WAIT_CODE = "chat.shared_wait";
/** Frapp hasn't checked the chapter someone starts one from. */
export const SHARED_UNCHECKED_CODE = "chat.shared_unchecked";
/** They joined it less than {@link SHARED_START_AFTER_HOURS} hours ago. */
export const SHARED_TOO_NEW_CODE = "chat.shared_too_new";
/** They started {@link SHARED_STARTS_PER_DAY} today. */
export const SHARED_DAILY_LIMIT_CODE = "chat.shared_daily_limit";

/**
 * What each refusal says, which a client shows as it is. All of it is about the
 * sender: nothing here may say what someone else did, or whether they exist.
 */
export const SHARED_STOPPED_REFUSAL =
  "You can't write to other chapters right now.";
export const SHARED_CLOSED_REFUSAL = "You can't write here now.";
export const SHARED_TEXT_ONLY_REFUSAL =
  "Only text goes through before a reply.";
export const SHARED_WAIT_REFUSAL = `You can send ${SHARED_FIRST_TEXTS} messages before a reply.`;
export const SHARED_UNCHECKED_REFUSAL =
  "Opens once Frapp has checked your chapter.";
export const SHARED_TOO_NEW_REFUSAL =
  "You can start conversations with other chapters a day after you join.";
export const SHARED_DAILY_LIMIT_REFUSAL = `You can start ${SHARED_STARTS_PER_DAY} conversations a day with other chapters.`;

/** The one answer about anybody who can't be reached, whatever the reason. */
export const SHARED_NOT_FOUND_REFUSAL = "They can't be found.";

/** A report on a conversation where that person hasn't said anything. */
export const SHARED_NOTHING_SAID_REFUSAL =
  "They haven't written anything here.";

/** How long Frapp's team can stop someone for. */
export const SHARED_STOP_LENGTHS = ["week", "until_lifted"] as const;
export type SharedStopLength = (typeof SHARED_STOP_LENGTHS)[number];

/** Who reads a report: the chapter's own officers, or Frapp's team. */
export const REPORT_READERS = ["officers", "frapp"] as const;
export type ReportReader = (typeof REPORT_READERS)[number];

/** A page only Frapp's team can open. */
export const FRAPP_TEAM_ONLY_CODE = "frapp.team_only";

export const BETWEEN_WORDS = {
  /** The section's heading in the council's own Chat. */
  withChapters: "With the chapters",
  council: "Council",
  officers: "Officers",
  /** "17 presidents, 2 council officers" */
  headerLine: (job: CouncilJob | null, officers: number, council: number) =>
    [
      councilJobPeople(job, officers),
      council > 0 &&
        `${council} council ${council === 1 ? "officer" : "officers"}`,
    ]
      .filter(Boolean)
      .join(", "),
  onlyCouncil: "Only the council posts here.",
  stopped: "You can't write to other chapters",
  reportSent: "Frapp will look at it. They won't be told.",
  notHere: "They aren't in this conversation.",

  // Two officers writing to each other.
  /** New message's row, the page behind it and the section people are found in. */
  otherChapters: "Other chapters",
  /** The same for a council, which has no chapter of its own beside them. */
  chapters: "Chapters",
  chapterCount: (n: number) => `${n} ${n === 1 ? "chapter" : "chapters"}`,
  unchecked: SHARED_UNCHECKED_REFUSAL,
  search: "Search people and chapters",
  people: "People",
  noChapters: "No other chapters yet",
  noPeople: "Nobody to message here",
  chaptersLoading: "Loading chapters",
  chaptersFailed: "Couldn't load the chapters",
  /** The title over a chapter's page. */
  chapter: "Chapter",
  chapterLoading: "Loading chapter",
  chapterFailed: "Couldn't load the chapter",
  personLoading: "Loading profile",
  personFailed: "Couldn't load the profile",
  peopleFailed: "Couldn't search other chapters",
  execBoard: COUNCIL_EXEC_BOARD,
  /** "President, Delta Nu Rho". Someone out of office is their chapter alone. */
  personLine: (title: string | null, chapterName: string | null) =>
    [title, chapterName].filter(Boolean).join(", "),
  closed: SHARED_CLOSED_REFUSAL,
  textsUsed: SHARED_WAIT_REFUSAL,
  startFailed: "Couldn't start the conversation",
  report: "Report",
  /** The title of the form that sends one. */
  reportConversation: "Report conversation",
  reportLine: "Frapp gets their last 10 messages here.",
} as const;
