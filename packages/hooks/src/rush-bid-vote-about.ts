import { useEffect, useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { statusOf } from "@repo/api-sdk";
import type { RushBidVoteNameView } from "./rush-bid-vote";
import { RUSH_BID_VOTE_WORDS as WORDS } from "./rush-bid-vote-words";
import { rushPastDayInSentence, rushTodayKey } from "./rush-dates";
import { useRushEntry } from "./rush-entry";
import { rushLastContactSince } from "./rush-people";
import { rushNotesMode } from "./rush-pipeline";
import { RUSH_PROSPECT_WORDS } from "./rush-prospect";
import { rushNoteDay, useRushNewest } from "./rush-prospect-pane";
import { useMemberDisplayNames } from "./use-members";
import {
  useRushContacts,
  useRushNotes,
  useRushPipeline,
  type RushContact,
  type RushPipelineCandidate,
} from "./use-rush-pipeline";
import { useViewerUserId } from "./use-user";

/**
 * What the chapter knows of somebody it is voting on, on both apps: what
 * members say and how lately anyone has been in touch. A vote asks for no
 * recruitment key, so this shows only what the viewer's role already reads on
 * the person's own page, and nothing to a voter who can't open Recruitment.
 */

type Of = Pick<RushBidVoteNameView, "candidateId"> | null | undefined;

/** What members say, on the card before the rest is asked for. */
const NOTES_SHOWN = 2;

/** How long a vote waits for what is known of somebody, at the most. */
export const BID_VOTE_ABOUT_WAIT_MS = 1500;

/** A read's first try is still out: one that failed is not worth waiting on. */
const isComing = (read: UseQueryResult<unknown>) =>
  read.isLoading && read.failureCount === 0;
/** A 403 is a role that has just lost it, not something to try again. */
const isLost = (read: UseQueryResult<unknown>) =>
  read.isError && !read.data && statusOf(read.error) !== 403;

export type RushBidVoteFact = { key: "met" | "last"; words: string };

/** "Met in person December 18", then the last contact, unless that was it. */
export function bidVoteFacts(
  candidate: Pick<RushPipelineCandidate, "last_contact_on">,
  contacts: readonly Pick<RushContact, "kind" | "contacted_on">[],
  today: string,
): RushBidVoteFact[] {
  const met = contacts
    .filter((contact) => contact.kind === "in_person")
    .map((contact) => contact.contacted_on)
    .sort()
    .at(-1);
  const facts: RushBidVoteFact[] = [];
  if (met) {
    const day = rushPastDayInSentence(met, today);
    facts.push({ key: "met", words: WORDS.metInPerson(day) });
  }
  if (!met || candidate.last_contact_on !== met) {
    facts.push({ key: "last", words: rushLastContactSince(candidate, today) });
  }
  return facts;
}

export function useRushBidVoteAbout({
  name,
  upNext,
  few = false,
  hidden = false,
}: {
  name:
    | Pick<RushBidVoteNameView, "candidateId" | "key" | "turnout" | "split">
    | null
    | undefined;
  /** Read ahead, so their card opens whole (`RushBidVoteView.upNext`). */
  upNext?: Of;
  /** Little room for what members say: a small phone. */
  few?: boolean;
  /** Nobody asked for it on this page: a wall a whole room looks at. */
  hidden?: boolean;
}) {
  const entry = useRushEntry();
  const viewerId = useViewerUserId();
  const faces = useMemberDisplayNames();
  const reads = entry.show && !hidden;
  const pipeline = useRushPipeline({ enabled: reads });
  /** Who they are in the pipeline, and whether the viewer reads their notes. */
  const find = (of: Of) => {
    const candidate =
      (reads &&
        pipeline.data?.candidates.find(
          (each) => each.id === of?.candidateId,
        )) ||
      null;
    const mode =
      candidate && rushNotesMode(entry.access, candidate.user_id, viewerId);
    return { candidate, readNotes: mode?.read ?? false };
  };
  const { candidate, readNotes } = find(name);
  const next = find(upNext);
  const contacts = useRushContacts(candidate?.id);
  const notes = useRushNotes(candidate?.id, { enabled: readNotes });
  useRushContacts(next.candidate?.id);
  useRushNotes(next.candidate?.id, { enabled: next.readNotes });

  const said = [...((readNotes && notes.data) || [])].sort((a, b) =>
    b.created_at.localeCompare(a.created_at),
  );
  // How the vote stands is what the card is for once there is some of it.
  const counted = Boolean(name?.turnout || name?.split);
  const shown = few || name?.split ? 1 : NOTES_SHOWN;
  const newest = useRushNewest(said, "first", {
    shown,
    opened: `${name?.key}:${shown}:${notes.isSuccess}`,
  });

  const [waitedFor, setWaitedFor] = useState<string | null>(null);
  const key = name?.key ?? null;
  useEffect(() => {
    const timer = setTimeout(() => setWaitedFor(key), BID_VOTE_ABOUT_WAIT_MS);
    return () => clearTimeout(timer);
  }, [key]);
  const lost = [
    ...(reads ? [pipeline] : []),
    ...(candidate && !counted ? [contacts] : []),
    ...(readNotes ? [notes] : []),
  ].filter(isLost);

  const today = rushTodayKey();
  return {
    /** What members say, newest first. */
    notes: newest.items.map((note) => ({
      id: note.id,
      name: note.author_name,
      src: faces.avatarFor(note.author_id),
      tint: faces.avatarTintFor(note.author_id),
      day: rushNoteDay(note, today),
      words: note.body,
    })),
    showAll: newest.showAll,
    facts:
      candidate && contacts.data && !counted
        ? bidVoteFacts(candidate, contacts.data, today)
        : [],
    /** The card is about to grow, and it is worth a moment's wait. */
    loading:
      waitedFor !== key &&
      (!entry.settled ||
        isComing(pipeline) ||
        (!counted && isComing(contacts)) ||
        isComing(notes)),
    /** What members say is for this viewer, and on its way. */
    loadingNotes: notes.isLoading,
    /** Some of it is for this viewer, and couldn't be read. */
    failed:
      lost.length === 0
        ? null
        : lost.every((read) => read === notes)
          ? RUSH_PROSPECT_WORDS.cantLoadNotes
          : WORDS.failed.about,
    tryAgain: () => lost.forEach((read) => void read.refetch()),
  };
}
