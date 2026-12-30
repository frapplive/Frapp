"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from "react";
import {
  useQuery,
  useMutation,
  useQueryClient,
  queryOptions,
} from "@tanstack/react-query";
import { statusOf, type components } from "@repo/api-sdk";
import {
  nicknamesOf,
  roleColorOrNull,
  SYSTEM_SENDER_ID,
  type MemberDismissalKey,
} from "@repo/validation";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import {
  onePerPerson,
  useConversationPeople,
  type SharedPerson,
} from "./conversation-people";
import { accessibleChaptersQuery } from "./use-chapters";
import { invalidatePointReads } from "./use-points";
import { forgetGoneQueries, memberOwnQuery } from "./gone-record";
import {
  displayNameOrNull,
  memberFallbackLabel,
  resolveDisplayName,
  type DisplayNameMap,
} from "./display-names";
import {
  myPermissionsQueryKey,
  PROFILE_QUERY_FILTERS,
  useViewerUserId,
} from "./use-user";
import { type MemberAvatarTint } from "./member-avatar-color";
import { useMemberAvatarPaint } from "./member-avatar-paint";
import { memberTitle } from "./dm-search";
import { KEPT_WHILE_OPEN } from "./warm-reads";

/**
 * One member row as `GET /v1/members` and `GET /v1/members/search` serve it.
 *
 * An alias over the generated contract type rather than a hand-written shape,
 * because a restatement is a second answer to a question the contract already
 * answers. The two ways it went wrong here are worth keeping, because they are
 * different: six of the seven copies were *weaker* — `user_id` optional,
 * `display_name` nullable, where the DTO has both required and `display_name`
 * non-nullable — while the seventh matched the DTO field for field and had
 * simply *drifted*, transcribing fourteen of its fifteen required fields and
 * missing `custom_role_ids` (added after the copy was written). A narrowness
 * check would not have caught the second. Read the shape from
 * `apps/api/openapi.json`, which `check:api-contract` keeps honest.
 *
 * **Prefer {@link useChapterRoster} when a surface needs only a name or an
 * avatar.** This type is the *full* profile — email, bio, graduation year, city
 * and company — so taking it widens what a display-only screen can reach
 * (#1000, #986). Several consumers of this alias read `user_id` and
 * `display_name` and nothing else; their narrow local types used to say so, and
 * this one does not.
 *
 * `custom_fields` is on the DTO but present only on single-member reads — and
 * already filtered there to the fields the requesting viewer may see, server
 * side (`MemberService.findProfileById`). A list row never carries it.
 */
export type MemberProfile = components["schemas"]["MemberProfileDto"];

/** The read useMembers makes, for a screen that loads it ahead (#7605). */
export function membersQuery(client: FrappClient, chapterId: string | null) {
  return queryOptions({
    queryKey: ["members", chapterId],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/members", { signal });
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
    gcTime: KEPT_WHILE_OPEN,
  });
}

export function useMembers(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    ...membersQuery(client, chapterId),
    enabled: (options?.enabled ?? true) && !!chapterId,
  });
}

/**
 * The key {@link useChapterRoster} reads; web's shell cache and the phone's
 * kept shell rows keep its answer.
 */
export function rosterQueryKey(chapterId: string | null | undefined) {
  return ["members", chapterId, "roster"] as const;
}

/**
 * The roster this device last saw for the signed-in member's chapter, offered
 * by a client that keeps one (web's shell cache, #5049; the phone's kept shell
 * rows, #6061), or null. Names and
 * photos only, for drawing while the live roster is out; never written into
 * the query cache.
 */
type RosterRow = components["schemas"]["MemberRosterEntryDto"];
/** A roster row as a device may have kept it: one saved before nicknames (#8231) has none. */
type KeptRosterRow = Omit<RosterRow, "nickname"> & { nickname?: string | null };

const CachedRosterContext = createContext<readonly KeptRosterRow[] | null>(
  null,
);

/** Offers a kept roster to {@link useMemberDisplayNames}. */
export const CachedRosterProvider = CachedRosterContext.Provider;

/** The read useChapterRoster makes, for a screen that loads it ahead (#7605). */
export function chapterRosterQuery(
  client: FrappClient,
  chapterId: string | null,
) {
  return queryOptions({
    queryKey: rosterQueryKey(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/members/roster", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
  });
}

/**
 * The chapter roster projected to display fields only — `GET /v1/members/roster`.
 *
 * Prefer this over {@link useMembers} whenever the surface only needs a name or
 * an avatar. `useMembers` returns the full profile, including every member's
 * email, bio, graduation year, city and company, which a display concern has no
 * business putting on a device (#1000, #986).
 *
 * Keyed under `["members", chapterId, …]` so the existing member mutations,
 * which invalidate `["members", chapterId]`, prefix-match it — removing a member
 * drops them from the roster with no extra wiring.
 */
export function useChapterRoster(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    ...chapterRosterQuery(client, chapterId),
    enabled: !!chapterId && (options?.enabled ?? true),
  });
}

/**
 * Who can be named where this is drawn: the chapter's roster, or inside a
 * conversation between chapters (`ConversationPeopleProvider`) the people of
 * that conversation, who are on no roster together.
 */
interface NamedPeople {
  rows: readonly KeptRosterRow[] | undefined;
  /** What this device last saw, for while the first read is out. */
  kept: readonly KeptRosterRow[] | null;
  /** One key per set of people, for {@link useRosterCatchUp}'s memory. */
  of: string | null;
  isPending: boolean;
  isError: boolean;
  isFetching: boolean;
  fetchStatus: "fetching" | "paused" | "idle";
  errorUpdateCount: number;
  refetch: () => Promise<unknown>;
  /** The read as the cache holds it at this moment, not as last drawn. */
  now: () => {
    rows: readonly KeptRosterRow[];
    fetchStatus: "fetching" | "paused" | "idle";
    dataUpdatedAt: number;
    dataUpdateCount: number;
  } | null;
}

function useChapterPeople(): NamedPeople {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const kept = useContext(CachedRosterContext);
  const query = useChapterRoster();
  const now = useCallback(() => {
    const state = queryClient.getQueryState<readonly KeptRosterRow[]>(
      rosterQueryKey(chapterId),
    );
    return state?.data ? { ...state, rows: state.data } : null;
  }, [queryClient, chapterId]);
  return {
    rows: query.data,
    kept,
    of: chapterId,
    isPending: query.isPending,
    isError: query.isError,
    isFetching: query.isFetching,
    fetchStatus: query.fetchStatus,
    errorUpdateCount: query.errorUpdateCount,
    refetch: query.refetch,
    now,
  };
}

/** Real names only: a nickname and a role's color are their own chapter's. */
function asRosterRow(person: SharedPerson): RosterRow {
  return {
    user_id: person.user_id,
    display_name: person.name,
    nickname: null,
    avatar_url: person.avatar_url,
    role_color: null,
    title: person.title,
  };
}

function usePeopleHere(): NamedPeople {
  const queryClient = useQueryClient();
  const chapter = useChapterPeople();
  const here = useConversationPeople();
  const people = here?.people;
  const rows = useMemo(() => people?.map(asRosterRow), [people]);
  const queryKey = here?.queryKey;
  const now = useCallback(() => {
    const state =
      queryKey &&
      queryClient.getQueryState<{ people: SharedPerson[] }>(queryKey);
    return state?.data
      ? { ...state, rows: onePerPerson(state.data.people).map(asRosterRow) }
      : null;
  }, [queryClient, queryKey]);
  if (!here) return chapter;
  return {
    ...here.read,
    rows,
    kept: null,
    of: `between:${here.channelId}`,
    now,
  };
}

/** What the roster query held when an id was asked for: which read it was. */
type RosterRead = { updatedAt: number; count: number };

/**
 * The ids each set of people has been re-read for, and the read it held
 * then. Shared by every surface for the life of the app, so one id costs one
 * re-read however many screens name it or however often they remount.
 */
const rosterCatchUpAsked = new Map<string, Map<string, RosterRead>>();

/** Clears {@link useRosterCatchUp}'s memory, for specs. */
export function resetRosterCatchUpForTests(): void {
  rosterCatchUpAsked.clear();
}

/**
 * Re-reads the roster when a surface is about to name a member it doesn't
 * hold, such as someone who joined after the roster loaded and is now typing
 * or posting (#4493, Paul, 2026-11-12). The roster is otherwise only re-read
 * once it is a minute stale *and* something remounts or refocuses, so a new
 * joiner read as `Member 2f4a1c` in the timeline and went unnamed on the
 * typing row for that long, which during the beta's onboarding is most of
 * their first conversation.
 *
 * Inside a conversation between chapters it is that conversation's people
 * that are read again: someone given a job there since they were read.
 *
 * Pass the surface's typists and the rows it draws. Once a re-read lands, an
 * id it didn't bring is never asked for again in that chapter, so a member
 * who really is gone (a removed member's old messages, an imported author)
 * costs one read, not one per message, screen or visit. A re-read that never
 * landed (it failed, or was cancelled) is tried again at the surface's next
 * change (a new message or typist), never in a loop against a failing API. A
 * change that arrives while a read is under way waits for it to settle. The
 * system sender is never looked up.
 */
export function useRosterCatchUp(
  typists: readonly string[],
  rows: readonly { sender_id?: string | null }[] = [],
): void {
  const { rows: data, of, fetchStatus, refetch, now } = usePeopleHere();
  // A string, so a fresh array of the same ids each render reruns nothing.
  const wanted = useMemo(
    () =>
      [
        ...new Set(
          [...typists, ...rows.map((row) => row.sender_id)].filter(
            (id): id is string => !!id && id !== SYSTEM_SENDER_ID,
          ),
        ),
      ]
        .sort()
        .join(","),
    [typists, rows],
  );
  // Another message from the same people changes only how many rows there are.
  const change = `${rows.length}:${wanted}`;
  const triedAt = useRef<string | null>(null);

  useEffect(() => {
    if (!of || !data || !wanted) return;
    // Read live: another surface may have started a read in this same commit.
    const roster = now();
    if (!roster || roster.fetchStatus !== "idle") return;
    const changed = triedAt.current !== change;
    triedAt.current = change;
    let asked = rosterCatchUpAsked.get(of);
    if (!asked) {
      asked = new Map();
      rosterCatchUpAsked.set(of, asked);
    }
    const read = {
      updatedAt: roster.dataUpdatedAt,
      count: roster.dataUpdateCount,
    };
    const known = new Set(roster.rows.map((row) => row.user_id));
    const missing = wanted.split(",").filter((id) => {
      if (known.has(id)) return false;
      const before = asked.get(id);
      if (!before) return true;
      const landed =
        before.updatedAt !== read.updatedAt || before.count !== read.count;
      return !landed && changed;
    });
    if (missing.length === 0) return;
    for (const id of missing) asked.set(id, read);
    void refetch();
  }, [of, data, fetchStatus, now, refetch, wanted, change]);
}

export interface MemberDisplayNames {
  /** `users.id` → `display_name`, for callers that resolve several ids at once. */
  byId: DisplayNameMap;
  /** Single-id resolver; `null` when unresolved so the caller picks its copy. */
  nameFor: (userId: string) => string | null;
  /**
   * The name chat shows for a member (#8231): their nickname in this chapter
   * when they set one and the chapter shows them, else {@link nameFor}. Only
   * chat's own surfaces read it (a row's author, the typing row, the mention
   * picker); lists and records keep the real name.
   */
  chatNameFor: (userId: string) => string | null;
  /** Their nickname in this chapter, or `null` (none, or the chapter shows none). */
  nicknameFor: (userId: string) => string | null;
  /**
   * The typing row's name for a member (#4493, for `typingLine`): their
   * name, or `Member 2f4a1c` when the roster holds them with no name set or
   * no roster read has landed, as the timeline names them then. `null` only
   * while a loaded roster doesn't hold them yet, so the line waits a moment
   * for {@link useRosterCatchUp} rather than saying "Someone".
   */
  typistLabelFor: (userId: string) => string | null;
  /**
   * The member's photo as a renderable (signed) URL, or `null` for initials.
   * Same roster read as `nameFor`, so a chat row needs no second request.
   */
  avatarFor: (userId: string) => string | null;
  /**
   * The color of the member's highest-ranked colored role, or `null` for the
   * plain foreground (#3485, #5784). Chat paints a sender's name in it. Same
   * roster read again, and re-checked with `roleColorOrNull` here so a client
   * never paints a value the contrast rule did not pass.
   */
  roleColorFor: (userId: string) => string | null;
  /**
   * The member's title, their highest-ranked office's name ("Treasurer"),
   * or `null` for none. Same roster read again.
   */
  titleFor: (userId: string) => string | null;
  /**
   * The paint for the member's initials avatar when they have no photo
   * (#3860): their {@link roleColorFor} color when their role colors their
   * name, so avatar and name match, otherwise their stable hashed hue.
   */
  avatarTintFor: (userId: string) => MemberAvatarTint;
  /**
   * True until the first roster read settles — and, because the read is
   * `enabled: !!chapterId`, true forever while there is no active chapter. A
   * surface that blocks rendering on this never renders for a chapterless
   * visitor; prefer degrading to {@link memberFallbackLabel} over waiting.
   */
  isPending: boolean;
  /**
   * No roster has landed yet and the first read is still under way: fetching,
   * or paused offline with nothing cached (`spec/ui/design-system/README.md`
   * §4 gates a loading state on `isLoading` or a paused fetch). Unlike
   * {@link isPending} it goes false, and stays false through later retries,
   * once the read has failed, and it is never true for a disabled read (no
   * active chapter). So a row that draws a name placeholder on it falls back
   * to {@link memberFallbackLabel} then, rather than holding a skeleton
   * forever or flashing one on each retry (#6127).
   */
  rosterLoading: boolean;
  isError: boolean;
  /**
   * Whether a roster read has ever landed. TanStack keeps the last good data
   * through a failed refetch, so `isError` with `hasData` means stale names
   * that still draw, and a surface should keep them rather than swap in an
   * error (#3536).
   */
  hasData: boolean;
  /** A read is in flight, the first or a retry, for a Retry control's busy state. */
  isFetching: boolean;
  /** Re-runs the roster read, so a caller's retry control can recover names. */
  refetch: () => void;
}

/**
 * Resolve `users.id` to a display name from one cached roster fetch.
 *
 * This is how the chat surface names message authors and DM rows. Both halves
 * are returned on purpose: `nameFor` is what a render path wants (one stable
 * callback, no per-row object churn), while `byId` is what
 * `directChannelDisplayName` wants, since it resolves a channel's whole
 * `member_ids` list.
 *
 * Inside a conversation between chapters it names that conversation's people.
 */
export function useMemberDisplayNames(): MemberDisplayNames {
  return useNamesOf(usePeopleHere());
}

/**
 * The chapter's own names, wherever this is drawn: for something from
 * elsewhere shown inside a conversation between chapters, as a search's hits
 * can be.
 */
export function useChapterDisplayNames(): MemberDisplayNames {
  return useNamesOf(useChapterPeople());
}

function useNamesOf(query: NamedPeople): MemberDisplayNames {
  // No roster has landed and the first read is under way: fetching, or
  // paused offline (the phone's `offlineFirst` reads pause a retry while
  // offline, which `isLoading` misses). `errorUpdateCount`, not `isError`: a
  // refetch of a read with no data puts it back to `pending`, so `isError`
  // drops for every retry.
  const rosterLoading =
    query.rows === undefined &&
    query.errorUpdateCount === 0 &&
    (query.isFetching || query.fetchStatus === "paused");
  // While the live roster is out, the names this device last saw (#5049,
  // #6061): a revisit or a cold launch names people at once instead of
  // "Member 2f4a1c", offline included. A failed or finished read never falls
  // back to it.
  const rows: readonly KeptRosterRow[] | undefined =
    query.rows ?? (rosterLoading && query.kept ? query.kept : undefined);

  // No `unknown`-parsing here, unlike the channel selectors: this route ships a
  // response DTO, so the SDK gives the rows a real type.
  const byId = useMemo<DisplayNameMap>(
    () =>
      Object.fromEntries(
        (rows ?? []).map((row) => [row.user_id, row.display_name]),
      ),
    [rows],
  );

  const nameFor = useCallback(
    (userId: string) => resolveDisplayName(byId, userId),
    [byId],
  );

  // Rows kept from before nicknames (#8231) carry none.
  const nicknameById = useMemo(() => nicknamesOf(rows ?? []), [rows]);
  const nicknameFor = useCallback(
    (userId: string) => nicknameById.get(userId) ?? null,
    [nicknameById],
  );
  const chatNameFor = useCallback(
    (userId: string) =>
      nicknameById.get(userId) ?? resolveDisplayName(byId, userId),
    [nicknameById, byId],
  );

  const rosterLanded = query.rows !== undefined;
  const typistLabelFor = useCallback(
    (userId: string) => {
      const name = chatNameFor(userId);
      if (name) return name;
      if (rosterLanded && !(userId in byId)) return null;
      return memberFallbackLabel(userId);
    },
    [chatNameFor, byId, rosterLanded],
  );

  const avatarById = useMemo(
    () =>
      new Map((rows ?? []).map((row) => [row.user_id, row.avatar_url ?? null])),
    [rows],
  );
  const avatarFor = useCallback(
    (userId: string) => avatarById.get(userId) ?? null,
    [avatarById],
  );

  const roleColorById = useMemo(
    () =>
      new Map(
        (rows ?? []).map((row) => [
          row.user_id,
          roleColorOrNull(row.role_color),
        ]),
      ),
    [rows],
  );
  const roleColorFor = useCallback(
    (userId: string) => roleColorById.get(userId) ?? null,
    [roleColorById],
  );

  const titleById = useMemo(
    () => new Map((rows ?? []).map((row) => [row.user_id, memberTitle(row)])),
    [rows],
  );
  const titleFor = useCallback(
    (userId: string) => titleById.get(userId) ?? null,
    [titleById],
  );

  // The tint is the mounted tree's own paint (`MemberAvatarPaintContext`):
  // this package says whose face it is, never what a face looks like.
  const paintAvatar = useMemberAvatarPaint();
  const avatarTintFor = useCallback(
    (userId: string) => paintAvatar(userId, roleColorById.get(userId)),
    [paintAvatar, roleColorById],
  );

  // Keyed on `query.refetch`, which TanStack keeps stable, rather than on
  // `query` — the observer hands back a fresh result object every render, so
  // depending on it would make this callback a new identity each time and defeat
  // memoization in any consumer that lists it as a dependency.
  const { refetch: runRefetch } = query;
  const refetch = useCallback(() => {
    void runRefetch();
  }, [runRefetch]);

  return {
    byId,
    nameFor,
    chatNameFor,
    nicknameFor,
    typistLabelFor,
    avatarFor,
    roleColorFor,
    titleFor,
    avatarTintFor,
    isPending: query.isPending,
    rosterLoading,
    isError: query.isError,
    hasData: query.rows !== undefined,
    isFetching: query.isFetching,
    refetch,
  };
}

/** Who the app holds as in the chapter, as it is at the moment it is asked. */
export interface HeldRoster {
  /** What they are known by: null with no name set, undefined for somebody it doesn't hold. */
  nameOf: (userId: string) => string | null | undefined;
  /** When it was read: null while it is, and with only what the device kept. */
  readAt: () => number | null;
}

/**
 * The roster itself, for the check that no stand-in is drawn for somebody the
 * app can name (`chat-checks.ts`). Asked through what drew the name, it could
 * only agree. Never for drawing: nothing redraws when it changes.
 */
export function useHeldRoster(): HeldRoster {
  const { now, kept } = usePeopleHere();
  return useMemo(
    () => ({
      nameOf: (userId) => {
        const rows = now()?.rows ?? kept;
        const row = rows?.find((each) => each.user_id === userId);
        return (
          row &&
          (displayNameOrNull(row.nickname) ??
            displayNameOrNull(row.display_name))
        );
      },
      readAt: () => {
        const roster = now();
        return roster?.fetchStatus === "idle" ? roster.dataUpdatedAt : null;
      },
    }),
    [now, kept],
  );
}

/**
 * One member's full profile, by their `users.id` — the id chat carries on a
 * message's sender and its mentions — and the one profile read both clients'
 * member sheets use (web's since #3726, which retired the by-membership-id
 * hook). It also hands back the membership `id` a role edit needs. Keyed under
 * `["members", chapterId, …]` so a role edit's invalidation reaches it.
 */
export function useMemberByUserId(userId: string) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: ["members", chapterId, "by-user", userId],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/members/by-user/{userId}", {
        signal,
        params: { path: { userId } },
      });
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
    enabled: !!chapterId && !!userId,
  });
}

export function useMemberSearch(query: string) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: ["members", chapterId, "search", query],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/members/search", {
        signal,
        params: { query: { q: query } },
      });
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
    enabled: !!chapterId && !!query,
  });
}

export function useUpdateMemberRoles() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["members", "update-member-roles"],
    mutationFn: async ({
      id,
      role_ids,
    }: {
      id: string;
      role_ids: string[];
    }) => {
      const { data, error } = await client.PATCH("/v1/members/{id}/roles", {
        params: { path: { id } },
        body: { role_ids },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["members", chapterId] });
      // Granting or revoking the Alumni role moves a member between the
      // directory's two tabs (#2484): Actives filters `GET /v1/members` on
      // `is_alumni`, Alumni is `GET /v1/alumni`. Refetching only the first
      // would drop a newly graduated member from Actives while the cached
      // Alumni list still lacks them, so for up to a minute they'd be on
      // neither tab.
      queryClient.invalidateQueries({ queryKey: ["alumni", chapterId] });
      // An officer editing their own roles can change what they may do, so
      // their permission list is re-read rather than kept for its stale time.
      queryClient.invalidateQueries({
        queryKey: myPermissionsQueryKey(chapterId),
      });
    },
    onError: (error) => {
      // 409: the member's roles moved while this save was out, such as a
      // role deleted mid-save (#4830). The editor's copy of the member and
      // the chapter's roles are stale, so both are read again; a save from
      // them would resend what the server just refused.
      if (statusOf(error) !== 409) return;
      queryClient.invalidateQueries({ queryKey: ["members", chapterId] });
      queryClient.invalidateQueries({ queryKey: ["roles", chapterId] });
    },
  });
}

export type GiveRoleResult = components["schemas"]["GiveRoleResultDto"];

/**
 * Give one role to several members at once (`POST /v1/members/give-role`,
 * the Directory's bulk mode, R8Bulk). Each member is saved on its own, so the
 * answer is one result per member, in the order asked: `given`,
 * `already_held`, `refused` (with the reason a single save would have
 * given) or `failed`. A partly refused batch still resolves; the caller
 * reads the results.
 *
 * Both directory tabs are re-read however it ends, as `useUpdateMemberRoles`
 * does: a member given Alumni moves tabs, and a refusal or a 409 usually
 * means the cached rows are stale (roles moved, a member was removed), so a
 * retry mustn't be built from them (#4830). The viewer's permissions are
 * re-read when someone was given it, in case it was the viewer, and the
 * chapter's roles on an error, which a role deleted meanwhile answers.
 */
export function useGiveRole() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["members", "give-role"],
    mutationFn: async (body: {
      role_id: string;
      member_ids: string[];
    }): Promise<GiveRoleResult[]> => {
      const { data, error } = await client.POST("/v1/members/give-role", {
        body,
      });
      if (error) throw error;
      return data.results;
    },
    onSettled: (results, error) => {
      queryClient.invalidateQueries({ queryKey: ["members", chapterId] });
      queryClient.invalidateQueries({ queryKey: ["alumni", chapterId] });
      if (results?.some((result) => result.outcome === "given")) {
        queryClient.invalidateQueries({
          queryKey: myPermissionsQueryKey(chapterId),
        });
      }
      if (error) {
        queryClient.invalidateQueries({ queryKey: ["roles", chapterId] });
      }
    },
  });
}

/**
 * An officer fixes another member's name or graduation year (#4367,
 * `PATCH /v1/members/{id}/profile`). Offer it only where the profile read says
 * `viewer_can_edit_profile`: the API also refuses your own profile, anyone
 * ranked above you (a peer at your rank is in reach since #5900), and a
 * member who is in another chapter too.
 *
 * The name shows wherever the member does (the directory, chat's author
 * labels through the roster, the alumni list), so this
 * refetches the same reads a member's own profile edit does.
 */
export function useCorrectMemberProfile() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["members", "correct-member-profile"],
    mutationFn: async ({
      id,
      ...body
    }: {
      id: string;
      display_name?: string;
      graduation_year?: number | null;
    }) => {
      const { data, error } = await client.PATCH("/v1/members/{id}/profile", {
        params: { path: { id } },
        body,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () =>
      Promise.all(
        PROFILE_QUERY_FILTERS.filter(
          // `["user", "me"]` is the viewer's own row, which this never touches.
          (filters) => filters.queryKey?.[0] !== "user",
        ).map((filters) => queryClient.invalidateQueries(filters)),
      ),
  });
}

export function useRemoveMember() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["members", "remove-member"],
    mutationFn: async (id: string) => {
      const { data, error } = await client.DELETE("/v1/members/{id}", {
        params: { path: { id } },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (_data, id) => {
      // The removed member's own profile read is still mounted while its
      // sheet or screen closes; re-reading it was a 404 (#5936).
      const own = memberOwnQuery(id);
      forgetGoneQueries(queryClient, own);
      queryClient.invalidateQueries({
        queryKey: ["members", chapterId],
        predicate: (query) => !own(query),
      });
      // A removed alumnus is gone from the Alumni tab too.
      queryClient.invalidateQueries({ queryKey: ["alumni", chapterId] });
      // The removed member drops off the leaderboard.
      void invalidatePointReads(queryClient);
    },
  });
}

export function useUpdateOnboarding() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["members", "update-onboarding"],
    mutationFn: async (body: { has_completed_onboarding: boolean }) => {
      const { data, error } = await client.PATCH("/v1/members/me/onboarding", {
        body,
      });
      if (error) throw error;
      return data;
    },
    // Returned, so `mutateAsync` resolves once both are fresh: the phone's
    // and web's welcome gates (#5627) read this flag off
    // `GET /v1/chapters`, and a standing cache would send a member who just
    // finished straight back.
    // The member's own row too: finishing can lock their name (#5801,
    // `display_name_locked`), so Profile must not keep offering an edit the
    // API now refuses.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["members", chapterId] }),
        queryClient.invalidateQueries({ queryKey: ["chapters"] }),
        queryClient.invalidateQueries({
          queryKey: ["user", "me"],
          exact: true,
        }),
      ]),
  });
}

/**
 * Dismiss one ops-module setup nudge for the caller in the active chapter
 * (#492).
 *
 * Invalidates `["chapters"]` for the same reason `useUpdateOnboarding` does:
 * the dismissed set is read off the membership summary from `GET /v1/chapters`,
 * so leaving that cache standing would re-show the card the member just closed.
 * Not scoped to the active chapter id — the summary list is one cache entry
 * covering every membership, and the dismissal changed a row inside it.
 *
 * **`scope` is load-bearing, not decoration.** The server appends to
 * `members.dismissed_ops_nudges` read-modify-write, and dismissing one nudge
 * falls the next one through immediately — a fresh dismiss control lands under
 * the cursor in the same spot. Without a shared scope those two writes overlap,
 * each reads the pre-write array, and the later one erases the earlier key.
 * A shared scope id makes TanStack run them in series instead, so the second
 * read sees the first write.
 *
 * Chosen over disabling the control while `isPending`. `query-provider.tsx`
 * retries a transient failure twice with `min(1000 * 2 ** attempt, 10_000)`,
 * so a disabled control would grey out the *successor* card — a different
 * nudge the member has not acted on — for ~3s of backoff across three
 * attempts, plus however
 * long each request itself takes. `scope` costs that nothing: the second write
 * simply queues, and its control stays pressable throughout.
 *
 * That reasoning originally leaned on offline pausing *indefinitely*, which is
 * no longer true: #1754 set `networkMode: "always"` so an offline mutation now
 * runs its retries and rejects in ~3s rather than parking until reconnect. The
 * conclusion survives its premise — a needlessly inert control is still worse
 * than a queued write — but the "forever" case is gone, so it is not claimed
 * here.
 *
 * So an offline dismissal **fails** instead of resuming on reconnect, and
 * `onError` puts the card back. It undoes this one key rather than restoring a
 * snapshot, because a second dismissal may already be marked behind it.
 */
export function useDismissOpsNudge() {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  const mark = (moduleKey: MemberDismissalKey, dismissed: boolean) =>
    queryClient.setQueryData(accessibleChaptersQuery(client).queryKey, (list) =>
      list?.map((row) => {
        if (row.chapter_id !== chapterId) return row;
        const others = (row.dismissed_ops_nudges ?? []).filter(
          (key) => key !== moduleKey,
        );
        return {
          ...row,
          dismissed_ops_nudges: dismissed ? [...others, moduleKey] : others,
        };
      }),
    );
  return useMutation({
    mutationKey: ["members", "dismiss-ops-nudge"],
    scope: { id: "ops-nudge-dismiss" },
    mutationFn: async ({
      module_key,
      dismissed = true,
    }: {
      module_key: MemberDismissalKey;
      /** `false` brings the card back (the setup checklist's Undo, #6563). */
      dismissed?: boolean;
    }) => {
      const { data, error } = await client.PATCH(
        "/v1/members/me/ops-nudges/dismiss",
        { body: { module_key, dismissed } },
      );
      if (error) throw error;
      return data;
    },
    // Gone (or back) on the press; the list read after it settles is the truth.
    onMutate: async ({ module_key, dismissed = true }) => {
      const { queryKey } = accessibleChaptersQuery(client);
      const list = queryClient.getQueryData(queryKey);
      if (!list) return undefined;
      const was =
        list
          .find((row) => row.chapter_id === chapterId)
          ?.dismissed_ops_nudges?.includes(module_key) ?? false;
      // A list read already on its way would answer from before the save.
      await queryClient.cancelQueries({ queryKey });
      mark(module_key, dismissed);
      return { was };
    },
    onError: (_error, { module_key }, context) => {
      if (context) mark(module_key, context.was);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["chapters"] });
    },
  });
}

/**
 * The viewer's own initials paint (#3860): the color the chapter sees on them,
 * for the surfaces that draw the viewer's own avatar. `null` until the
 * viewer's id is known.
 */
export function useOwnAvatarTint(): MemberAvatarTint | null {
  const viewerId = useViewerUserId();
  const { avatarTintFor } = useMemberDisplayNames();
  return viewerId ? avatarTintFor(viewerId) : null;
}
