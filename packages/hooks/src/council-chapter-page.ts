"use client";

import { useMemo, useState } from "react";
import { formatDay } from "@repo/formatting";
import {
  can,
  canManageCouncilCalendar,
  COUNCIL_CHAPTERS_COPY,
  COUNCIL_OFFICERS_WORDS,
  councilAskerLine,
  councilLinkLabel,
  councilPending,
  hasCouncilChapters,
  hasCouncilRecruitment,
  type ShellAccess,
} from "@repo/validation";
import { councilSemester } from "./council-events";
import {
  COUNCIL_RECRUITMENT_WORDS,
  councilChapterFacts,
  councilSeasonEnded,
  type CouncilRecruitmentCounts,
} from "./council-recruitment";
import {
  councilPresidents,
  emailHref,
  officersOfChapter,
  type CouncilChapterOfficers,
} from "./council-officers";
import { onFirstTry, useFirstHold } from "./first-try";
import { useGoneAfterRecheck } from "./gone-after-recheck";
import {
  councilChaptersView,
  useCouncilChapters,
  useCouncilChapterSemester,
  type CouncilChapterRow,
  type CouncilChapterSemester,
} from "./use-council-chapters";
import {
  useCouncilOfficerList,
  useCouncilOfficers,
} from "./use-council-officers";
import {
  isCouncilRecruitmentOff,
  useCouncilRecruitmentCounts,
} from "./use-council-recruitment";
import { useCouncil } from "./use-councils";

/**
 * A page for each of a council's chapters (#9148), beside the list on web and
 * pushed over it on the phone: what they share, and what may be read of one.
 */

export const COUNCIL_CHAPTER_WORDS = {
  title: "Chapter",
  loading: "Loading the chapter",
  gone: "This chapter isn't in your council.",
  askedToJoin: (name: string | null) =>
    name ? `${name} asked to join` : "Asked to join",
  // On its card
  events: "Council events",
  eventsFull: (full: number, of: number) =>
    `${full.toLocaleString()} of ${of.toLocaleString()} full`,
  pickedBy: "Picked by",
  candidates: (count: number) =>
    count === 1 ? "1 candidate" : `${count.toLocaleString()} candidates`,
  askedBy: "Asked by",
  schoolEmail: "School email",
  asked: "Asked",
  // Its officers
  email: "Email officers",
  emailOne: (name: string) => `Email ${name}`,
  semesterFailed: "Couldn't load this semester",
} as const;

const WORDS = COUNCIL_CHAPTER_WORDS;

/** What a council's Chapters, and one chapter's page, are for this viewer. */
export function useCouncilChaptersAccess(
  access: ShellAccess,
  spaceId: string | undefined,
) {
  const isCouncil = access.kind === "council";
  const read = useCouncil(spaceId, { enabled: isCouncil });
  const held = councilPending(read.data?.review);
  const canManage = can("council:chapters_manage", access.permissions ?? []);
  // Held until the space is known to be a council, so a chapter's typed
  // visit never sends a read the API refuses before the gate moves it on.
  const view = councilChaptersView({
    council: isCouncil,
    read: hasCouncilChapters(access),
    canManage,
    approved: read.data !== undefined && !held,
  });
  const semester = canManageCouncilCalendar(access);
  const recruitment = hasCouncilRecruitment(access);
  return {
    isCouncil,
    council: read.data,
    /** Pending approval: its invites wait to go out. */
    held,
    canManage,
    view,
    /** What else they may read of a chapter in the council. */
    reads: { semester, recruitment },
    /**
     * Whether a chapter's row opens its page: a delegate who may read only its
     * name has nothing to open.
     */
    opens: view.requests || semester || recruitment,
    /** Whether the council itself is still being read. */
    coming: isCouncil && onFirstTry(read),
  };
}
export type CouncilChaptersAccess = ReturnType<typeof useCouncilChaptersAccess>;

/** The chapters, and what the list says under each. */
export function useCouncilChapterList(who: CouncilChaptersAccess) {
  const { view } = who;
  const query = useCouncilChapters({ enabled: view.read });
  const officers = useCouncilOfficerList({ enabled: view.officers });
  const { data } = officers.query;
  const [read, setRead] = useState<readonly CouncilChapterOfficers[]>([]);
  // Kept while they are read again, so no row loses its line in between.
  if (data && data !== read) setRead(data);
  const presidents = useMemo(() => councilPresidents(read), [read]);
  const holding = useFirstHold(
    query.isPending || who.coming || onFirstTry(officers.query),
  );
  return {
    query,
    officers,
    coming: query.isPending || holding,
    /** Under a member's name: its president, once known. */
    president: ({ link, chapter }: CouncilChapterRow) =>
      view.officers && link.status === "accepted"
        ? presidents.get(chapter.id)
        : undefined,
  };
}

const isMember = ({ link }: CouncilChapterRow) =>
  link.status === "accepted" || link.status === "suspended";

/** Over its name, where it isn't simply a member. */
function chapterStanding(row: CouncilChapterRow, held: boolean) {
  const { status, proposed_by_side: side } = row.link;
  if (status === "accepted") return undefined;
  return held && status === "proposed" && side === "council"
    ? COUNCIL_CHAPTERS_COPY.invitedHeld
    : councilLinkLabel(status, side);
}

type Fact = { label: string; value: string };

/** What its card says of it, a line each: only what is true of it now. */
export function councilChapterPageFacts(
  row: CouncilChapterRow,
  {
    held = false,
    semester,
    recruitment,
    now = new Date(),
  }: {
    held?: boolean;
    semester?: CouncilChapterSemester;
    recruitment?: Pick<CouncilRecruitmentCounts, "season" | "chapters">;
    now?: Date;
  } = {},
): Fact[] {
  const { link, chapter } = row;
  if (!isMember(row)) {
    const day = formatDay(link.created_at, now);
    if (link.proposed_by_side === "council") {
      // A held invite hasn't been sent, so it has no day.
      return day && !held
        ? [{ label: COUNCIL_CHAPTERS_COPY.inviteSent, value: day }]
        : [];
    }
    const by = link.asked_by;
    return [
      ...(by ? [{ label: WORDS.askedBy, value: councilAskerLine(by) }] : []),
      ...(by?.school_email
        ? [{ label: WORDS.schoolEmail, value: by.school_email }]
        : []),
      ...(day ? [{ label: WORDS.asked, value: day }] : []),
    ];
  }
  const asked = semester ? councilSemester({ semester }) : null;
  const season = recruitment?.season;
  const counts = recruitment?.chapters.find(
    ({ chapter_id }) => chapter_id === chapter.id,
  );
  return [
    ...(asked
      ? [
          {
            label: WORDS.events,
            value: WORDS.eventsFull(asked.full, asked.events.length),
          },
        ]
      : []),
    ...(season && counts
      ? [
          { label: WORDS.pickedBy, value: WORDS.candidates(counts.interested) },
          ...councilChapterFacts(
            counts,
            councilSeasonEnded(season, now),
          ).filter(
            ({ label }) => label !== COUNCIL_RECRUITMENT_WORDS.interested,
          ),
        ]
      : []),
  ];
}

type Read = Parameters<typeof onFirstTry>[0] & {
  isError: boolean;
  isFetching: boolean;
  error: unknown;
  refetch: () => Promise<unknown>;
};

/** A read that failed with nothing to show, as an `ErrorCard` says it. */
const failedRead = (title: string, read: Read) =>
  read.isError && read.data === undefined
    ? {
        title,
        error: read.error,
        retrying: read.isFetching,
        onRetry: () => void read.refetch(),
      }
    : null;

/** One chapter's page, by its id: everything this viewer may read of it. */
export function useCouncilChapterPage(
  chapterId: string,
  who: CouncilChaptersAccess,
) {
  const { view, held, reads } = who;
  const chapters = useCouncilChapters({ enabled: view.read });
  // Who is waiting or invited is the officers' to see.
  const holds = (rows: readonly CouncilChapterRow[], id: string) =>
    rows.find(
      (each) => each.chapter.id === id && (isMember(each) || view.requests),
    );
  const row = holds(chapters.data ?? [], chapterId) ?? null;
  const gone = useGoneAfterRecheck(
    chapterId,
    chapters,
    (rows, id) => holds(rows, id) !== undefined,
  );

  const member = row !== null && isMember(row);
  // A suspended chapter's officers aren't the council's to write to.
  const officersRead = useCouncilOfficers({
    enabled: view.officers && row?.link.status === "accepted",
  });
  const semesterRead = useCouncilChapterSemester(chapterId, {
    enabled: reads.semester && member,
  });
  const recruitmentRead = useCouncilRecruitmentCounts({
    enabled: reads.recruitment && member,
  });

  const entry = officersRead.data?.find(
    ({ chapter }) => chapter.id === row?.chapter.id,
  );
  const officers =
    row?.link.status === "accepted" && entry ? officersOfChapter(entry) : null;
  const addresses = [
    ...new Set(
      officers?.people.flatMap(({ shared, email }) => (shared ? [email] : [])),
    ),
  ];

  return {
    row,
    /** The list was read again and still doesn't hold it. */
    gone,
    /** The list itself didn't load. */
    failed: failedRead(COUNCIL_CHAPTERS_COPY.loadFailedTitle, chapters),
    /** What it shows may still be on its way, so nothing lands twice. */
    coming: useFirstHold(
      (row === null && !gone) ||
        who.coming ||
        [officersRead, semesterRead, recruitmentRead].some(onFirstTry),
    ),
    standing: row ? chapterStanding(row, held) : undefined,
    facts: row
      ? councilChapterPageFacts(row, {
          held,
          semester: semesterRead.data,
          recruitment: recruitmentRead.data,
        })
      : [],
    officers,
    /** Writes to everyone who shares their email; null for no one. */
    emailAll: addresses.length > 0 ? emailHref(addresses) : null,
    semester:
      member && semesterRead.data ? { semester: semesterRead.data } : null,
    failures: {
      officers: failedRead(COUNCIL_OFFICERS_WORDS.loadFailed, officersRead),
      semester: failedRead(WORDS.semesterFailed, semesterRead),
      recruitment: isCouncilRecruitmentOff(recruitmentRead.error)
        ? null
        : failedRead(COUNCIL_RECRUITMENT_WORDS.cantLoad, recruitmentRead),
    },
  };
}
export type CouncilChapterPage = ReturnType<typeof useCouncilChapterPage>;
