import { localIsoDate, parseBareDateLocalMidnight } from "@repo/formatting";
import {
  RUSH_CONTACT_KIND_PAST,
  RUSH_CONTACT_KINDS,
  STATUS_WORDS,
  firstNameOf,
  interestFormLabelName,
  isRushFollowUpDue,
  sortRushStages,
  type RushContactKind,
} from "@repo/validation";
import { bidVoteCounts } from "./rush-bid-vote";
import { RUSH_BID_VOTE_WORDS } from "./rush-bid-vote-words";
import { rushDayInSentence } from "./rush-dates";
import {
  rushAddedByLine,
  rushJoinedByInvite,
  rushMovableStages,
  rushPlacedByBid,
  rushStageLabel,
  rushStanding,
  type RushStageView,
} from "./rush-pipeline";
import {
  rushBidGivenLine,
  rushJoinedLine,
  rushLastContactLine,
  RUSH_FIELD_WORDS,
} from "./rush-work";
import type {
  RushContact,
  RushNote,
  RushPipelineCandidate,
} from "./use-rush-pipeline";

/**
 * A prospect's page in the new look (R14Prospect, #6457 steps 3G3 and
 * 3G4): its words, and the pure rules that put its thread in order. Web's
 * prospect pane reads it now, and the phone's prospect screen when its step
 * builds it, so both say the same thing.
 */

/** The page's words. */
export const RUSH_PROSPECT_WORDS = {
  stage: RUSH_FIELD_WORDS.stage,
  owner: RUSH_FIELD_WORDS.owner,
  followUp: RUSH_FIELD_WORDS.followUp,
  none: "None",
  thinks: "What the chapter thinks",
  yourRating: "Your rating",
  bid: "Bid",
  everyone: "Everyone",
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
  thread: (name: string) => `What has happened with ${name}`,
  logContact: "Log a contact",
  moreKinds: "More ways",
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
  edited: "Edited",
  save: "Save",
  cancel: "Cancel",
  done: "Done",
  pickDay: "Pick a day",
  whatToDo: "What to do",
  clearFollowUp: "Clear follow-up",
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
  loading: "Loading what has happened",
  cantLoadThread: "Couldn't load what has happened",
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
    merge: "Couldn't merge them",
    differentPeople: "Couldn't save that they're different people",
    confirmReferrer: "Couldn't confirm the referrer",
    notReferrer: "Couldn't drop the referrer",
  },
} as const;

function firstName(name: string): string {
  return firstNameOf(name) ?? name;
}

/**
 * The kinds Log a contact offers as chips (R14Prospect: Texted, Called, Met
 * in person); the rest sit behind its More.
 */
export const RUSH_QUICK_CONTACT_KINDS = [
  "text",
  "call",
  "in_person",
] as const satisfies readonly RushContactKind[];

export const RUSH_MORE_CONTACT_KINDS: readonly RushContactKind[] =
  RUSH_CONTACT_KINDS.filter(
    (kind) =>
      !(RUSH_QUICK_CONTACT_KINDS as readonly RushContactKind[]).includes(kind),
  );

/**
 * What a thread line says a member did, after their name: "Cole texted".
 * The history's past tense (`RUSH_CONTACT_KIND_PAST`) in lower case, but for
 * an event, which needs its object after a name ("saw them at an event").
 */
const CONTACT_THREAD_VERBS: Record<RushContactKind, string> = {
  ...(Object.fromEntries(
    RUSH_CONTACT_KINDS.map((kind) => [
      kind,
      RUSH_CONTACT_KIND_PAST[kind].toLowerCase(),
    ]),
  ) as Record<RushContactKind, string>),
  event: "saw them at an event",
};

/**
 * A logged contact as its thread line (R14Prospect): who, in the strong
 * weight, then what they did: "You texted", "Cole Hartman called". The day
 * is the thread's divider, so the line doesn't repeat it.
 */
export function rushContactThreadWords(
  contact: Pick<RushContact, "kind" | "logged_by" | "logged_by_name">,
  viewerId: string | null,
): { who: string; what: string } {
  return {
    who:
      viewerId !== null && contact.logged_by === viewerId
        ? RUSH_PROSPECT_WORDS.you
        : contact.logged_by_name,
    what: CONTACT_THREAD_VERBS[contact.kind],
  };
}

/**
 * How the prospect arrived, the thread's first line: "Signed up", "Signed
 * up at Quad table" (the sign-up code's name), or "Added by Finn
 * Gallagher" (`rushAddedByLine`).
 */
export function rushProspectOriginLine(
  candidate: Pick<RushPipelineCandidate, "origin" | "created_by_name">,
  sourceLabel?: string | null,
): string {
  if (candidate.origin !== "pnm") return rushAddedByLine(candidate);
  return sourceLabel
    ? `Signed up at ${interestFormLabelName(sourceLabel)}`
    : "Signed up";
}

/** What a line in the thread says a mark, an invite or a vote recorded. */
export type RushBidEvent =
  | "given"
  | "joined"
  | "saidNo"
  | "invited"
  /** The chapter voted, and it passed or didn't (#7674). */
  | "voted"
  | "votedAgainst";

/** What of a vote's count its line shows this viewer. */
export type RushThreadVote = {
  nameId: string;
  /** "39 yes, 4 no, 1 abstained"; `null` to anyone who can't see it. */
  count: string | null;
  /** Not every member may read the count, so it is drawn with a lock. */
  locked: boolean;
  /** The line opens who gave each answer (`useRushBidVoteNames`). */
  opensNames: boolean;
};

export type RushThreadItem =
  | { kind: "origin"; id: string; at: number; timed: true }
  | {
      kind: "bid";
      id: string;
      at: number;
      timed: true;
      event: RushBidEvent;
      /** Who did it, in the strong weight; `null` when the read has no name. */
      who: string | null;
      what: string;
      /** On a vote's line alone. */
      vote?: RushThreadVote;
    }
  | {
      kind: "contact";
      id: string;
      at: number;
      /** Logged on the day it happened, so its time is real. */
      timed: boolean;
      contact: RushContact;
    }
  | { kind: "note"; id: string; at: number; timed: true; note: RushNote };

export type RushThreadDay = {
  /** `YYYY-MM-DD` on this device. */
  day: string;
  items: RushThreadItem[];
};

const KIND_ORDER = { origin: 0, contact: 1, bid: 2, note: 3 } as const;

/** The fields the thread draws its bid lines from. */
export type RushBidThreadCandidate = Pick<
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
 * A prospect's marks as lines in their thread: how the chapter voted, who
 * gave them a bid, who marked them joined or that they said no, and who last
 * invited them to Frapp. Someone who joined from their invite is the line's
 * own subject: "Oscar joined Frapp". The read keeps the marks that stand, so one undone
 * since isn't drawn. Names come as the read gives them; it carries no ids,
 * so the viewer isn't called You here.
 */
export function rushBidThreadItems(
  candidate: RushBidThreadCandidate,
): RushThreadItem[] {
  const name = firstName(candidate.display_name);
  const items: RushThreadItem[] = [];
  const add = (
    event: RushBidEvent,
    at: string | null,
    who: string | null,
    what: string,
  ) => {
    if (!at) return;
    items.push({
      kind: "bid",
      id: `bid-${event}-${candidate.id}`,
      at: new Date(at).getTime(),
      timed: true,
      event,
      who,
      what,
    });
  };
  const { invite } = candidate;
  if (invite) {
    add(
      "invited",
      invite.sent_at,
      invite.sent_by_name,
      `invited ${name} to Frapp`,
    );
  }
  for (const vote of candidate.bid_votes) {
    if (!vote.closed_at) continue;
    const passed = vote.result === "passed";
    const counts = bidVoteCounts(vote);
    items.push({
      kind: "bid",
      id: `bid-vote-${vote.name_id}`,
      at: new Date(vote.closed_at).getTime(),
      timed: true,
      event: passed ? "voted" : "votedAgainst",
      who: null,
      what: `The chapter voted ${passed ? "to" : "not to"} give ${name} a bid`,
      vote: {
        nameId: vote.name_id,
        count:
          counts &&
          RUSH_BID_VOTE_WORDS.count(counts.yes, counts.no, counts.abstain),
        locked: counts !== null && vote.names_seen_by !== "everyone",
        opensNames: vote.viewer_sees_names,
      },
    });
  }
  if (candidate.bid_state === "none") return items;
  const giver = candidate.bid_extended_by_name;
  add(
    "given",
    candidate.bid_extended_at,
    giver,
    giver ? `gave ${name} a bid` : `${name} was given a bid`,
  );
  const answered = candidate.bid_answered_at;
  const by = candidate.bid_answered_by_name;
  if (candidate.bid_state === "accepted") {
    if (rushJoinedByInvite(candidate)) {
      add("joined", answered, name, "joined Frapp");
    } else {
      add(
        "joined",
        answered,
        by,
        by ? `marked ${name} joined` : `${name} was marked joined`,
      );
    }
  }
  if (candidate.bid_state === "declined") {
    add(
      "saidNo",
      answered,
      by,
      by ? `marked that ${name} said no` : `${name} said no`,
    );
  }
  return items;
}

/**
 * A prospect's thread (R14Prospect), oldest first so the newest sits by the
 * composer, as a conversation reads, and split by day on this device:
 *
 * - the prospect's own first line, at `created_at`;
 * - each logged contact on the day it happened. A contact logged that same
 *   day is placed at the time it was logged; one dated to an earlier day has
 *   no real time, so it leads that day and draws none;
 * - each note at the time it was written;
 * - the marks' lines (`rushBidThreadItems`).
 *
 * Moves between stages and owner changes aren't drawn: no read returns them
 * yet. Items at the same moment keep that order: the first line, contacts,
 * the marks' lines, then notes.
 */
export function rushProspectThread({
  candidate,
  contacts,
  notes,
}: {
  candidate: Pick<RushPipelineCandidate, "created_at"> & RushBidThreadCandidate;
  contacts: readonly RushContact[];
  notes: readonly RushNote[];
}): RushThreadDay[] {
  const items: RushThreadItem[] = [
    {
      kind: "origin",
      id: `origin-${candidate.id}`,
      at: new Date(candidate.created_at).getTime(),
      timed: true,
    },
    ...contacts.map((contact): RushThreadItem => {
      const logged = new Date(contact.created_at);
      const timed = localIsoDate(logged) === contact.contacted_on;
      return {
        kind: "contact",
        id: contact.id,
        at: timed
          ? logged.getTime()
          : (parseBareDateLocalMidnight(contact.contacted_on)?.getTime() ??
            logged.getTime()),
        timed,
        contact,
      };
    }),
    ...notes.map((note): RushThreadItem => ({
      kind: "note",
      id: note.id,
      at: new Date(note.created_at).getTime(),
      timed: true,
      note,
    })),
    ...rushBidThreadItems(candidate),
  ];
  items.sort((a, b) => a.at - b.at || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
  const days: RushThreadDay[] = [];
  for (const item of items) {
    const day =
      item.kind === "contact" && !item.timed
        ? item.contact.contacted_on
        : localIsoDate(new Date(item.at));
    const last = days.at(-1);
    if (last && last.day === day) last.items.push(item);
    else days.push({ day, items: [item] });
  }
  return days;
}

/**
 * The quiet line under the prospect's name. No read says when they entered
 * their stage (the board's "Engaged since Monday"), so it says the stage
 * and the last contact, which are known: "Engaged · Contacted Monday". Who it
 * was is in the history below. Someone a mark placed says that instead: "Bid
 * given Monday", "Joined today". A closed one's stage and reason are in the
 * strip under this line (`rushClosedStrip`), so it says the bid they still
 * have, or the contact.
 */
export function rushProspectMeta(
  candidate: Pick<
    RushPipelineCandidate,
    | "stage"
    | "closed_reason"
    | "last_contact_on"
    | "bid_state"
    | "bid_extended_at"
    | "bid_answered_at"
  >,
  stages: readonly RushStageView[],
  today: string,
): string {
  switch (rushStanding(candidate, stages)) {
    case "given":
      return rushBidGivenLine(candidate, today);
    case "joined":
      return rushJoinedLine(candidate, today);
    case "closed":
      return candidate.bid_state === "extended"
        ? rushBidGivenLine(candidate, today)
        : rushLastContactLine(candidate, today);
    default:
      return `${rushStageLabel(stages, candidate)} · ${rushLastContactLine(
        candidate,
        today,
      )}`;
  }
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

/**
 * The strip over the thread while a follow-up is due (R14Prospect): "Follow
 * up today", and what to do. `null` while none is due.
 */
export function rushFollowUpStrip(
  candidate: Pick<
    RushPipelineCandidate,
    "closed_reason" | "bid_state" | "follow_up_on" | "follow_up_note"
  >,
  today: string,
): { lead: string; note: string | null } | null {
  if (!candidate.follow_up_on || !isRushFollowUpDue(candidate, today)) {
    return null;
  }
  return {
    lead: `Follow up ${rushDayInSentence(candidate.follow_up_on, today)}`,
    note: candidate.follow_up_note,
  };
}
