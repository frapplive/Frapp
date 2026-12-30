import {
  COUNCIL_EXEC_BOARD,
  COUNCIL_JOBS,
  type CouncilJob,
} from "./council-officers";
import { joinNames } from "./ai-copy";
import { firstNameOf } from "./name-parts";

/**
 * Conversations that people from more than one chapter are in: a council's job
 * channels, its announcements, two people writing to each other, the first
 * message of which can be a request, and a group
 * (`spec/behavior/chat/between-chapters.md`). The test every surface asks
 * before it offers what only a chapter's own channel has, and the words both
 * apps show.
 */

/** The channel types that people from more than one chapter are in. */
export const BETWEEN_CHAPTERS_TYPES = [
  "COUNCIL_JOB",
  "COUNCIL_ANNOUNCEMENTS",
  "SHARED_DM",
  "SHARED_GROUP",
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

/** Whether it is a group's own conversation, in one chapter or between several. */
export function isGroupConversation(channel: {
  type?: string | null;
}): boolean {
  return channel.type === "GROUP_DM" || channel.type === "SHARED_GROUP";
}

/**
 * Whether a conversation takes message threads. A chapter's and a council's
 * channels and a chapter's groups do, read-only ones included. The audit log
 * doesn't, nor do people's own conversations with each other: two people's, or a
 * group between chapters.
 */
export function allowsThreads(channel: {
  type?: string | null;
  is_audit_log?: boolean | null;
}): boolean {
  return (
    !isOneToOne(channel) &&
    channel.type !== "SHARED_GROUP" &&
    channel.is_audit_log !== true
  );
}

/**
 * How many messages someone at another chapter can be sent before they first
 * write back. In a group it is how many each person can send before somebody of
 * a chapter other than theirs writes. `shared_first_texts()` in the database is
 * the same number.
 */
export const SHARED_FIRST_TEXTS = 3;

/** How many conversations one person can start in a day, from every chapter together. */
export const SHARED_STARTS_PER_DAY = 20;

/**
 * How many people a group between chapters holds, the one who starts it
 * included. More than a chapter's own, so a whole exec board fits.
 */
export const MAX_SHARED_GROUP_PEOPLE = 20;

/** How many of those one person can start in a day, from every chapter together. */
export const SHARED_GROUPS_PER_DAY = 5;

/** How long someone has to be in a chapter before they start or ask from it. */
export const SHARED_START_AFTER_HOURS = 24;

/**
 * How many characters the message in a request has at most. The words check on
 * `chat_message_requests` is the same number.
 */
export const SHARED_REQUEST_MAX_CHARS = 500;

/**
 * How many requests one person can send in a day and in a week, from every
 * chapter together, and in a week to one chapter.
 */
export const SHARED_REQUESTS_PER_DAY = 10;
export const SHARED_REQUESTS_PER_WEEK = 30;
export const SHARED_REQUESTS_TO_A_CHAPTER_PER_WEEK = 3;

/**
 * What this build of the phone app has a screen for, which it says when it
 * registers for pushes (`push_tokens.opens`). Someone whose phones all lack one
 * can't be sent it, and `chat_reach_people()` reads the same word.
 */
export const PHONE_OPENS = ["requests", "groups"] as const;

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
/** They started {@link SHARED_GROUPS_PER_DAY} groups today. */
export const SHARED_GROUP_DAILY_LIMIT_CODE = "chat.shared_group_daily_limit";
/** The person can only be asked, by a request. */
export const SHARED_ASK_FIRST_CODE = "chat.shared_ask_first";
/** They already sent this person a request, whatever became of it. */
export const SHARED_ALREADY_ASKED_CODE = "chat.shared_already_asked";
/** They sent {@link SHARED_REQUESTS_PER_DAY} requests today. */
export const SHARED_REQUEST_DAILY_LIMIT_CODE =
  "chat.shared_request_daily_limit";
/** They sent {@link SHARED_REQUESTS_PER_WEEK} this week. */
export const SHARED_REQUEST_WEEKLY_LIMIT_CODE =
  "chat.shared_request_weekly_limit";
/** They sent {@link SHARED_REQUESTS_TO_A_CHAPTER_PER_WEEK} to this chapter this week. */
export const SHARED_REQUEST_CHAPTER_LIMIT_CODE =
  "chat.shared_request_chapter_limit";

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
export const SHARED_GROUP_DAILY_LIMIT_REFUSAL = `You can start ${SHARED_GROUPS_PER_DAY} groups a day with other chapters.`;
/**
 * Only an app from before requests is told this: a current one sends the
 * request, and never says that someone else changed jobs.
 */
export const SHARED_ASK_FIRST_REFUSAL = "Update Frapp to write to them.";
export const SHARED_ALREADY_ASKED_REFUSAL = "You already sent them a request.";
export const SHARED_REQUEST_DAILY_LIMIT_REFUSAL = `You can send ${SHARED_REQUESTS_PER_DAY} requests a day.`;
export const SHARED_REQUEST_WEEKLY_LIMIT_REFUSAL = `You can send ${SHARED_REQUESTS_PER_WEEK} requests a week.`;
export const SHARED_REQUEST_CHAPTER_LIMIT_REFUSAL = `You can send ${SHARED_REQUESTS_TO_A_CHAPTER_PER_WEEK} requests a week to one chapter.`;

/** The one answer about anybody who can't be reached, whatever the reason. */
export const SHARED_NOT_FOUND_REFUSAL = "They can't be found.";
/** The same for a group, which never says who. */
export const NEW_SHARED_GROUP_REFUSED = "Someone you picked can't be added.";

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
  /** The same on a greyed button, which has room for the reason alone. */
  stoppedShort: "Stopped by Frapp",
  reportSent: "Frapp will look at it. They won't be told.",
  notHere: "They aren't in this conversation.",

  // Two people writing to each other.
  /** New message's row, the page behind it and the section people are found in. */
  otherChapters: "Other chapters",
  /** The same for a council, which has no chapter of its own beside them. */
  chapters: "Chapters",
  chapterCount: (n: number) => `${n} ${n === 1 ? "chapter" : "chapters"}`,
  /**
   * "4 people, 2 chapters", under a group's name, you included. The people
   * alone where one of them speaks for a council, which is no chapter, and
   * where they all speak for one.
   */
  groupLine: (people: number, chapters: readonly { kind: string }[]) =>
    [
      `${people} ${people === 1 ? "person" : "people"}`,
      chapters.length > 1 &&
        chapters.every(({ kind }) => kind === "chapter") &&
        `${chapters.length} chapters`,
    ]
      .filter(Boolean)
      .join(", "),
  /** Beside a chapter's exec board: a new message with all of them in To. */
  messageAll: "Message all",
  unchecked: SHARED_UNCHECKED_REFUSAL,
  search: "Search people and chapters",
  people: "People",
  noChapters: "No other chapters yet",
  noPeople: "Nobody to message here",
  /** Under a chapter's officers: whoever does no job there and can be found. */
  members: "Members",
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

  // The switch that lets people at other chapters find someone.
  /** Schools go by their short names. None is left while nobody can find them. */
  letFind: (schools: readonly string[]) =>
    `Let people at ${joinNames(schools) || "other chapters"} find me`,
  /** Only an officer is shown with their role. */
  theySee: (schools: readonly string[], officer: boolean) =>
    schools.length === 0
      ? "Nobody can find you right now."
      : officer
        ? "They see your name, photo, class, role and bio."
        : "They see your name, photo, class and bio.",
  alreadyFound: "Officers can already find you.",
  findableLoadFailed: "Couldn't load who can find you",
  findableFailed: "Couldn't change who can find you",
  findableRefused: "You can't be found right now.",

  // The first message to someone who can only be asked.
  /** The row over Messages, and the list behind it. */
  requests: "Requests",
  /** What a screen reader hears on that row: "Requests, 2". */
  requestsCounted: (count: string) => `Requests, ${count}`,
  /** What it hears on one that hasn't been looked at. */
  requestNew: "New",
  pickRequest: "Pick a request.",
  noRequests: "No requests",
  /** Over New message's box, before it is sent. */
  goesAsRequest: "Your first message goes as a request.",
  requestTooLong: `Up to ${SHARED_REQUEST_MAX_CHARS} characters`,
  /** In place of the box, until they accept. Never more: it reads the same whatever they did. */
  requestSent: (name: string) =>
    `Request sent. Write more once ${goesBy(name)} accepts.`,
  alreadyAsked: SHARED_ALREADY_ASKED_REFUSAL,
  accept: "Accept",
  decline: "Decline",
  /** What a screen reader hears on those two: "Accept, Colin's request". */
  aboutRequest: (act: string, name: string) =>
    `${act}, ${goesBy(name)}'s request`,
  declineRequest: (name: string) => `Decline ${goesBy(name)}'s request?`,
  declineLine: (name: string) => `${goesBy(name)} won't be told.`,
  blockSender: (name: string) => `Block ${goesBy(name)}`,
  reportRequest: "Report request",
  reportRequestLine: "Frapp gets this message.",
  requestGone: "This request isn't here anymore.",
  requestsLoading: "Loading requests",
  requestsFailed: "Couldn't load requests",
  requestLoading: "Loading request",
  requestFailed: "Couldn't load the request",
  acceptFailed: "Couldn't accept the request",
  declineFailed: "Couldn't decline the request",
  requestSendFailed: "Couldn't send the request",
} as const;

/** "Colin" from "Colin Reyes", or the whole name when it has no first. */
function goesBy(name: string): string {
  return firstNameOf(name) ?? name;
}
