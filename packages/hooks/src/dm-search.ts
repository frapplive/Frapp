/**
 * People search in Direct messages (#4668, asked by Shawn 2026-11-12): what a
 * name typed into web's Direct messages search or the phone's Messages search
 * finds. Both run these rules (`searchDirectMessages`).
 *
 * New message in the new look (#6450) picks several people into "To", so it
 * has rules of its own, `searchNewMessage` below: it offers a member the
 * viewer already has a conversation with, since they can join a group. The
 * two share who may be messaged, how a name matches and the order of a
 * result.
 *
 * Two kinds of result, in this order, the way iMessage's and Instagram's
 * new-message search, Slack's DM switcher and Discord's "Find or start a
 * conversation" list them:
 *
 * 1. **Conversations** the member already has, a 1:1 DM matching on the other
 *    member's name and a group DM matching on any member's name or its title.
 * 2. **Members** they could start one with: everyone else on the roster with
 *    no conversation in the list, picked through `POST /v1/channels/dm`
 *    (get-or-create, so it also brings back a DM they hid).
 *
 * Who is offered as a member follows the member sheet's Message action (mobile
 * `@repo/chat-core/message-member`, `spec/ui/mobile/screens.md` s13): never the viewer, never the
 * system actor, never a member the viewer blocked, and nobody at all until the
 * block list has been read, because a list that is still loading or failed to
 * load can be missing a block made earlier or on another device. Alumni are
 * offered like anyone else: they may post in direct conversations
 * (`spec/behavior/alumni.md`), so there is no alumni rule to apply here.
 *
 * Matching is the Find dialog's (`find-results.ts`): case-insensitive
 * substring, so "aul" finds Paul. It also ignores accents, folding and
 * splitting names as the channel member list's search does
 * (`channel-members.ts`), and ranks a name
 * that starts with the text above one with a word that does, above one that
 * only contains it; within a rank a 1:1 DM leads a group DM, then the order
 * the conversations came in holds.
 */
import { failureLine } from "./error-copy";
import { responseStatusOf, statusOf } from "@repo/api-sdk";
import { MAX_GROUP_DM_MEMBERS, SYSTEM_SENDER_ID } from "@repo/validation";
import { foldForSearch, NAME_SEPARATORS } from "./channel-members";
import { resolveDisplayName, type DisplayNameMap } from "./display-names";

export interface DmSearchConversation {
  id: string;
  type: string;
  member_ids?: readonly string[] | null;
}

export interface DmSearchMember {
  user_id: string;
  display_name: string;
  /**
   * The member's title, their highest-ranked role's name (`GET
   * /v1/members/roster` since #7168), or `null` for the Everyone role or no
   * role. A roster kept on the device from before the field existed has no
   * key at all: read it through {@link memberTitle}.
   */
  title?: string | null;
}

/**
 * The line under a person's name in New message (R15Messages, "A new
 * message": "Events Chair" under a name; #7220): their title, or `null` to
 * draw the name alone, for a member with no title, a blank one, or a roster
 * kept from before the field existed.
 */
export function memberTitle(member: DmSearchMember): string | null {
  const title = member.title?.trim();
  return title ? title : null;
}

export interface DmSearchInput<C extends DmSearchConversation> {
  query: string;
  /**
   * The conversations to search, in the order to keep within a rank, hidden
   * ones left out: a hidden DM's member is offered as a member instead, and
   * picking them reopens it.
   */
  conversations: readonly C[];
  /** The row's title, as the list draws it (`directChannelDisplayName`). */
  titleOf: (conversation: C) => string;
  /** The chapter roster (`GET /v1/members/roster`). */
  roster: readonly DmSearchMember[];
  names: DisplayNameMap;
  viewerId: string | null;
  /** The viewer's block list ids, a floor until {@link blockListReady}. */
  blockedIds: ReadonlySet<string>;
  /** `useBlockedUserIds().status === "ready"`. */
  blockListReady: boolean;
}

export interface DmSearchResult<C> {
  conversations: C[];
  members: DmSearchMember[];
  /**
   * Members are held back because the viewer or the block list isn't known
   * yet. The caller says why under the conversations, as the member sheet's
   * Message row does, rather than reading as "nobody matches".
   */
  membersHeld: boolean;
}

/** Lowercased with accents and extra spaces taken off: "José " → "jose". */
export function normalizeDmSearchText(text: string): string {
  return foldForSearch(text).replace(/\s+/g, " ").trim();
}

/** 0 starts with it, 1 a word starts with it, 2 contains it, `null` no match. */
function rank(haystack: string, needle: string): number | null {
  const text = normalizeDmSearchText(haystack);
  const at = text.indexOf(needle);
  if (at === -1) return null;
  if (at === 0) return 0;
  let index = at;
  while (index !== -1) {
    if (NAME_SEPARATORS.test(text[index - 1] ?? "")) return 1;
    index = text.indexOf(needle, index + 1);
  }
  return 2;
}

function bestRank(haystacks: readonly string[], needle: string): number | null {
  let best: number | null = null;
  for (const haystack of haystacks) {
    const r = rank(haystack, needle);
    if (r !== null && (best === null || r < best)) best = r;
  }
  return best;
}

type RankedConversation<C> = { conversation: C; rank: number; index: number };
type RankedMember = { member: DmSearchMember; rank: number };

/**
 * Best match first. At an equal rank a 1:1 DM leads a group (typing a name
 * is looking for that person, and their own thread is the likelier answer),
 * then the order the conversations came in holds. One order for the search
 * and for New message.
 */
function conversationsInOrder<C extends DmSearchConversation>(
  ranked: RankedConversation<C>[],
): C[] {
  const groupRank = (row: RankedConversation<C>) =>
    row.conversation.type === "DM" ? 0 : 1;
  return ranked
    .sort(
      (a, b) =>
        a.rank - b.rank || groupRank(a) - groupRank(b) || a.index - b.index,
    )
    .map((row) => row.conversation);
}

/** Best match first, then by name. */
function membersInOrder(ranked: RankedMember[]): DmSearchMember[] {
  return ranked
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        a.member.display_name.localeCompare(b.member.display_name),
    )
    .map((row) => row.member);
}

export function searchDirectMessages<C extends DmSearchConversation>({
  query,
  conversations,
  titleOf,
  roster,
  names,
  viewerId,
  blockedIds,
  blockListReady,
}: DmSearchInput<C>): DmSearchResult<C> {
  const needle = normalizeDmSearchText(query);
  if (!needle) {
    return {
      conversations: [...conversations],
      members: [],
      membersHeld: false,
    };
  }

  const ranked: RankedConversation<C>[] = [];
  conversations.forEach((conversation, index) => {
    // Members' names only once the viewer is known: until then the viewer's
    // own name can't be told apart, and would match every conversation.
    const others =
      viewerId === null
        ? []
        : (conversation.member_ids ?? []).filter((id) => id !== viewerId);
    const haystacks = [
      titleOf(conversation),
      ...others
        .map((id) => resolveDisplayName(names, id))
        .filter((name): name is string => name !== null),
    ];
    const r = bestRank(haystacks, needle);
    if (r !== null) ranked.push({ conversation, rank: r, index });
  });
  const found = conversationsInOrder(ranked);

  if (viewerId === null || !blockListReady) {
    return {
      conversations: found,
      members: [],
      membersHeld: true,
    };
  }

  // A member the list already holds a 1:1 DM with is found as that row.
  const inList = new Set<string>();
  for (const conversation of conversations) {
    if (conversation.type !== "DM") continue;
    const others = (conversation.member_ids ?? []).filter(
      (id) => id !== viewerId,
    );
    if (others.length === 1) inList.add(others[0]!);
  }

  const members: RankedMember[] = [];
  for (const member of messageableMembers({
    roster,
    viewerId,
    blockedIds,
    blockListReady,
  })) {
    if (inList.has(member.user_id)) continue;
    const r = rank(member.display_name ?? "", needle);
    if (r !== null) members.push({ member, rank: r });
  }
  return {
    conversations: found,
    members: membersInOrder(members),
    membersHeld: false,
  };
}

/** The field's placeholder on both clients: Discord's words for the same field. */
export const DM_SEARCH_PLACEHOLDER = "Find or start a conversation";

/** The heading over members with no conversation yet. */
export const DM_SEARCH_MEMBERS_HEADING = "Start a conversation";

export const DM_SEARCH_CONVERSATIONS_HEADING = "Conversations";

export function dmSearchNoMatches(query: string): string {
  return `No one in your chapter matches “${query.trim()}”.`;
}

/** Under the conversations while members are held ({@link DmSearchResult.membersHeld}). */
export const DM_SEARCH_CHECKING_BLOCK_LIST =
  "Checking your block list before listing other members.";
export const DM_SEARCH_BLOCK_LIST_FAILED =
  "Couldn't check your block list, so other members aren't listed.";
/** Under the conversations when the roster couldn't be read, with Try again. */
export const DM_SEARCH_ROSTER_FAILED =
  "Couldn't load your chapter's members, so only your conversations are listed.";

/**
 * New message (#6190, asked by Shawn 2026-11-27): the phone Messages pencil's
 * people picker, as iMessage's, Instagram's and WhatsApp's compose button
 * open a "To:" list. One person picked opens the DM with them
 * (`POST /v1/channels/dm`); two or more start a group DM
 * (`POST /v1/channels/group-dm`).
 */
export const NEW_MESSAGE_TITLE = "New message";

/**
 * The most people the viewer can pick: a group DM holds up to
 * `MAX_GROUP_DM_MEMBERS`, the viewer included.
 */
export const NEW_MESSAGE_MAX_PEOPLE = MAX_GROUP_DM_MEMBERS - 1;

/** The picker's one button, by how many people are picked. */
export function newMessageButton(count: number): string {
  if (count > NEW_MESSAGE_MAX_PEOPLE) {
    return `Up to ${NEW_MESSAGE_MAX_PEOPLE} people`;
  }
  return count > 1 ? `Message ${count} people` : "Message";
}

/** New message's line when the roster couldn't be read, with Try again. */
export const NEW_MESSAGE_MEMBERS_FAILED =
  "Couldn't load your chapter's members.";
/** The search's and New message's line while the roster read waits for the network. */
export const DM_SEARCH_MEMBERS_WAITING =
  "Your chapter's members will load when you're back online.";

/** The alert's title when a group DM couldn't be started. */
export const NEW_GROUP_FAILED_TITLE = "Couldn't start the group";

/**
 * Its body when the API answered 404: someone picked isn't a member of the
 * chapter any more (the roster read can be a minute old). The server's own
 * sentence says the same.
 */
export const NEW_GROUP_NOT_MEMBERS =
  "Someone you picked isn't in your chapter anymore. Pick again.";

/**
 * The group failure's body: who isn't a member on a 404, the throttle's
 * "wait a minute" on a 429, being offline when the request never left, and
 * `fallback` otherwise, so a refusal retrying can't fix is never sent to
 * "check your connection".
 */
export function newGroupFailedBody(error: unknown, fallback: string): string {
  if ((statusOf(error) ?? responseStatusOf(error)) === 404) {
    return NEW_GROUP_NOT_MEMBERS;
  }
  return failureLine(error, fallback);
}

/**
 * Who may be messaged, the rule the search and New message share: the roster
 * once each, never the viewer, the system actor or a member the viewer
 * blocked, and nobody until the viewer and the block list are known, since a
 * list still loading can be missing a block.
 */
export function messageableMembers({
  roster,
  viewerId,
  blockedIds,
  blockListReady,
}: Pick<
  DmSearchInput<DmSearchConversation>,
  "roster" | "viewerId" | "blockedIds" | "blockListReady"
>): DmSearchMember[] {
  if (viewerId === null || !blockListReady) return [];
  const seen = new Set<string>();
  return roster.filter((member) => {
    const id = member.user_id;
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return id !== viewerId && id !== SYSTEM_SENDER_ID && !blockedIds.has(id);
  });
}

/**
 * Why New message lists nobody yet, so an empty list never reads as "nobody
 * matches": the roster didn't load, the block list couldn't be read or
 * hasn't been, or the phone is waiting for a connection. `null` once the
 * people are known, and while the first read is simply still loading
 * (`loading`). One chain for web's pane and the phone's screen (#6989).
 */
export function newMessagePeopleNote(input: {
  viewerId: string | null;
  roster: {
    data: unknown;
    isError: boolean;
    isFetching: boolean;
    fetchStatus: string;
    refetch: () => unknown;
  };
  blockList: {
    status: string;
    isRetrying: boolean;
    isPaused: boolean;
    retry: () => void;
  };
}): {
  /** Everyone who may be messaged is known. */
  ready: boolean;
  /** Not known yet, with nothing to say about it: draw the skeleton. */
  loading: boolean;
  note: { line: string; retry?: () => void } | null;
} {
  const { roster, blockList, viewerId } = input;
  const blockListReady = blockList.status === "ready";
  const ready =
    roster.data !== undefined && blockListReady && viewerId !== null;
  const rosterFailed = roster.isError && roster.data === undefined;
  const blockListFailed =
    blockList.status === "unavailable" && !blockList.isRetrying;
  const note = ready
    ? null
    : rosterFailed
      ? {
          line: NEW_MESSAGE_MEMBERS_FAILED,
          retry: roster.isFetching ? undefined : () => void roster.refetch(),
        }
      : blockListFailed
        ? {
            line: DM_SEARCH_BLOCK_LIST_FAILED,
            retry: blockList.isPaused ? undefined : blockList.retry,
          }
        : roster.data === undefined && roster.fetchStatus === "paused"
          ? { line: DM_SEARCH_MEMBERS_WAITING }
          : roster.data !== undefined
            ? { line: DM_SEARCH_CHECKING_BLOCK_LIST }
            : null;
  return { ready, loading: !ready && note === null, note };
}

/** What a name typed into New message's "To" finds ({@link searchNewMessage}). */
export interface NewMessageSearchInput<C extends DmSearchConversation> {
  query: string;
  /** Who is in "To" so far, in the order they were picked. */
  pickedIds: readonly string[];
  /** The member's conversations, hidden ones left out, in the order to keep. */
  conversations: readonly C[];
  titleOf: (conversation: C) => string;
  /** Who may be messaged: {@link messageableMembers}. */
  people: readonly DmSearchMember[];
  names: DisplayNameMap;
  viewerId: string | null;
}

export interface NewMessageSearchResult<C> {
  /**
   * The conversation with exactly the people picked, when there is one: a
   * message sent from New message goes into it rather than starting a
   * second conversation with the same people.
   */
  exact: C | null;
  /** "A conversation you already have": listed before the people. */
  conversations: C[];
  /** The people still to pick from. */
  people: DmSearchMember[];
  /** "To" holds as many people as a group can ({@link NEW_MESSAGE_MAX_PEOPLE}). */
  full: boolean;
}

/**
 * New message's "To" field in the new look (R15Messages, "A new message";
 * #6450), where people are picked one after another and the message is
 * written in the same pane. Web's pane and the phone's screen (#6989) both run it.
 *
 * - **A conversation you already have** comes first. With nothing typed it
 *   is the one with exactly the people picked. With a name typed it is every
 *   conversation that holds everyone picked and someone else the name
 *   matches (with nobody picked, its title too), best match first and, at an
 *   equal rank, a one-to-one before a group, as {@link searchDirectMessages}
 *   orders them.
 * - **People** are everyone who may be messaged and isn't picked yet, a
 *   member the viewer already has a conversation with included, since they
 *   can join a group: by name with nothing typed, best match first with a
 *   name typed. Nobody once "To" is full.
 */
export function searchNewMessage<C extends DmSearchConversation>({
  query,
  pickedIds,
  conversations,
  titleOf,
  people,
  names,
  viewerId,
}: NewMessageSearchInput<C>): NewMessageSearchResult<C> {
  const needle = normalizeDmSearchText(query);
  const picked = new Set(pickedIds);
  const othersOf = (conversation: C) =>
    viewerId === null
      ? []
      : (conversation.member_ids ?? []).filter((id) => id !== viewerId);

  const exact =
    picked.size === 0 || viewerId === null
      ? null
      : (conversations.find((conversation) => {
          if ((conversation.type === "DM") !== (picked.size === 1)) {
            return false;
          }
          const others = othersOf(conversation);
          return (
            others.length === picked.size &&
            others.every((id) => picked.has(id))
          );
        }) ?? null);

  let found: C[];
  if (!needle) {
    found = exact ? [exact] : [];
  } else {
    const ranked: RankedConversation<C>[] = [];
    conversations.forEach((conversation, index) => {
      const others = othersOf(conversation);
      if (picked.size > 0 && !pickedIds.every((id) => others.includes(id))) {
        return;
      }
      const haystacks = [
        ...(picked.size === 0 ? [titleOf(conversation)] : []),
        ...others
          .filter((id) => !picked.has(id))
          .map((id) => resolveDisplayName(names, id))
          .filter((name): name is string => name !== null),
      ];
      const r = bestRank(haystacks, needle);
      if (r !== null) ranked.push({ conversation, rank: r, index });
    });
    found = conversationsInOrder(ranked);
  }

  const full = picked.size >= NEW_MESSAGE_MAX_PEOPLE;
  const offered: RankedMember[] = [];
  if (!full) {
    for (const member of people) {
      if (picked.has(member.user_id)) continue;
      const r = needle ? rank(member.display_name ?? "", needle) : 0;
      if (r !== null) offered.push({ member, rank: r });
    }
  }

  return {
    exact,
    conversations: found,
    people: membersInOrder(offered),
    full,
  };
}

/**
 * The channel id out of a `POST /v1/channels/dm` response, or `null` when the
 * body has none, so a caller reports a failure instead of opening a thread
 * with no id. Every door that opens a DM by member reads it here, on web and
 * the phone.
 */
export function dmChannelIdOf(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const id = (data as { id?: unknown }).id;
  return typeof id === "string" && id.length > 0 ? id : null;
}

/**
 * The Messages list with no conversation yet (#5574): what will show up, and
 * the verb that starts one, the header's New message.
 */
export const MESSAGES_EMPTY_COPY = {
  title: "No messages yet",
  body: "Conversations with one person or a small group show up here.",
  action: "New message",
  /** The verb's hint, on the header's pencil and the empty state's button. */
  actionHint: "Pick one or more people to message.",
} as const;
