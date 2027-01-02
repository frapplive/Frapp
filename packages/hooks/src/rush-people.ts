import type { TicketColour } from "@repo/theme/paper";
import {
  firstNameOf,
  isRushFollowUpDue,
  isRushWorkOpen,
  rushStaleOn,
  sortRushStages,
  type RushStageCategory,
} from "@repo/validation";
import { rushDayInSentence, rushPastDayInSentence } from "./rush-dates";
import {
  rushBoardColumns,
  rushCandidatesByColumn,
  rushOpenColumns,
  rushStanding,
  type RushBoardColumn,
} from "./rush-pipeline";
import {
  isRushQuiet,
  RUSH_FIELD_WORDS,
  RUSH_NO_CONTACT_YET,
  rushCardLine,
  rushVotedLine,
} from "./rush-work";
import type { RushPipelineCandidate, RushStage } from "./use-rush-pipeline";

/**
 * How the people a chapter is getting to know are drawn, on both apps: each in
 * their stage's color, who to reach out to on top, and everyone under the
 * stage they are in.
 */

/** A stage's color goes by its category, so a chapter's own names keep it. */
const STAGE_COLOURS: Record<RushStageCategory, TicketColour> = {
  new: "plain",
  contacted: "sky",
  met: "teal",
  engaged: "lime",
  bid_ready: "amber",
  closed: "plain",
};

/** Everybody the chapter votes on is ready for a bid. */
export const RUSH_BID_COLOUR = STAGE_COLOURS.bid_ready;

/** A stage's color, in the list an officer sets the stages in. */
export const rushStageColour = (category: RushStageCategory) =>
  STAGE_COLOURS[category];

/** A column's color, and the color of everyone in it. */
export function rushColumnColour(
  column: Pick<RushBoardColumn, "kind"> & {
    stages: readonly { category: RushStageCategory }[];
  },
): TicketColour {
  if (column.kind === "given") return RUSH_BID_COLOUR;
  if (column.kind === "joined") return "green";
  return STAGE_COLOURS[column.stages[0]?.category ?? "new"];
}

export function rushProspectColour(
  candidate: Pick<RushPipelineCandidate, "stage" | "bid_state">,
  stages: readonly RushStage[],
): TicketColour {
  const standing = rushStanding(candidate, stages);
  const stage = stages.find((each) => each.key === candidate.stage);
  return rushColumnColour({
    kind: standing === "open" ? "stage" : standing,
    stages: stage ? [stage] : [],
  });
}

/** What a card says under a name, and whether it has been left too long. */
export type RushPersonLine = { line: string; late: boolean };

export const RUSH_TO_DO_WORDS = {
  due: "Reach out today",
  quiet: "Going quiet",
} as const;

type RushToDo<C> = {
  key: keyof typeof RUSH_TO_DO_WORDS;
  title: string;
  people: { candidate: C; line: string; late: boolean }[];
};

/**
 * Who to reach out to, in the order to do it: a follow-up today or past,
 * oldest day first, saying what to do; then whoever has gone the chapter's
 * stale days without a contact or a day set for one, longest first, saying
 * when the last one was. Someone closed or joined is in neither, and a group
 * with nobody in it isn't there.
 */
export function rushToDo<C extends RushPipelineCandidate>(
  candidates: readonly C[],
  staleDays: number,
  today: string,
): RushToDo<C>[] {
  const due: C[] = [];
  const quiet: C[] = [];
  for (const each of candidates) {
    if (!isRushWorkOpen(each)) continue;
    if (isRushFollowUpDue(each, today)) due.push(each);
    else if (isRushQuiet(each, staleDays, today)) quiet.push(each);
  }
  const by = (dayOf: (each: C) => string | null) => (a: C, b: C) =>
    (dayOf(a) ?? "").localeCompare(dayOf(b) ?? "");
  due.sort(by((each) => each.follow_up_on));
  quiet.sort(by((each) => rushStaleOn(each, staleDays)));
  const groups: RushToDo<C>[] = [
    {
      key: "due",
      title: RUSH_TO_DO_WORDS.due,
      people: due.map((candidate) => ({
        candidate,
        line:
          candidate.follow_up_note ??
          followUpWords(candidate.follow_up_on!, today),
        late: candidate.follow_up_on! < today,
      })),
    },
    {
      key: "quiet",
      title: RUSH_TO_DO_WORDS.quiet,
      people: quiet.map((candidate) => ({
        candidate,
        line: rushLastContactSince(candidate, today),
        late: true,
      })),
    },
  ];
  return groups.filter((group) => group.people.length > 0);
}

/** "Follow up today", as a card with no words of its own says it. */
export function followUpWords(day: string, today: string): string {
  return `Follow up ${rushDayInSentence(day, today)}`;
}

/** "Last contact December 14", or that there has been none. */
export function rushLastContactSince(
  candidate: Pick<RushPipelineCandidate, "last_contact_on">,
  today: string,
): string {
  return candidate.last_contact_on
    ? `Last contact ${rushPastDayInSentence(candidate.last_contact_on, today)}`
    : RUSH_NO_CONTACT_YET;
}

/**
 * A board card's line, where its column already says the stage: the follow-up
 * that is due, how long it has been quiet, else how they stand
 * (`rushCardLine`).
 */
export function rushBoardLine(
  candidate: RushPipelineCandidate,
  staleDays: number,
  today: string,
): RushPersonLine {
  if (isRushWorkOpen(candidate)) {
    const on = candidate.follow_up_on;
    if (on && isRushFollowUpDue(candidate, today))
      return { line: followUpWords(on, today), late: on < today };
    // Nobody was in touch since a vote, and its result says what comes next.
    if (
      !rushVotedLine(candidate, today) &&
      isRushQuiet(candidate, staleDays, today)
    )
      return {
        line: candidate.last_contact_on
          ? `Quiet since ${rushPastDayInSentence(candidate.last_contact_on, today)}`
          : RUSH_NO_CONTACT_YET,
        late: true,
      };
  }
  return { line: rushCardLine(candidate, today), late: false };
}

/** Everyone in one stage, on the phone's list. */
export type RushPeople<C = RushPipelineCandidate> = {
  /** The board column's own id (`rushBoardColumns`). */
  id: string;
  title: string;
  color: TicketColour;
  /** The stage a vote on bids starts from. */
  bidReady: boolean;
  /** Joined or closed: done work, folded away until it is opened. */
  over: boolean;
  candidates: C[];
};

/**
 * Everyone by stage, the ones furthest along first, then who joined and who
 * was closed. The stages are drawn from everybody (`all`), so a filter
 * (`shown`) leaves a stage out only when it leaves nobody in it.
 */
export function rushPeopleByStage<C extends RushPipelineCandidate>(
  stages: readonly RushStage[],
  all: readonly C[],
  shown: readonly C[],
): RushPeople<C>[] {
  const columns = rushBoardColumns(sortRushStages(stages), all);
  const held = rushCandidatesByColumn(columns, shown);
  const open = rushOpenColumns(columns);
  const over = columns.filter((column) => !open.includes(column));
  return [...open.reverse(), ...over]
    .map((column) => ({
      id: column.id,
      title: column.label,
      color: rushColumnColour(column),
      bidReady: column.stages.some((stage) => stage.category === "bid_ready"),
      over: over.includes(column),
      candidates: held.get(column.id) ?? [],
    }))
    .filter((people) => people.candidates.length > 0);
}

/** "Your prospect", "Devin's prospect", or `null` while nobody has them. */
export function rushWhose(
  {
    owner_id,
    owner_name,
  }: Pick<RushPipelineCandidate, "owner_id" | "owner_name">,
  viewerId: string | null,
): string | null {
  if (owner_id === null) return null;
  if (owner_id === viewerId) return "Your prospect";
  const owner = owner_name
    ? (firstNameOf(owner_name) ?? owner_name)
    : RUSH_FIELD_WORDS.formerMember;
  return `${owner}'s prospect`;
}

/** Under their name on a card: "Devin's prospect · Class of 2029". */
export const rushCardBy = (
  whose: string | null,
  classYear: number | null,
): string | null =>
  [whose, classYear && `Class of ${classYear}`].filter(Boolean).join(" · ") ||
  null;
