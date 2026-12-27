import { useState } from "react";
import { showAllLabel } from "@repo/validation";
import type { RushBidVoteNameView } from "./rush-bid-vote";
import { RUSH_BID_VOTE_WORDS as WORDS } from "./rush-bid-vote-words";
import { rushPastDayInSentence, rushTodayKey } from "./rush-dates";
import { useRushEntry } from "./rush-entry";
import { rushLastContactSince } from "./rush-people";
import { rushNotesMode } from "./rush-pipeline";
import { rushNoteDay } from "./rush-prospect-pane";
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

  const [allFor, setAllFor] = useState<string | null>(null);
  const said = [...((readNotes && notes.data) || [])].sort((a, b) =>
    b.created_at.localeCompare(a.created_at),
  );
  // How the vote stands is what the card is for once there is some of it.
  const counted = Boolean(name?.turnout || name?.split);
  const shown = few || name?.split ? 1 : NOTES_SHOWN;
  // "Show all" never hides just one.
  const folded = allFor !== name?.key && said.length > shown + 1;

  const today = rushTodayKey();
  return {
    /** What members say, newest first. */
    notes: (folded ? said.slice(0, shown) : said).map((note) => ({
      id: note.id,
      name: note.author_name,
      src: faces.avatarFor(note.author_id),
      tint: faces.avatarTintFor(note.author_id),
      day: rushNoteDay(note, today),
      words: note.body,
    })),
    showAll: folded
      ? {
          label: showAllLabel(said.length),
          show: () => setAllFor(name?.key ?? null),
        }
      : null,
    facts:
      candidate && contacts.data && !counted
        ? bidVoteFacts(candidate, contacts.data, today)
        : [],
    /** The first read is still out, so the card is about to grow. */
    loading:
      !entry.settled ||
      pipeline.isLoading ||
      contacts.isLoading ||
      notes.isLoading,
    /** What members say is for this viewer, and on its way. */
    loadingNotes: notes.isLoading,
    /** What members say is for this viewer, and couldn't be read. */
    failed: readNotes && notes.isError && !notes.data,
    tryAgain: () => void notes.refetch(),
  };
}
