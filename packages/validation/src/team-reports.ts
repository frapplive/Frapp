import { councilJobPlural } from "./between-chapters";
import type { CouncilJob } from "./council-officers";

/**
 * The page where Frapp's team handles what's reported between chapters
 * (`spec/behavior/chat/between-chapters.md` § Blocking and reporting): where it
 * is, and its words.
 */

/** Where the page opens. The team's email links to it. */
export const TEAM_REPORTS_PATH = "/team/reports";

export const TEAM_REPORT_VIEWS = ["open", "closed"] as const;
export type TeamReportViewName = (typeof TEAM_REPORT_VIEWS)[number];

/** Closed with its message left, or with its message removed. */
export const TEAM_REPORT_STATUSES = ["open", "reviewed", "actioned"] as const;
export type TeamReportStatus = (typeof TEAM_REPORT_STATUSES)[number];

/** What one is about. `declines` is the count, which nobody reported. */
export const TEAM_REPORT_KINDS = [
  "message",
  "conversation",
  "request",
  "declines",
] as const;
export type TeamReportKind = (typeof TEAM_REPORT_KINDS)[number];

const CANT_WRITE = "They can't write to other chapters.";

export const TEAM_REPORT_WORDS = {
  title: "Reports",
  views: { open: "Open", closed: "Closed" },
  empty: { open: "No open reports", closed: "No closed reports" },
  facts: {
    reason: "Reason",
    note: "Note",
    where: "Sent in",
    reportedBy: "Reported by",
    stopped: "Stopped",
  },
  showMore: "Show more",
  close: "Close report",
  removeMessage: "Remove message",
  stop: { week: "Stop for a week", until_lifted: "Stop until you undo it" },
  liftStop: "Let them write again",
  /** Under Stopped, for a stop with no end. One with an end counts down. */
  untilUndone: "Until you undo it",
  confirmRemove: {
    title: "Remove this message?",
    body: "Everyone will see it was deleted.",
    commit: "Remove",
  },
  stopCommit: "Stop",
  confirmStop: {
    week: (name: string) => ({
      title: `Stop ${name} for a week?`,
      body: CANT_WRITE,
    }),
    until_lifted: (name: string) => ({
      title: `Stop ${name} until you undo it?`,
      body: CANT_WRITE,
    }),
  },
  /**
   * "Presidents, State IFC". The council's name goes when it is deleted. A
   * request was sent in no conversation, and `declines` is about several.
   */
  where: (
    kind: TeamReportKind,
    {
      council_name,
      job,
      direct,
      group,
    }: {
      council_name: string | null;
      job: CouncilJob | null;
      /** Two people's own conversation, which no council has. */
      direct: boolean;
      /** A group between chapters, which no council has either. */
      group: boolean;
    },
  ) => {
    if (kind === "request") return "A request";
    if (direct) return "A direct conversation";
    if (group) return "A group conversation";
    return (
      council_name &&
      `${job ? councilJobPlural(job) : "Announcements"}, ${council_name}`
    );
  },
  /** In place of words, for someone nobody reported. */
  declines: "5 of their last 10 requests were declined or blocked",
  /** On a closed one. `day` is written out: "December 21". */
  closedOn: (status: TeamReportStatus, day: string) =>
    `${status === "actioned" ? "Message removed" : "Closed"} ${day}`,
  /** Beside the words of one whose message is gone while it is still open. */
  messageGone: "Message deleted",
  /** In place of the name of someone whose account is gone. */
  accountGone: "Deleted User",
  /** What the toast says once it is done, and when it isn't. */
  done: {
    close: "Report closed",
    remove: "Message removed",
    stop: (name: string) => `${name} is stopped`,
    liftStop: (name: string) => `${name} can write again`,
  },
  failed: {
    close: "Couldn't close the report",
    remove: "Couldn't remove the message",
    stop: (name: string) => `Couldn't stop ${name}`,
    liftStop: (name: string) => `Couldn't let ${name} write again`,
  },
} as const;
