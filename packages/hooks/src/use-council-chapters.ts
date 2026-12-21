"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import {
  AFFILIATION_EXISTS_CODE,
  AFFILIATION_INVALID_TRANSITION_CODE,
  AFFILIATION_NO_SHARED_SCHOOL_CODE,
  AFFILIATION_NOT_FOUND_CODE,
  COUNCIL_CHAPTERS_COPY,
  councilLinkLabel,
  type CouncilLinkDecision,
  type SchoolLinkDecision,
} from "@repo/validation";
import { ARCHETYPES } from "@repo/org-archetypes";
import { errorCopy } from "./error-copy";
import { optionMatchesSearch } from "./fuzzy-match";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/**
 * Affiliations (#5974, `school-layer.md` § 2.4): the council's Chapters list
 * and a chapter's School and council page. Each read is keyed by the active
 * tenant, so a switch never shows another tenant's links.
 */

/** A council's member, suspended, invited or requesting chapter. */
export type CouncilChapterRow = components["schemas"]["CouncilChapterDto"];
/** A chapter the council can invite. */
export type InviteCandidate = components["schemas"]["InviteCandidateDto"];
/** A chapter's school and councils. */
export type ChapterAffiliations =
  components["schemas"]["ChapterAffiliationsDto"];
export type ChapterCouncilRow = components["schemas"]["ChapterCouncilDto"];
export type CouncilLink = components["schemas"]["CouncilLinkDto"];

const councilChaptersKey = (councilId: string | null) =>
  ["council-chapters", councilId] as const;
const chapterAffiliationsKey = (chapterId: string | null) =>
  ["chapter-affiliations", chapterId] as const;

// The council's side ------------------------------------------------------------

/** The council's chapters, newest first (any council member). */
export function useCouncilChapters(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  return useQuery({
    queryKey: councilChaptersKey(councilId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/council/chapters", {
        signal,
      });
      if (error) throw error;
      return (data ?? []) as CouncilChapterRow[];
    },
    enabled: (options?.enabled ?? true) && !!councilId,
    staleTime: 30_000,
  });
}

/** Chapters the council can invite (`council:chapters_manage`). */
export function useCouncilInviteCandidates(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  return useQuery({
    queryKey: [...councilChaptersKey(councilId), "candidates"],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET(
        "/v1/council/chapters/candidates",
        { signal },
      );
      if (error) throw error;
      return (data ?? []) as InviteCandidate[];
    },
    enabled: (options?.enabled ?? true) && !!councilId,
    staleTime: 30_000,
  });
}

/** Invites a chapter to the council. */
export function useInviteChapter() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const councilId = useActiveChapterId();
  return useMutation({
    mutationKey: ["council-chapters", "invite"],
    mutationFn: async (chapterId: string) => {
      const { data, error } = await client.POST("/v1/council/chapters", {
        body: { chapter_id: chapterId },
      });
      if (error) throw error;
      return data as CouncilLink;
    },
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: councilChaptersKey(councilId),
      }),
  });
}

/** Accepts, declines, suspends, reinstates or removes a chapter. */
export function useDecideCouncilChapter() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const councilId = useActiveChapterId();
  return useMutation({
    mutationKey: ["council-chapters", "decide"],
    mutationFn: async (input: {
      linkId: string;
      status: CouncilLinkDecision;
    }) => {
      const { data, error } = await client.PATCH(
        "/v1/council/chapters/{linkId}",
        {
          params: { path: { linkId: input.linkId } },
          body: { status: input.status },
        },
      );
      if (error) throw error;
      return data as CouncilLink;
    },
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: councilChaptersKey(councilId),
      }),
  });
}

// The chapter's side ------------------------------------------------------------

/** The chapter's school links and the councils at its school (`chapter-config:view`). */
export function useChapterAffiliations(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: chapterAffiliationsKey(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/chapter/affiliations", {
        signal,
      });
      if (error) throw error;
      return data as ChapterAffiliations;
    },
    enabled: (options?.enabled ?? true) && !!chapterId,
    staleTime: 30_000,
  });
}

function useInvalidateChapterAffiliations() {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return () =>
    queryClient.invalidateQueries({
      queryKey: chapterAffiliationsKey(chapterId),
    });
}

/** Names and confirms the chapter's school. */
export function useLinkChapterSchool() {
  const client = useFrappClient();
  const invalidate = useInvalidateChapterAffiliations();
  return useMutation({
    mutationKey: ["chapter-affiliations", "school"],
    mutationFn: async (schoolId: string) => {
      const { data, error } = await client.POST(
        "/v1/chapter/affiliations/school",
        { body: { school_id: schoolId } },
      );
      if (error) throw error;
      return data;
    },
    onSettled: invalidate,
  });
}

/** Confirms, declines or ends a school link. */
export function useDecideChapterSchool() {
  const client = useFrappClient();
  const invalidate = useInvalidateChapterAffiliations();
  return useMutation({
    mutationKey: ["chapter-affiliations", "school-decide"],
    mutationFn: async (input: {
      linkId: string;
      status: SchoolLinkDecision;
    }) => {
      const { data, error } = await client.PATCH(
        "/v1/chapter/affiliations/school/{linkId}",
        {
          params: { path: { linkId: input.linkId } },
          body: { status: input.status },
        },
      );
      if (error) throw error;
      return data;
    },
    onSettled: invalidate,
  });
}

/** Asks to join a council. */
export function useRequestCouncil() {
  const client = useFrappClient();
  const invalidate = useInvalidateChapterAffiliations();
  return useMutation({
    mutationKey: ["chapter-affiliations", "request"],
    mutationFn: async (councilId: string) => {
      const { data, error } = await client.POST(
        "/v1/chapter/affiliations/councils",
        { body: { council_id: councilId } },
      );
      if (error) throw error;
      return data as CouncilLink;
    },
    onSettled: invalidate,
  });
}

/** Accepts or declines a council's invitation, withdraws a request, or leaves. */
export function useDecideChapterCouncil() {
  const client = useFrappClient();
  const invalidate = useInvalidateChapterAffiliations();
  return useMutation({
    mutationKey: ["chapter-affiliations", "council-decide"],
    mutationFn: async (input: {
      linkId: string;
      status: CouncilLinkDecision;
    }) => {
      const { data, error } = await client.PATCH(
        "/v1/chapter/affiliations/councils/{linkId}",
        {
          params: { path: { linkId: input.linkId } },
          body: { status: input.status },
        },
      );
      if (error) throw error;
      return data as CouncilLink;
    },
    onSettled: invalidate,
  });
}

/**
 * What a failed affiliation step says. The API's sentences for its own
 * refusals are written for officers; anything else goes through
 * `errorCopy` with the caller's fallback.
 */
export function affiliationErrorCopy(error: unknown, fallback: string): string {
  if (error && typeof error === "object") {
    const { code, message } = error as { code?: unknown; message?: unknown };
    if (
      (code === AFFILIATION_EXISTS_CODE ||
        code === AFFILIATION_INVALID_TRANSITION_CODE ||
        code === AFFILIATION_NO_SHARED_SCHOOL_CODE ||
        code === AFFILIATION_NOT_FOUND_CODE) &&
      typeof message === "string" &&
      message.trim()
    ) {
      return message;
    }
  }
  return errorCopy(error, fallback);
}

/** The live links, in the three lists both apps draw. */
export interface CouncilChapterGroups {
  /** A chapter asked to join and the council hasn't answered. */
  requests: CouncilChapterRow[];
  /** Accepted and suspended, by name. */
  members: CouncilChapterRow[];
  /** The council invited and the chapter hasn't answered. */
  invited: CouncilChapterRow[];
}

/**
 * Splits the council's links into the lists the Chapters page draws, on web
 * and the phone alike. Declined and ended links are
 * history and show nowhere. Requests and invitations keep the API's order
 * (newest first); members read by name, a suspended one in its place among
 * them, so the list doesn't reshuffle when one is suspended.
 */
export function groupCouncilChapters(
  rows: readonly CouncilChapterRow[],
): CouncilChapterGroups {
  const groups: CouncilChapterGroups = {
    requests: [],
    members: [],
    invited: [],
  };
  for (const row of rows) {
    const { status, proposed_by_side: side } = row.link;
    if (status === "proposed" && side === "chapter") groups.requests.push(row);
    else if (status === "proposed") groups.invited.push(row);
    else if (status === "accepted" || status === "suspended") {
      groups.members.push(row);
    }
  }
  groups.members.sort((a, b) => a.chapter.name.localeCompare(b.chapter.name));
  return groups;
}

/**
 * A chapter's line under its name, from its public listing only: its kind
 * of organization, then its school ("IFC Fraternity · Rensselaer
 * Polytechnic Institute"). An archetype it doesn't know is left out, never
 * guessed; a blank school is left out too.
 */
export function chapterListingLine(chapter: {
  org_archetype: string | null;
  university: string;
}): string {
  const key = chapter.org_archetype;
  const kind =
    key && Object.hasOwn(ARCHETYPES, key)
      ? ARCHETYPES[key as keyof typeof ARCHETYPES].label
      : null;
  return [kind, chapter.university.trim() || null].filter(Boolean).join(" · ");
}

// The Chapters page's model, read by web and the phone (#8307) -----------------

/** A step the council takes on a chapter only once it is asked first. */
export type CouncilChapterAsk = "suspend" | "remove" | "decline" | "cancel";

/**
 * What each asked step sends, its question, its line and its button:
 * suspend or remove a member, decline a request, cancel an invite. Every one
 * is the danger button of a confirm.
 */
export const COUNCIL_CHAPTER_ASKS: Readonly<
  Record<
    CouncilChapterAsk,
    {
      to: CouncilLinkDecision;
      title: (name: string) => string;
      line: string;
      confirm: string;
    }
  >
> = {
  suspend: {
    to: "suspended",
    title: COUNCIL_CHAPTERS_COPY.suspendTitle,
    line: COUNCIL_CHAPTERS_COPY.suspendBody,
    confirm: COUNCIL_CHAPTERS_COPY.suspend,
  },
  remove: {
    to: "ended",
    title: COUNCIL_CHAPTERS_COPY.removeTitle,
    line: COUNCIL_CHAPTERS_COPY.removeBody,
    confirm: COUNCIL_CHAPTERS_COPY.remove,
  },
  decline: {
    to: "declined",
    title: COUNCIL_CHAPTERS_COPY.declineTitle,
    line: COUNCIL_CHAPTERS_COPY.declineBody,
    confirm: COUNCIL_CHAPTERS_COPY.decline,
  },
  cancel: {
    to: "ended",
    title: COUNCIL_CHAPTERS_COPY.cancelInviteTitle,
    line: COUNCIL_CHAPTERS_COPY.cancelInviteBody,
    confirm: COUNCIL_CHAPTERS_COPY.cancelInvite,
  },
};

/** A member chapter's steps, in its menu's order. */
export type CouncilMemberStep = "reinstate" | "suspend" | "remove";

/**
 * What a member chapter's menu offers someone with
 * `council:chapters_manage` (nothing for anyone else): Reinstate a
 * suspended one in one press, else Suspend (asked first); then Remove from
 * council (asked first, destructive).
 */
export function councilMemberSteps(
  row: CouncilChapterRow,
  canManage: boolean,
): CouncilMemberStep[] {
  if (!canManage) return [];
  return [row.link.status === "suspended" ? "reinstate" : "suspend", "remove"];
}

/** Each member step's words, and whether it destroys something. */
export const COUNCIL_MEMBER_STEP_WORDS: Readonly<
  Record<CouncilMemberStep, { label: string; danger: boolean }>
> = {
  reinstate: { label: COUNCIL_CHAPTERS_COPY.reinstate, danger: false },
  suspend: { label: COUNCIL_CHAPTERS_COPY.suspend, danger: false },
  remove: { label: COUNCIL_CHAPTERS_COPY.remove, danger: true },
};

/**
 * What the Chapters page draws for this viewer: requests, invites, Invite a
 * chapter and the unverified note are an officer's (`council:chapters_manage`)
 * in a council's space; a delegate sees the member chapters alone. `read` is
 * whether they may read the list at all (`hasCouncilChapters`): a council
 * member without it is told so, never left on a skeleton.
 */
export function councilChaptersView(input: {
  council: boolean;
  read: boolean;
  canManage: boolean;
}): {
  read: boolean;
  requests: boolean;
  invited: boolean;
  invite: boolean;
  unverifiedNote: boolean;
} {
  const officer = input.council && input.canManage;
  return {
    read: input.read,
    requests: officer,
    invited: officer,
    invite: officer,
    unverifiedNote: officer,
  };
}

/**
 * A chapter row's line under its name: its public listing, and
 * "Suspended" after it for a suspended member.
 */
export function councilChapterRowMeta(row: CouncilChapterRow): string {
  const suspended = row.link.status === "suspended";
  return [
    chapterListingLine(row.chapter) || null,
    suspended
      ? councilLinkLabel(row.link.status, row.link.proposed_by_side)
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * The Chapters header's line: the council's name, its type and its school,
 * each once ("RPI IFC · Interfraternity Council · Rensselaer Polytechnic
 * Institute").
 */
export function councilChaptersMeta(
  name: string,
  identity: { typeName: string | null; school: string | null },
): string {
  return [name, identity.typeName, identity.school]
    .filter((part, index, all) => !!part && all.indexOf(part) === index)
    .join(" · ");
}

/**
 * Whether the council has nothing at all on its list, for the empty line's
 * second sentence (how to get chapters on it), said only to whoever can.
 * A delegate (no `council:chapters_manage`) sees members alone.
 */
export function councilChaptersEmpty(
  groups: CouncilChapterGroups,
  canManage: boolean,
): boolean {
  return (
    groups.members.length === 0 &&
    (!canManage ||
      (groups.requests.length === 0 && groups.invited.length === 0))
  );
}

/**
 * Invite a chapter's list for a search: the suggested chapters (the
 * council type's archetypes) under Suggested, the rest under Other
 * chapters at your school, and only the groups that hold one.
 */
export function inviteCandidateGroups(
  items: readonly InviteCandidate[],
  query: string,
): { heading: string; items: InviteCandidate[] }[] {
  // The name and its listing line, as the phone's picker matches an option
  // by its label and its detail: one rule on both apps.
  const shown = items.filter((item) =>
    optionMatchesSearch(
      {
        label: item.chapter.name,
        detail: chapterListingLine(item.chapter) || undefined,
      },
      query,
    ),
  );
  return [
    {
      heading: COUNCIL_CHAPTERS_COPY.offered,
      items: shown.filter((item) => item.offered),
    },
    {
      heading: COUNCIL_CHAPTERS_COPY.others,
      items: shown.filter((item) => !item.offered),
    },
  ].filter((group) => group.items.length > 0);
}

/**
 * What Invite a chapter says in place of its list: loading, a failed read,
 * or no chapter to invite; null once there is a list to draw.
 */
export function inviteCandidatesStatus(query: {
  isPending: boolean;
  isError: boolean;
  data: readonly InviteCandidate[] | undefined;
}): string | null {
  if (query.isPending) return COUNCIL_CHAPTERS_COPY.candidatesLoading;
  if (query.isError && !query.data) {
    return COUNCIL_CHAPTERS_COPY.candidatesFailed;
  }
  if ((query.data ?? []).length === 0) {
    return COUNCIL_CHAPTERS_COPY.noCandidates;
  }
  return null;
}
