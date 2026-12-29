"use client";

import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { codeOf, type components } from "@repo/api-sdk";
import { formatDay } from "@repo/formatting";
import {
  CHAPTER_ALREADY_ON_FRAPP_CODE,
  COUNCIL_CHAPTERS_COPY as COPY,
  COUNCIL_INVITE_WORDS,
  COUNCIL_REQUEST_WORDS,
  isInviteEmail,
} from "@repo/validation";
import { optionMatchesSearch } from "./fuzzy-match";
import {
  affiliationErrorCopy,
  chapterListingLine,
  councilChaptersKey,
  recordCouncilLink,
  useCouncilInviteCandidates,
  type CouncilChapterRow,
  type InviteCandidate,
} from "./use-council-chapters";
import type { Tell } from "./use-failure-line";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { WAITING_COUNCIL_INVITES_KEY } from "./waiting-council-invites-key";

/**
 * Inviting a chapter that isn't on Frapp yet (#9071; `school-layer.md` § 2.4):
 * the council picks it from the directory and gives an officer's email. It
 * sits in Invite a chapter's one list and in the one Invited section with the
 * chapters already here, on web and the phone alike, and the officer finds it
 * on Find your chapter (`useWaitingCouncilInvites`).
 */

/** A chapter in the directory that nobody has set up. */
export type DirectoryChapter = components["schemas"]["DirectoryChapterDto"];
/** The council's invite to an officer of one. */
export type CouncilChapterInvite =
  components["schemas"]["CouncilChapterInviteDto"];

// The council's side ------------------------------------------------------------

/** The invites sent by email, newest first (`council:chapters_manage`). */
export function useCouncilChapterInvites(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  return useQuery({
    // Under the council's chapters, so a step on any of them refreshes it.
    queryKey: [...councilChaptersKey(councilId), "invites"],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/council/chapters/invites", {
        signal,
      });
      if (error) throw error;
      return data ?? [];
    },
    enabled: (options?.enabled ?? true) && !!councilId,
    staleTime: 30_000,
  });
}

/** The chapters the council can invite by email (`council:chapters_manage`). */
function useDirectoryInviteCandidates(options: { enabled: boolean }) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  return useQuery({
    queryKey: [...councilChaptersKey(councilId), "directory"],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET(
        "/v1/council/chapters/invites/candidates",
        { signal },
      );
      if (error) throw error;
      return data ?? [];
    },
    enabled: options.enabled && !!councilId,
    staleTime: 30_000,
  });
}

function useRefreshCouncilChapters() {
  const queryClient = useQueryClient();
  const councilId = useActiveChapterId();
  return () =>
    queryClient.invalidateQueries({ queryKey: councilChaptersKey(councilId) });
}

/** Invites a chapter by an officer's email, or moves its invite to another. */
function useInviteDirectoryChapter() {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["council-chapters", "invite-email"],
    // A try whose answer was lost may have gone through, and sent an email.
    retry: false,
    mutationFn: (body: { directory_id: string; email: string }) =>
      recordCouncilLink("council", "invite-email", async () => {
        const { data, error } = await client.POST(
          "/v1/council/chapters/invites",
          { body },
        );
        if (error) throw error;
        return data;
      }),
    onSettled: useRefreshCouncilChapters(),
  });
}

/** Cancels an invite sent by email. */
export function useCancelChapterInvite() {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["council-chapters", "cancel-email"],
    // A cancel whose answer was lost would come back as "not found".
    retry: false,
    mutationFn: (inviteId: string) =>
      recordCouncilLink("council", "cancel-email", async () => {
        const { error } = await client.DELETE(
          "/v1/council/chapters/invites/{inviteId}",
          { params: { path: { inviteId } } },
        );
        if (error) throw error;
      }),
    onSettled: useRefreshCouncilChapters(),
  });
}

/** One chapter in Invite a chapter's list. */
export type InviteOption = {
  /** Its place in the list: a chapter's id, or its directory row's. */
  value: string;
  chapter: Omit<DirectoryChapter, "directory_id">;
} & (
  | { onFrapp: true; candidate: InviteCandidate }
  | { onFrapp: false; listed: DirectoryChapter }
);

export type InviteOptionGroup = { heading: string; items: InviteOption[] };

/**
 * Invite a chapter's list for a search: the suggested chapters (the council
 * type's archetypes), the others at its school, then the ones not on Frapp
 * yet, and only the groups that hold one.
 */
export function inviteOptionGroups(
  candidates: readonly InviteCandidate[],
  listed: readonly DirectoryChapter[],
  query: string,
): InviteOptionGroup[] {
  const here = candidates.map((candidate): InviteOption => ({
    value: candidate.chapter.id,
    chapter: candidate.chapter,
    onFrapp: true,
    candidate,
  }));
  const offered = (option: InviteOption) =>
    option.onFrapp && option.candidate.offered;
  const groups: InviteOptionGroup[] = [
    { heading: COPY.offered, items: here.filter(offered) },
    { heading: COPY.others, items: here.filter((option) => !offered(option)) },
    {
      heading: COPY.notOnFrapp,
      items: listed.map((chapter) => ({
        value: chapter.directory_id,
        chapter,
        onFrapp: false,
        listed: chapter,
      })),
    },
  ];
  // The name and its listing line, as the phone's picker matches an option
  // by its label and its detail: one rule on both apps.
  return groups
    .map(({ heading, items }) => ({
      heading,
      items: items.filter(({ chapter }) =>
        optionMatchesSearch(
          {
            label: chapter.name,
            detail: chapterListingLine(chapter) || undefined,
          },
          query,
        ),
      ),
    }))
    .filter((group) => group.items.length > 0);
}

/**
 * Invite a chapter's list, read while it is open. `status` is what it says in
 * place of a list: loading, a failed read, or nobody to invite. Where only one
 * of the two reads failed, the other's chapters stand and `missing` says so.
 */
export function useInviteOptions(
  open: boolean,
  query: string,
): {
  status: string | null;
  groups: InviteOptionGroup[];
  missing: string | null;
} {
  const here = useCouncilInviteCandidates({ enabled: open });
  const listed = useDirectoryInviteCandidates({ enabled: open });
  if (here.isPending || listed.isPending) {
    return { status: COPY.candidatesLoading, groups: [], missing: null };
  }
  const candidates = here.data ?? [];
  const directory = listed.data ?? [];
  const failed = !here.data || !listed.data;
  if (candidates.length + directory.length === 0) {
    return {
      status: failed ? COPY.candidatesFailed : COPY.noCandidates,
      groups: [],
      missing: null,
    };
  }
  return {
    status: null,
    groups: inviteOptionGroups(candidates, directory, query),
    missing: failed ? COPY.candidatesMissing : null,
  };
}

/** A row of the Invited section: a chapter on Frapp, or an officer's email. */
export type InvitedChapter =
  | { kind: "link"; id: string; row: CouncilChapterRow }
  | { kind: "email"; id: string; invite: CouncilChapterInvite };

/** Every invite still out, the newest first. */
export function invitedChapters(
  links: readonly CouncilChapterRow[],
  invites: readonly CouncilChapterInvite[],
): InvitedChapter[] {
  const rows: { at: string; row: InvitedChapter }[] = [
    ...links.map((row) => ({
      at: row.link.created_at,
      row: { kind: "link" as const, id: row.link.id, row },
    })),
    ...invites.map((invite) => ({
      at: invite.created_at,
      row: { kind: "email" as const, id: invite.id, invite },
    })),
  ];
  return rows
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .map(({ row }) => row);
}

/** "Invited December 24". */
export function chapterInviteDay(
  invite: Pick<CouncilChapterInvite, "created_at">,
  now: Date = new Date(),
): string | null {
  const day = formatDay(invite.created_at, now);
  return day && COUNCIL_INVITE_WORDS.invited(day, null);
}

/** "Asked December 26", on a chapter's request to join. */
export function chapterAskedDay(
  link: { created_at: string },
  now: Date = new Date(),
): string | null {
  const day = formatDay(link.created_at, now);
  return day && COUNCIL_REQUEST_WORDS.asked(day);
}

/** An officer's email being typed, for one chapter. */
export type ChapterEmailForm = {
  /** The chapter it is for; null while closed. */
  chapter: Pick<DirectoryChapter, "directory_id" | "name"> | null;
  title: string;
  email: string;
  setEmail: (email: string) => void;
  /** Whether closing would lose something typed. */
  changed: boolean;
  /** Why the button waits: no address yet, or the one it already went to. */
  unmet: string | null;
  pending: boolean;
  open: (
    chapter: Pick<DirectoryChapter, "directory_id" | "name">,
    email?: string | null,
  ) => void;
  close: () => void;
  send: () => void;
};

/**
 * Asking for the officer's email, and sending the invite there. A failed send
 * keeps the form and what was typed; a chapter somebody set up in the
 * meantime closes it, because its ordinary invite is in the list now.
 */
export function useChapterEmailForm({
  held,
  tell,
}: {
  /** Pending approval: its invites wait to go out (`councilPending`). */
  held: boolean;
  tell: Tell;
}): ChapterEmailForm {
  const [draft, setDraft] = useState<{
    chapter: Pick<DirectoryChapter, "directory_id" | "name">;
    was: string;
    email: string;
  } | null>(null);
  const { mutateAsync, isPending } = useInviteDirectoryChapter();
  const typed = draft?.email.trim() ?? "";
  const changed = draft !== null && typed !== draft.was;
  const unmet = !isInviteEmail(typed)
    ? COPY.emailNeeded
    : changed
      ? null
      : COPY.emailUnchanged;

  const close = useCallback(() => setDraft(null), []);
  const send = async () => {
    if (!draft || unmet || isPending) return;
    // Only the form this was sent from: another may be up by the answer.
    const sent = draft.chapter;
    const finish = () =>
      setDraft((now) => (now?.chapter === sent ? null : now));
    try {
      await mutateAsync({
        directory_id: draft.chapter.directory_id,
        email: typed,
      });
      finish();
      tell(held ? COPY.inviteHeld : COPY.inviteSent);
    } catch (error) {
      if (codeOf(error) === CHAPTER_ALREADY_ON_FRAPP_CODE) finish();
      tell(affiliationErrorCopy(error, COPY.inviteFailed), "failed");
    }
  };

  return {
    chapter: draft?.chapter ?? null,
    title: draft ? COPY.inviteTitle(draft.chapter.name) : "",
    email: draft?.email ?? "",
    setEmail: (email) => setDraft((now) => now && { ...now, email }),
    changed,
    unmet,
    pending: isPending,
    open: (chapter, email) =>
      setDraft({ chapter, was: email ?? "", email: email ?? "" }),
    close,
    send: () => void send(),
  };
}

// The officer's side ------------------------------------------------------------

/**
 * The councils that invited this person's chapter, before it is on Frapp.
 * Keyed by the account and not retried, as `usePendingInvites` is.
 */
export function useWaitingCouncilInvites(userId: string | null) {
  const client = useFrappClient();
  return useQuery({
    queryKey: [...WAITING_COUNCIL_INVITES_KEY, userId],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/council-invites/mine", {
        signal,
      });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!userId,
    retry: false,
    staleTime: 30_000,
  });
}
