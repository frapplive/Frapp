"use client";

import { useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  documentFileType,
  frappLinkKey,
  frappLinkTarget,
  isFrappRecordLink,
  nameHoldsEveryWord,
  FRAPP_LINKS_RESOLVE_MAX,
  type FrappLink,
  type FrappLinkResolved,
  type FrappLinkTarget,
} from "@repo/validation";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { useDocuments } from "./use-documents";
import { useEvents } from "./use-events";
import { useMeetings } from "./use-meetings";

/**
 * What each record link in `links` names for this member
 * (`POST /v1/frapp-links/resolve`, `spec/behavior/frapp-links.md`), by
 * `frappLinkKey`. Both apps draw a task's and an event's attachments from it:
 * a live name, "You don't have access", or "Removed". Web links need no
 * read. One request per distinct set of records, cached a minute.
 */
export function useFrappLinks(links: readonly FrappLink[]): {
  resolved: ReadonlyMap<string, FrappLinkResolved>;
  isLoading: boolean;
} {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const targets = useMemo(() => {
    const byKey = new Map<string, FrappLinkTarget>();
    for (const link of links) {
      if (!isFrappRecordLink(link)) continue;
      const target = frappLinkTarget(link);
      byKey.set(frappLinkKey(target), target);
    }
    return [...byKey.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(0, FRAPP_LINKS_RESOLVE_MAX);
  }, [links]);
  const keys = targets.map(([key]) => key);
  const query = useQuery({
    queryKey: ["frapp-links", chapterId, keys],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.POST("/v1/frapp-links/resolve", {
        signal,
        body: { targets: targets.map(([, target]) => target) },
      });
      if (error) throw error;
      return data.links as FrappLinkResolved[];
    },
    staleTime: 60_000,
    enabled: !!chapterId && targets.length > 0,
    // Attaching or removing one asks about a new set: the rest keep their
    // names meanwhile, rather than all going back to "Document". Answers are
    // looked up by record, so an earlier set's can't name another's row.
    placeholderData: keepPreviousData,
  });
  const resolved = useMemo(
    () => new Map((query.data ?? []).map((answer) => [answer.key, answer])),
    [query.data],
  );
  return {
    resolved,
    isLoading:
      targets.length > 0 && (query.isLoading || query.isPlaceholderData),
  };
}

/** One record the Attach picker offers. */
export interface FrappLinkCandidate {
  target: FrappLinkTarget;
  /** The record's name, as the member sees it in its own list. */
  name: string;
  /** A message is only ever pasted, never searched for. */
  kind: "document" | "minutes" | "event" | "message";
  /** When a file was added, or the meeting's or event's start (ISO). */
  date: string | null;
  /** A file's folder, for its quiet line. */
  folder?: string | null;
  /** A file's type, for its row's kind word once attached. */
  contentType?: string | null;
  /** Who sent a message. */
  author?: string | null;
}

/** How many the picker lists before anything is typed. */
const RECENT_SHOWN = 5;
/** Of those, how many each kind has first, so a busy calendar can't fill it. */
const RECENT_OF_KIND: Record<FrappLinkCandidate["kind"], number> = {
  document: 3,
  minutes: 1,
  event: 1,
  message: 0,
};
/** How many of each kind a search lists. */
const MATCHES_SHOWN = 6;

/**
 * What the Attach picker offers, both apps: the member's own reads of the
 * chapter's files, the minutes they may read and the calendar, so it never
 * offers a record they can't open. With nothing typed, a few of each that
 * are nearest to today ("Recent", {@link recentCandidates}). A search matches
 * a name's words in any case, newest first within each kind. Read only while
 * the picker is open.
 */
export function useFrappLinkCandidates(
  search: string,
  options: {
    enabled: boolean;
    /** False when the chapter has documents off: no file is offered or read. */
    documents: boolean;
    /** False when it has minutes off. */
    minutes: boolean;
    /** What the list already holds, or the event it is on: never offered. */
    leaveOut: (target: FrappLinkTarget) => boolean;
    now: Date;
  },
): { candidates: FrappLinkCandidate[]; isLoading: boolean; isError: boolean } {
  const { enabled, leaveOut, now } = options;
  const withDocuments = enabled && options.documents;
  const withMinutes = enabled && options.minutes;
  const documents = useDocuments({ enabled: withDocuments });
  const meetings = useMeetings({ enabled: withMinutes });
  const events = useEvents({ enabled });
  const records = useMemo(() => {
    const docs = (withDocuments ? (documents.data ?? []) : []).map(
      (doc): FrappLinkCandidate => ({
        target: { kind: "document", document_id: doc.id },
        name: doc.title,
        kind: "document",
        date: doc.created_at,
        folder: doc.folder,
        contentType: documentFileType(doc).groupBy,
      }),
    );
    const minutes = (withMinutes ? (meetings.data ?? []) : []).map(
      (row): FrappLinkCandidate => ({
        target: { kind: "minutes", meeting_id: row.id },
        name: row.event_name,
        kind: "minutes",
        date: row.event_start_time,
      }),
    );
    const calendar = (events.data ?? []).map((row): FrappLinkCandidate => ({
      target: { kind: "event", event_id: row.id },
      name: row.name,
      kind: "event",
      date: row.start_time,
    }));
    return [docs, minutes, calendar].map((kind) => kind.sort(newestFirst));
  }, [documents.data, meetings.data, events.data, withDocuments, withMinutes]);
  const typed = search.trim();
  const offered = records.map((kind) =>
    kind.filter((one) => !leaveOut(one.target)),
  );
  const candidates = typed
    ? offered.flatMap((kind) =>
        kind
          .filter((one) => nameHoldsEveryWord(one.name, typed))
          .slice(0, MATCHES_SHOWN),
      )
    : recentCandidates(offered.flat(), now);
  return {
    candidates,
    isLoading:
      (withDocuments && documents.isLoading) ||
      (withMinutes && meetings.isLoading) ||
      events.isLoading,
    /** A read failed, so what's offered may be missing records. */
    isError:
      (withDocuments && documents.isError) ||
      (withMinutes && meetings.isError) ||
      events.isError,
  };
}

function newestFirst(a: FrappLinkCandidate, b: FrappLinkCandidate): number {
  return (Date.parse(b.date ?? "") || 0) - (Date.parse(a.date ?? "") || 0);
}

/**
 * What the picker opens with: the records nearest to today, whichever side,
 * by when a file was added and the day of a meeting or event. Files lead
 * three to one with minutes and events, and what a kind doesn't fill goes to
 * the others. A weekly meeting is offered once, at its nearest.
 */
export function recentCandidates(
  records: readonly FrappLinkCandidate[],
  now: Date,
): FrappLinkCandidate[] {
  const away = (one: FrappLinkCandidate) =>
    Math.abs(Date.parse(one.date ?? "") - +now);
  const nearest = records
    .filter((one) => Number.isFinite(away(one)))
    .sort((a, b) => away(a) - away(b));
  const events = new Set<string>();
  const once = nearest.filter((one) => {
    if (one.kind !== "event") return true;
    if (events.has(one.name)) return false;
    events.add(one.name);
    return true;
  });
  const taken = { document: 0, minutes: 0, event: 0, message: 0 };
  const first: FrappLinkCandidate[] = [];
  const rest: FrappLinkCandidate[] = [];
  for (const one of once) {
    const room = taken[one.kind] < RECENT_OF_KIND[one.kind];
    taken[one.kind] += 1;
    (room ? first : rest).push(one);
  }
  return [...first, ...rest.slice(0, RECENT_SHOWN - first.length)].sort(
    (a, b) => away(a) - away(b),
  );
}
