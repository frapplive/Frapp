import { useEffect, useState } from "react";
import type { FrappLink, FrappLinkResolved } from "@repo/validation";
import type { EventAgenda } from "./event-agenda";
import type { EventPage } from "./event-page";
import type { FrappLinkCandidate } from "./use-frapp-links";

/**
 * An event with attachments, for web's and the phone's specs of the same
 * list (#7974): its page, a list that changes as the editor's does, and what
 * each record answers.
 */

type Ready = Extract<EventPage, { status: "ready" }>;

export const ATTACHED: FrappLink[] = [
  { id: "l1", kind: "document", document_id: "d1" },
  { id: "l2", kind: "minutes", meeting_id: "m1" },
  {
    id: "l3",
    kind: "link",
    url: "https://docs.google.com/x",
    title: "Venue options",
  },
  { id: "l4", kind: "document", document_id: "d2" },
];

const answer = (
  key: string,
  over: Partial<FrappLinkResolved>,
): [string, FrappLinkResolved] => [
  key,
  { key, state: "ok", title: null, date: null, author: null, ...over },
];

/** The first file opens, the last is someone else's. */
export const ATTACHED_ANSWERS = new Map([
  answer("document:d1", {
    title: "Spring budget",
    content_type: "application/pdf",
    folder: "Finance",
  }),
  answer("minutes:m1", {
    title: "Chapter meeting",
    date: "2026-12-13T19:00:00.000Z",
  }),
  answer("document:d2", { state: "hidden" }),
]);

export const ATTACH_CANDIDATES: FrappLinkCandidate[] = [
  {
    target: { kind: "document", document_id: "d9" },
    name: "Fall budget",
    kind: "document",
    date: "2026-09-04T12:00:00.000Z",
    folder: "Finance",
    contentType: "application/pdf",
  },
  {
    target: { kind: "event", event_id: "e9" },
    name: "Spring formal",
    kind: "event",
    date: "2027-02-20T19:00:00.000Z",
  },
];

/** `@repo/hooks/use-frapp-links`, answered from a spec's `state`. */
export function frappLinksMock(state: {
  resolved: Map<string, FrappLinkResolved>;
  loading: boolean;
  candidates: FrappLinkCandidate[];
}) {
  return {
    useFrappLinks: () => ({
      resolved: state.resolved,
      isLoading: state.loading,
    }),
    useFrappLinkCandidates: (
      search: string,
      options: { leaveOut: (target: FrappLinkCandidate["target"]) => boolean },
    ) => ({
      candidates: state.candidates.filter(
        (one) =>
          !options.leaveOut(one.target) &&
          one.name.toLowerCase().includes(search.toLowerCase()),
      ),
      isLoading: false,
      isError: false,
    }),
  };
}

/** The event's page and its lists, which change as the editor's do. */
export function useAttachedEvent(
  first: readonly FrappLink[],
  canEdit: boolean,
  /** Told the list as it stands after each change. */
  onLinks: (links: FrappLink[]) => void,
): { page: Ready; agenda: EventAgenda } {
  const [links, setLinks] = useState([...first]);
  useEffect(() => onLinks(links), [links, onLinks]);
  return {
    page: { status: "ready", event: { id: "e1" }, canEdit } as Ready,
    agenda: {
      lists: {
        attachments: links,
        attachmentsHidden: 0,
        changeAttachments: (update: (all: FrappLink[]) => FrappLink[]) =>
          setLinks(update),
        flush: async () => undefined,
      },
    } as unknown as EventAgenda,
  };
}
