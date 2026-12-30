"use client";

import type { SymbolName } from "@repo/theme/symbols";
import { failureLine } from "./error-copy";
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import {
  AFFILIATION_EXISTS_CODE,
  AFFILIATION_INVALID_TRANSITION_CODE,
  AFFILIATION_NO_SHARED_SCHOOL_CODE,
  AFFILIATION_NOT_FOUND_CODE,
  AFFILIATION_SCHOOL_UNVERIFIED_CODE,
  CHAPTER_ALREADY_ON_FRAPP_CODE,
  COUNCIL_CHAPTERS_COPY,
  councilLinkLabel,
  type CouncilLinkDecision,
  type CouncilLinkSide,
  type SchoolLinkDecision,
} from "@repo/validation";
import { ARCHETYPES } from "@repo/org-archetypes";
import { refreshCouncilOfficers } from "./use-council-officers";
import { needsYouKeys } from "./needs-you";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import { KEPT_WHILE_OPEN } from "./warm-reads";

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

export const councilChaptersKey = (councilId: string | null) =>
  ["council-chapters", councilId] as const;
export const chapterAffiliationsKey = (chapterId: string | null) =>
  ["chapter-affiliations", chapterId] as const;

/** One step on a link, recorded whichever way it went (#8916). */
export async function recordCouncilLink<T>(
  side: CouncilLinkSide,
  action:
    "ask" | "invite" | "invite-email" | "cancel-email" | CouncilLinkDecision,
  step: () => Promise<T>,
): Promise<T> {
  try {
    const answer = await step();
    captureUiEvent("council-link", { side, action, ok: true });
    return answer;
  } catch (error) {
    captureUiEvent("council-link", { side, action, ok: false });
    throw error;
  }
}

// The council's side ------------------------------------------------------------

/** The read useCouncilChapters makes, for a screen that loads it ahead. */
export function councilChaptersQuery(
  client: FrappClient,
  councilId: string | null,
) {
  return queryOptions({
    queryKey: councilChaptersKey(councilId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/council/chapters", {
        signal,
      });
      if (error) throw error;
      return (data ?? []) as CouncilChapterRow[];
    },
    staleTime: 30_000,
    gcTime: KEPT_WHILE_OPEN,
  });
}

/** The council's chapters, newest first (any council member). */
export function useCouncilChapters(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  return useQuery({
    ...councilChaptersQuery(client, councilId),
    enabled: (options?.enabled ?? true) && !!councilId,
  });
}

/** What the council's events asked of one of its chapters this semester. */
export type CouncilChapterSemester =
  components["schemas"]["CouncilEventChapterDetailDto"]["semester"];

/** That, newest first (`council:calendar_manage`). */
export function useCouncilChapterSemester(
  chapterId: string,
  options?: { enabled?: boolean },
) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  return useQuery({
    queryKey: [...councilChaptersKey(councilId), "semester", chapterId],
    queryFn: async ({ signal }): Promise<CouncilChapterSemester> => {
      const { data, error } = await client.GET(
        "/v1/council/chapters/{chapterId}/semester",
        { params: { path: { chapterId } }, signal },
      );
      if (error) throw error;
      return data ?? [];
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
    mutationFn: (chapterId: string) =>
      recordCouncilLink("council", "invite", async () => {
        const { data, error } = await client.POST("/v1/council/chapters", {
          body: { chapter_id: chapterId },
        });
        if (error) throw error;
        return data as CouncilLink;
      }),
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: councilChaptersKey(councilId),
      }),
  });
}

/** The write alone, for a caller that refreshes its own reads. */
export function decideCouncilChapter(
  client: ReturnType<typeof useFrappClient>,
  input: { linkId: string; status: CouncilLinkDecision },
): Promise<CouncilLink> {
  return recordCouncilLink("council", input.status, async () => {
    const { data, error } = await client.PATCH(
      "/v1/council/chapters/{linkId}",
      {
        params: { path: { linkId: input.linkId } },
        body: { status: input.status },
      },
    );
    if (error) throw error;
    return data as CouncilLink;
  });
}

/** Accepts, declines, suspends, reinstates or removes a chapter. */
export function useDecideCouncilChapter() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const councilId = useActiveChapterId();
  return useMutation({
    mutationKey: ["council-chapters", "decide"],
    mutationFn: (input: { linkId: string; status: CouncilLinkDecision }) =>
      decideCouncilChapter(client, input),
    onSettled: () => {
      refreshCouncilOfficers(queryClient, "council", councilId);
      // Needs you lists the chapters asking to join.
      if (councilId) {
        void queryClient.invalidateQueries({
          queryKey: needsYouKeys.chapter(councilId),
        });
      }
      return queryClient.invalidateQueries({
        queryKey: councilChaptersKey(councilId),
      });
    },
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

/** Re-reads the chapter's links, and Needs you, which lists its invites. */
function useInvalidateChapterAffiliations() {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return () => {
    refreshCouncilOfficers(queryClient, "chapter", chapterId);
    if (chapterId) {
      void queryClient.invalidateQueries({
        queryKey: needsYouKeys.chapter(chapterId),
      });
    }
    return queryClient.invalidateQueries({
      queryKey: chapterAffiliationsKey(chapterId),
    });
  };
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
    mutationFn: (councilId: string) =>
      recordCouncilLink("chapter", "ask", async () => {
        const { data, error } = await client.POST(
          "/v1/chapter/affiliations/councils",
          { body: { council_id: councilId } },
        );
        if (error) throw error;
        return data as CouncilLink;
      }),
    onSettled: invalidate,
  });
}

/** The write alone, for a caller that refreshes its own reads. */
export function decideChapterCouncil(
  client: ReturnType<typeof useFrappClient>,
  input: { linkId: string; status: CouncilLinkDecision },
): Promise<CouncilLink> {
  return recordCouncilLink("chapter", input.status, async () => {
    const { data, error } = await client.PATCH(
      "/v1/chapter/affiliations/councils/{linkId}",
      {
        params: { path: { linkId: input.linkId } },
        body: { status: input.status },
      },
    );
    if (error) throw error;
    return data as CouncilLink;
  });
}

/** Accepts or declines a council's invitation, withdraws a request, or leaves. */
export function useDecideChapterCouncil() {
  const client = useFrappClient();
  const invalidate = useInvalidateChapterAffiliations();
  return useMutation({
    mutationKey: ["chapter-affiliations", "council-decide"],
    // A yes whose answer was lost would come back as "already answered".
    retry: false,
    mutationFn: (input: { linkId: string; status: CouncilLinkDecision }) =>
      decideChapterCouncil(client, input),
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
        code === AFFILIATION_NOT_FOUND_CODE ||
        code === AFFILIATION_SCHOOL_UNVERIFIED_CODE ||
        code === CHAPTER_ALREADY_ON_FRAPP_CODE) &&
      typeof message === "string" &&
      message.trim()
    ) {
      return message;
    }
  }
  return failureLine(error, fallback);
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
 * What each asked step sends, its question and its button:
 * suspend or remove a member, decline a request, cancel an invite. Every one
 * is the danger button of a confirm.
 */
export const COUNCIL_CHAPTER_ASKS: Readonly<
  Record<
    CouncilChapterAsk,
    {
      to: CouncilLinkDecision;
      title: (name: string) => string;
      confirm: string;
    }
  >
> = {
  suspend: {
    to: "suspended",
    title: COUNCIL_CHAPTERS_COPY.suspendTitle,
    confirm: COUNCIL_CHAPTERS_COPY.suspend,
  },
  remove: {
    to: "ended",
    title: COUNCIL_CHAPTERS_COPY.removeTitle,
    confirm: COUNCIL_CHAPTERS_COPY.remove,
  },
  decline: {
    to: "declined",
    title: COUNCIL_CHAPTERS_COPY.declineTitle,
    confirm: COUNCIL_CHAPTERS_COPY.decline,
  },
  cancel: {
    to: "ended",
    title: COUNCIL_CHAPTERS_COPY.cancelInviteTitle,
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

/** Each member step's words and symbol, and whether it destroys something. */
export const COUNCIL_MEMBER_STEP_WORDS: Readonly<
  Record<
    CouncilMemberStep,
    { label: string; icon: SymbolName; danger: boolean }
  >
> = {
  reinstate: {
    label: COUNCIL_CHAPTERS_COPY.reinstate,
    icon: "retry",
    danger: false,
  },
  suspend: {
    label: COUNCIL_CHAPTERS_COPY.suspend,
    icon: "block",
    danger: false,
  },
  remove: { label: COUNCIL_CHAPTERS_COPY.remove, icon: "close", danger: true },
};

/**
 * What the Chapters page draws for this viewer: requests, invites and Invite a
 * chapter are an officer's (`council:chapters_manage`)
 * in a council's space; a delegate sees the member chapters alone. `read` is
 * whether they may read the list at all (`hasCouncilChapters`): a council
 * member without it is told so, never left on a skeleton.
 */
export function councilChaptersView(input: {
  council: boolean;
  read: boolean;
  canManage: boolean;
  /** Whether Frapp has approved it: no chapter's officers show until then. */
  approved: boolean;
}): {
  read: boolean;
  requests: boolean;
  invited: boolean;
  invite: boolean;
  officers: boolean;
} {
  const officer = input.council && input.canManage;
  return {
    read: input.read,
    requests: officer,
    invited: officer,
    invite: officer,
    officers: officer && input.approved,
  };
}

/**
 * What a chapter's row says beside its name: "Suspended" for a suspended
 * member, else nothing. Its kind and its school are the council's own, so
 * the page's header says the school once and no row repeats either (#8570).
 */
export function councilChapterStanding(row: CouncilChapterRow): string | null {
  return row.link.status === "suspended"
    ? councilLinkLabel(row.link.status, row.link.proposed_by_side)
    : null;
}
