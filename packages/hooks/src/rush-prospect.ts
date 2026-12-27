import { localIsoDate, parseBareDateLocalMidnight } from "@repo/formatting";
import type { TicketColour } from "@repo/theme/paper";
import {
  RUSH_CONTACT_KINDS,
  STATUS_WORDS,
  faceInitials,
  firstNameOf,
  formatRushDay,
  formatRushPastDay,
  interestFormLabelName,
  isRushWorkOpen,
  sortRushStages,
  type RushContactKind,
} from "@repo/validation";
import { bidVoteCounts } from "./rush-bid-vote";
import { RUSH_BID_VOTE_WORDS } from "./rush-bid-vote-words";
import { followUpWords, rushProspectColour } from "./rush-people";
import {
  RUSH_CLOSED_LABEL,
  rushClosedReasonLabel,
  rushJoinedByInvite,
  rushMovableStages,
  rushPlacedByBid,
  rushRatingSummary,
  rushStageLabel,
  rushStanding,
  type RushStageView,
} from "./rush-pipeline";
import {
  rushBidGivenLine,
  rushFollowUpFor,
  rushJoinedLine,
  RUSH_FIELD_WORDS,
} from "./rush-work";
import type {
  RushContact,
  RushPipelineCandidate,
  RushStage,
} from "./use-rush-pipeline";

/**
 * A prospect's page in the new look (R14Prospect, #6457 steps 3G3 and
 * 3G4): its words, who they are at the top of it, and what has happened in
 * order. Web's prospect pane and the phone's prospect screen both read it, so
 * both say the same thing.
 */

/** The page's words. */
export const RUSH_PROSPECT_WORDS = {
  stage: RUSH_FIELD_WORDS.stage,
  owner: RUSH_FIELD_WORDS.owner,
  followUp: RUSH_FIELD_WORDS.followUp,
  /** A follow-up with no words of its own. */
  followUpNoun: "Follow up",
  /** What adds one, after a plus. */
  addFollowUp: "Follow-up",
  details: "Details",
  none: "None",
  bid: "Bid",
  yourRating: "Your rating",
  tags: "Tags",
  addTag: "Add",
  findTag: "Find or create a tag",
  createTag: (label: string) => `Create “${label}”`,
  noTags: "The chapter has no tags yet.",
  fromForm: "From the sign-up form",
  classYear: "Class",
  referredBy: "Referred by",
  typedReferrer: (typed: string) => `“${typed}”`,
  referrerConfirmed: "Confirmed",
  confirm: "Confirm",
  notThem: "Not them",
  confirmReferrer: (name: string) => `Confirm ${name} referred them`,
  notReferrer: (name: string) => `Not them: ${name} didn't refer them`,
  phone: "Phone",
  email: "Email",
  duplicate: STATUS_WORDS.duplicate,
  compare: "Compare",
  samePerson: "Same person?",
  signedUp: (when: string) => `Signed up ${when}`,
  added: (when: string) => `Added ${when}`,
  contacted: "Contacted",
  notes: "Notes",
  moreNotes: (more: number) => `+${more} more`,
  /** Read after a crossed-out value, for a screen reader. */
  notKept: "not kept",
  differentPeople: "Different people",
  merge: "Merge",
  mergeLine: "Merging can't be undone",
  /** Merge's hover word while the sign-up was given a bid, or joined. */
  undoBidFirst: "Undo the bid first",
  undoJoinedFirst: "Undo that they joined first",
  loadingCompare: "Loading both prospects",
  cantLoadCompare: "Couldn't load both prospects",
  members: "What members say",
  contact: "Contact",
  history: (name: string) => `What has happened with ${name}`,
  logContact: "Log a contact",
  moreKinds: "More",
  anotherDay: "Another day or a note",
  logTitle: (name: string) => `Log contact with ${name}`,
  how: "How",
  when: "When",
  note: "Note",
  logCommit: "Log contact",
  noteLabel: (name: string) => `Note on ${name}`,
  notePlaceholder: (name: string) => `Write a note about ${firstName(name)}`,
  addNote: "Add note",
  writeFirst: "Write a note first",
  notesHidden:
    "Your role can't read notes. The roles your chapter lets read them can.",
  editNote: "Edit note",
  deleteNote: "Delete note",
  deleteQuestion: "Delete this note?",
  deleteLine: (mine: boolean, author: string) =>
    mine
      ? "It's gone for everyone who reads notes."
      : `${author}'s note is gone for everyone who reads notes.`,
  noteMenu: (author: string) => `More for ${author}'s note`,
  save: "Save",
  cancel: "Cancel",
  done: "Done",
  pickDay: "Pick a day",
  whatToDo: "What to do",
  followUpDone: "Follow-up done",
  noOwner: RUSH_FIELD_WORDS.noOwner,
  claim: RUSH_FIELD_WORDS.claim,
  letGo: "Let go",
  you: RUSH_FIELD_WORDS.you,
  ownerOf: (name: string) => `Owner of ${name}`,
  stageOf: (name: string) => `Stage of ${name}`,
  rateStep: (step: number, max: number) => `${step} of ${max}`,
  ratingOf: (name: string) => `Your rating of ${name}`,
  yourRatingIs: (rating: number | null, max: number) =>
    rating === null ? "You haven't rated yet" : `You rated ${rating} of ${max}`,
  moveTo: (stage: string) => `Move to ${stage}`,
  moreFor: (name: string) => `More for ${name}`,
  loadingNotes: "Loading what members say",
  loading: "Loading what has happened",
  cantLoadNotes: "Couldn't load what members say",
  cantLoadHistory: "Couldn't load what has happened",
  cantLoadForm: "Couldn't load the sign-up form",
  failed: {
    contact: "Couldn't log that contact",
    note: "Couldn't add the note",
    edit: "Couldn't save the note",
    delete: "Couldn't delete the note",
    rating: "Couldn't save your rating",
    tags: "Couldn't change the tags",
    createTag: "Couldn't create the tag",
    followUp: "Couldn't save the follow-up",
    clearFollowUp: "Couldn't clear the follow-up",
    putBackFollowUp: "Couldn't put their follow-up back",
    merge: "Couldn't merge them",
    differentPeople: "Couldn't save that they're different people",
    confirmReferrer: "Couldn't confirm the referrer",
    notReferrer: "Couldn't drop the referrer",
  },
} as const;

function firstName(name: string): string {
  return firstNameOf(name) ?? name;
}

/** The kinds one press logs, as their buttons say them. More holds the rest. */
export const RUSH_QUICK_CONTACTS: readonly {
  kind: RushContactKind;
  label: string;
}[] = [
  { kind: "text", label: "Texted" },
  { kind: "call", label: "Called" },
  { kind: "in_person", label: "Met" },
];

export const RUSH_MORE_CONTACT_KINDS: readonly RushContactKind[] =
  RUSH_CONTACT_KINDS.filter(
    (kind) => !RUSH_QUICK_CONTACTS.some((quick) => quick.kind === kind),
  );

/** What a logged contact says, after whose it was: "Cole met them in person". */
const CONTACT_VERBS: Record<RushContactKind, string> = {
  text: "texted",
  call: "called",
  in_person: "met them in person",
  social_dm: "messaged them",
  email: "emailed",
  event: "saw them at an event",
};

/** What somebody is called in a sentence: "You", or their first name. */
const whoOf = (id: string | null, name: string, viewerId: string | null) =>
  viewerId !== null && id === viewerId
    ? RUSH_PROSPECT_WORDS.you
    : firstName(name);

/**
 * How they got here: "Signed up", "Signed up at Quad table" (the sign-up
 * code's name), "You added them".
 */
function originWords(
  candidate: Pick<
    RushPipelineCandidate,
    "origin" | "created_by" | "created_by_name"
  >,
  viewerId: string | null,
  sourceLabel: string | null,
): string {
  if (candidate.origin === "pnm" || candidate.created_by_name === null)
    return sourceLabel
      ? `Signed up at ${interestFormLabelName(sourceLabel)}`
      : "Signed up";
  return `${whoOf(candidate.created_by, candidate.created_by_name, viewerId)} added them`;
}

/** What a line says a mark, an invite or a vote recorded. */
export type RushBidEvent =
  | "given"
  | "joined"
  | "saidNo"
  | "invited"
  /** The chapter voted, and it passed or didn't (#7674). */
  | "voted"
  | "votedAgainst";

/** What of a vote's count its line shows this viewer. */
type RushHistoryVote = {
  nameId: string;
  /** Not every member may read the count, so it is drawn with a lock. */
  locked: boolean;
  /** The line opens who gave each answer (`useRushBidVoteNames`). */
  opensNames: boolean;
};

/** What kind of thing a line is, which each app draws a symbol for. */
export type RushHistoryMark =
  | { kind: "signedUp" | "added" }
  | { kind: "contact"; contact: RushContactKind }
  | { kind: "bid"; event: RushBidEvent };

/** One thing that has happened with them. */
export type RushHistoryItem = {
  id: string;
  mark: RushHistoryMark;
  /** "Devin met them in person". */
  title: string;
  /** "Tuesday · Free most evenings". */
  line: string;
  /** On a vote's line alone. */
  vote?: RushHistoryVote;
};

/** One with the moment it is put in order by. */
type Dated = Omit<RushHistoryItem, "line"> & {
  at: number;
  /** `YYYY-MM-DD` on this device. */
  day: string;
  /** What was said of it: a contact's note, a vote's count. */
  said?: string | null;
};

const dayOf = (at: number) => localIsoDate(new Date(at));

/** The fields a prospect's marks are drawn from. */
type MarkedCandidate = Pick<
  RushPipelineCandidate,
  | "id"
  | "display_name"
  | "user_id"
  | "bid_state"
  | "bid_extended_at"
  | "bid_extended_by_name"
  | "bid_answered_at"
  | "bid_answered_by_name"
  | "bid_answered_via"
  | "bid_votes"
  | "invite"
>;

/**
 * A prospect's marks: how the chapter voted, who gave them a bid, who marked
 * them joined or that they said no, and who last invited them to Frapp.
 * Someone who joined from their invite is the line's own subject: "Oscar
 * joined Frapp". The read keeps the marks that stand, so one undone since
 * isn't drawn. Names come as the read gives them; it carries no ids, so the
 * viewer isn't called You here.
 */
function marksOf(candidate: MarkedCandidate): Dated[] {
  const name = firstName(candidate.display_name);
  const items: Dated[] = [];
  const add = (event: RushBidEvent, on: string | null, title: string) => {
    if (!on) return;
    const at = new Date(on).getTime();
    items.push({
      id: `bid-${event}-${candidate.id}`,
      at,
      day: dayOf(at),
      mark: { kind: "bid", event },
      title,
    });
  };
  /** Who did it and what, or what alone when the read has no name. */
  const by = (who: string | null, did: string, else_: string) =>
    who ? `${firstName(who)} ${did}` : else_;
  const { invite } = candidate;
  if (invite)
    add(
      "invited",
      invite.sent_at,
      by(
        invite.sent_by_name,
        `invited ${name} to Frapp`,
        `${name} was invited to Frapp`,
      ),
    );
  for (const vote of candidate.bid_votes) {
    if (!vote.closed_at) continue;
    const passed = vote.result === "passed";
    const counts = bidVoteCounts(vote);
    const at = new Date(vote.closed_at).getTime();
    items.push({
      id: `bid-vote-${vote.name_id}`,
      at,
      day: dayOf(at),
      mark: { kind: "bid", event: passed ? "voted" : "votedAgainst" },
      title: `The chapter voted ${passed ? "to" : "not to"} give ${name} a bid`,
      said:
        counts &&
        RUSH_BID_VOTE_WORDS.count(counts.yes, counts.no, counts.abstain),
      vote: {
        nameId: vote.name_id,
        locked: counts !== null && vote.names_seen_by !== "everyone",
        opensNames: vote.viewer_sees_names,
      },
    });
  }
  if (candidate.bid_state === "none") return items;
  add(
    "given",
    candidate.bid_extended_at,
    by(
      candidate.bid_extended_by_name,
      `gave ${name} a bid`,
      `${name} was given a bid`,
    ),
  );
  const answered = candidate.bid_answered_at;
  const marker = candidate.bid_answered_by_name;
  if (candidate.bid_state === "accepted")
    add(
      "joined",
      answered,
      rushJoinedByInvite(candidate)
        ? `${name} joined Frapp`
        : by(marker, `marked ${name} joined`, `${name} was marked joined`),
    );
  if (candidate.bid_state === "declined")
    add(
      "saidNo",
      answered,
      by(marker, `marked that ${name} said no`, `${name} said no`),
    );
  return items;
}

/**
 * What has happened with a prospect, newest first: how they got here, each
 * logged contact on the day it happened, and the marks. A contact dated to an
 * earlier day than it was logged has no real time, so it is the first thing
 * that day.
 *
 * Moves between stages and owner changes aren't drawn: no read returns them.
 */
export function rushProspectHistory({
  candidate,
  contacts,
  sourceLabel,
  viewerId,
  today,
}: {
  candidate: Pick<
    RushPipelineCandidate,
    "created_at" | "created_by" | "created_by_name" | "origin"
  > &
    MarkedCandidate;
  contacts: readonly RushContact[];
  /** The sign-up code they came by, when they came by one. */
  sourceLabel: string | null;
  viewerId: string | null;
  today: string;
}): RushHistoryItem[] {
  const came = new Date(candidate.created_at).getTime();
  const items: Dated[] = [
    {
      id: `origin-${candidate.id}`,
      at: came,
      day: dayOf(came),
      mark: { kind: candidate.origin === "pnm" ? "signedUp" : "added" },
      title: originWords(candidate, viewerId, sourceLabel),
    },
    ...contacts.map((contact): Dated => {
      const logged = new Date(contact.created_at).getTime();
      const day = contact.contacted_on;
      return {
        id: contact.id,
        at:
          dayOf(logged) === day
            ? logged
            : (parseBareDateLocalMidnight(day)?.getTime() ?? logged),
        day,
        mark: { kind: "contact", contact: contact.kind },
        title: `${whoOf(contact.logged_by, contact.logged_by_name, viewerId)} ${CONTACT_VERBS[contact.kind]}`,
        said: contact.note,
      };
    }),
    ...marksOf(candidate),
  ];
  // Things of one moment keep the order they are listed in, oldest first.
  return items
    .sort((a, b) => a.at - b.at)
    .reverse()
    .map(({ id, mark, title, day, said, vote }) => ({
      id,
      mark,
      title,
      line: [formatRushPastDay(day, today), said].filter(Boolean).join(" · "),
      ...(vote ? { vote } : {}),
    }));
}

/** Who a prospect is and how far they have come, on their card. */
export type RushProspectHead = {
  initials: string;
  color: TicketColour;
  /** "Your prospect · Class of 2029". */
  by: string;
  /** For a role that sees results. */
  rating: { average: string | null; from: string } | null;
  /** The stages they have come through; `null` once they are closed. */
  track: {
    at: number;
    of: number;
    stage: string;
    next: string | null;
  } | null;
  /** In the track's place: "Closed, not interested". */
  stands: string | null;
};

/**
 * Whose they are ("Your prospect", "Devin's prospect"), or how they got here
 * while they are nobody's; what the chapter rates them; and the stages up to
 * their own, by the name a mark gave them where one placed them past it.
 */
export function rushProspectHead({
  candidate,
  stages,
  viewResults,
  classYear,
  viewerId,
  today,
}: {
  candidate: RushPipelineCandidate;
  stages: readonly RushStage[];
  /** `rush:view_results`. */
  viewResults: boolean;
  /** From their sign-up form. */
  classYear: number | null;
  viewerId: string | null;
  today: string;
}): RushProspectHead {
  const standing = rushStanding(candidate, stages);
  const whose =
    candidate.owner_id === null
      ? candidate.origin === "pnm" || candidate.created_by_name === null
        ? "Signed up"
        : `Added by ${candidate.created_by === viewerId ? "you" : firstName(candidate.created_by_name)}`
      : candidate.owner_id === viewerId
        ? "Your prospect"
        : `${candidate.owner_name ? firstName(candidate.owner_name) : RUSH_FIELD_WORDS.formerMember}'s prospect`;
  const working = rushStageChoices(candidate, stages).filter(
    (stage) => stage.category !== "closed",
  );
  const own = working.findIndex((stage) => stage.key === candidate.stage);
  const placed = standing === "given" || standing === "joined";
  const next = placed ? null : rushNextStage(candidate, stages);
  return {
    initials: faceInitials(candidate.display_name),
    color: rushProspectColour(candidate, stages),
    by: [whose, classYear ? `Class of ${classYear}` : null]
      .filter(Boolean)
      .join(" · "),
    rating: viewResults ? rushRatingSummary(candidate) : null,
    track:
      standing === "closed"
        ? null
        : {
            at: placed ? working.length : own + 1,
            of: working.length,
            stage:
              standing === "given"
                ? rushBidGivenLine(candidate, today)
                : standing === "joined"
                  ? rushJoinedLine(candidate, today)
                  : rushStageLabel(stages, candidate),
            next: next && `Next: ${next.label}`,
          },
    stands: standing === "closed" ? closedWords(candidate, stages) : null,
  };
}

/** "Closed, not interested". */
function closedWords(
  candidate: RushPipelineCandidate,
  stages: readonly RushStage[],
): string {
  const reason = rushClosedReasonLabel(candidate);
  const stage = stages.find((each) => each.key === candidate.stage);
  const label = stage?.label ?? RUSH_CLOSED_LABEL;
  return reason
    ? `${label}, ${reason.charAt(0).toLowerCase()}${reason.slice(1)}`
    : label;
}

/**
 * The header's main move (R14Prospect, "Move to Bid ready"): the next
 * visible working stage after the prospect's own. `null` for one in the
 * last working stage, a closed one, or one a mark placed.
 */
export function rushNextStage<S extends RushStageView>(
  candidate: Pick<
    RushPipelineCandidate,
    "id" | "stage" | "closed_reason" | "bid_state" | "created_at"
  >,
  stages: readonly S[],
): S | null {
  if (rushPlacedByBid(candidate)) return null;
  const current = stages.find((stage) => stage.key === candidate.stage);
  if (!current || current.category === "closed") return null;
  // The prospect's own stage counts even when the chapter hid it, so the
  // next one is the first visible stage after it.
  const ordered = sortRushStages(
    rushStageChoices(candidate, stages).filter(
      (stage) => stage.category !== "closed",
    ),
  );
  return ordered[ordered.indexOf(current) + 1] ?? null;
}

/**
 * The Stage picker's stages: every visible stage, plus the prospect's own if
 * the chapter hid it, so the picker always shows where they are.
 */
export function rushStageChoices<S extends RushStageView>(
  candidate: Pick<RushPipelineCandidate, "stage">,
  stages: readonly S[],
): S[] {
  const current = stages.find((stage) => stage.key === candidate.stage);
  const movable = rushMovableStages(stages);
  return sortRushStages(
    current && current.hidden ? [...movable, current] : movable,
  );
}

/** A follow-up as the task it is: what to do, when, and whose it is. */
export type RushFollowUpCard = { title: string; line: string; late: boolean };

/** `null` with none set, and once they joined or were closed. */
export function rushFollowUpCard(
  candidate: Pick<
    RushPipelineCandidate,
    | "closed_reason"
    | "bid_state"
    | "follow_up_on"
    | "follow_up_note"
    | "follow_up_user_id"
    | "follow_up_user_name"
  >,
  viewerId: string | null,
  today: string,
): RushFollowUpCard | null {
  const on = candidate.follow_up_on;
  if (!on || !isRushWorkOpen(candidate)) return null;
  const note = candidate.follow_up_note;
  return {
    title: note ?? RUSH_PROSPECT_WORDS.followUpNoun,
    line: [
      note ? followUpWords(on, today) : formatRushDay(on, today),
      rushFollowUpFor(candidate, viewerId),
    ]
      .filter(Boolean)
      .join(" · "),
    late: on < today,
  };
}
