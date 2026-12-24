import type { components } from "@repo/api-sdk";
import {
  COUNCIL_OFFICERS_WORDS as WORDS,
  HIDDEN_BY_APPLE,
  joinNames,
  type CouncilJob,
  type OfficerEmailState,
} from "@repo/validation";
import { emailsToCopy, type EmailsToCopy } from "./copy-emails";

/**
 * A council's Officers list and a chapter's answers to it (#8921,
 * `spec/behavior/council-officers.md`), as both apps draw them.
 */

export type CouncilChapterOfficers =
  components["schemas"]["CouncilChapterOfficersDto"];
export type ChapterCouncilMatches =
  components["schemas"]["ChapterCouncilMatchesDto"];
export type MatchCouncilJobInput = components["schemas"]["MatchCouncilJobDto"];
export type MyCouncilEmail = components["schemas"]["MyCouncilEmailDto"];

type Chapter = CouncilChapterOfficers["chapter"];

/** The two lists on a council's Chapters page. */
export type CouncilChaptersList = "chapters" | "officers";
export const COUNCIL_CHAPTERS_LISTS: readonly {
  value: CouncilChaptersList;
  label: string;
}[] = [
  { value: "chapters", label: WORDS.chapters },
  { value: "officers", label: WORDS.officers },
];

/** One officer, as their row shows them. */
export interface CouncilOfficerRow {
  key: string;
  chapter: Chapter;
  name: string;
  /** "Alpha Beta · Recruitment Chair", the role in the chapter's own words. */
  meta: string;
  /** The address, or why there is none. */
  email: string;
  /** Whether `email` is an address. */
  shared: boolean;
}

/** A chapter with nobody to write to for a job, and why. */
export interface CouncilGapRow {
  key: string;
  chapter: Chapter;
  line: string;
}

const NO_ADDRESS: Record<Exclude<OfficerEmailState, "shared">, string> = {
  hidden: HIDDEN_BY_APPLE,
  missing: WORDS.noEmail,
  off: WORDS.emailOff,
};

/** One job across the council's chapters: who does it, and who has nobody. */
export function officersOfJob(
  chapters: readonly CouncilChapterOfficers[],
  job: CouncilJob,
): {
  people: CouncilOfficerRow[];
  gaps: CouncilGapRow[];
  emails: EmailsToCopy;
} {
  const people: CouncilOfficerRow[] = [];
  const gaps: CouncilGapRow[] = [];
  const found: { email: string | null; state: OfficerEmailState }[] = [];
  for (const { chapter, jobs } of chapters) {
    const row = jobs.find((entry) => entry.job === job);
    if (!row) continue;
    if (row.people.length === 0) {
      const { states } = WORDS;
      gaps.push({
        key: chapter.id,
        chapter,
        line:
          row.state === "none" || row.state === "open"
            ? states[row.state]
            : states.empty,
      });
    }
    for (const person of row.people) {
      found.push({ email: person.email, state: person.email_state });
      people.push({
        key: `${chapter.id}:${person.user_id}`,
        chapter,
        name: person.name,
        meta: `${chapter.name} · ${person.title}`,
        email:
          person.email_state === "shared"
            ? (person.email ?? WORDS.noEmail)
            : NO_ADDRESS[person.email_state],
        shared: person.email_state === "shared",
      });
    }
  }
  return { people, gaps, emails: emailsToCopy(found) };
}

/** What "We don't have this" is called among a job's roles. */
export const NOBODY = "none";

/** One option of a job's picker. */
export interface CouncilJobOption {
  value: string;
  label: string;
  /** Who holds it. */
  detail?: string;
  picked: boolean;
  /** Why it can't be unticked. */
  held?: string;
  /** Stays whatever is searched for: finding no role is when it is needed. */
  always?: boolean;
}

/** A job on the chapter's School and council page. */
export interface CouncilJobMatch {
  job: CouncilJob;
  /** What the pill says; null while nothing answers it. */
  shown: string | null;
  /** Who the council sees there. */
  people: string | undefined;
  options: CouncilJobOption[];
}

export function councilJobMatches({
  jobs,
  roles,
}: Pick<ChapterCouncilMatches, "jobs" | "roles">): CouncilJobMatch[] {
  return jobs.map(({ job, state, role_ids }) => {
    const none = state === "none";
    const picked = roles.filter((role) => role_ids.includes(role.id));
    const [first] = picked;
    const names = [...new Set(picked.flatMap((role) => role.people))];
    return {
      job: job as CouncilJob,
      shown: none
        ? WORDS.dontHave
        : !first
          ? null
          : picked.length === 1
            ? first.name
            : WORDS.roles(picked.length),
      people: !first
        ? undefined
        : names.length > 0
          ? joinNames(names)
          : WORDS.states.empty,
      options: [
        { value: NOBODY, label: WORDS.dontHave, picked: none, always: true },
        ...roles.map((role) => {
          const on = role_ids.includes(role.id);
          return {
            value: role.id,
            label: role.name,
            detail: role.people.length > 0 ? joinNames(role.people) : undefined,
            picked: on,
            held: on && picked.length === 1 ? WORDS.lastRole : undefined,
          };
        }),
      ],
    };
  });
}

/**
 * What pressing an option answers. "We don't have this" and a role are two
 * answers, so either takes the other's place; pressing "We don't have this"
 * again takes it back.
 */
export function councilJobAnswer(
  { job, state, role_ids }: ChapterCouncilMatches["jobs"][number],
  value: string,
): MatchCouncilJobInput {
  const answer = { job: job as CouncilJob };
  if (value === NOBODY) {
    return { ...answer, role_ids: [], none: state !== "none" };
  }
  return {
    ...answer,
    none: false,
    role_ids: role_ids.includes(value)
      ? role_ids.filter((id) => id !== value)
      : [...role_ids, value],
  };
}

/** The list as it reads once an answer is saved. */
export function withCouncilJobAnswer(
  matches: ChapterCouncilMatches,
  { job, role_ids, none }: MatchCouncilJobInput,
): ChapterCouncilMatches {
  return {
    ...matches,
    jobs: matches.jobs.map((entry) =>
      entry.job === job
        ? {
            ...entry,
            role_ids,
            state: none ? "none" : role_ids.length > 0 ? "matched" : "open",
          }
        : entry,
    ),
  };
}
