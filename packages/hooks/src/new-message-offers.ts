import type { DraftPerson, OutsidePerson } from "@repo/chat-core/first-message";
import {
  MAX_GROUP_DM_MEMBERS,
  MAX_SHARED_GROUP_PEOPLE,
} from "@repo/validation";

/** The most others in a chapter's own group. */
const OWN_MOST = MAX_GROUP_DM_MEMBERS - 1;
/** And in one with people of other chapters. */
const SHARED_MOST = MAX_SHARED_GROUP_PEOPLE - 1;

/**
 * Who of the member's own chapter can be in a group with people of others, by
 * id: `null` until it is read, which it is only once it is needed.
 */
export type GroupIds = ReadonlySet<string> | "failed" | null;

export type WhoIsOffered = {
  /** Whether a member of the writer's own chapter can go in To. */
  own: (userId: string) => boolean;
  /** Whether someone at another chapter can. */
  outside: (person: OutsidePerson) => boolean;
  /**
   * Whether anyone at another chapter can: `unread` until it is known who in
   * To could be with them, and `failed` where that couldn't be read.
   */
  others: "offered" | "none" | "unread" | "failed";
  /** Someone in To leaves out people who could be added without them. */
  limited: boolean;
  /** Nobody else fits, in a group of this many with the member. */
  full: number | null;
  /** The chapter's own have all the room a group of theirs has. */
  ownFull: boolean;
  /** More are in To than a group of theirs holds, so it can't be sent. */
  over: boolean;
};

/** Whether To holds one person who is only written to alone. */
export const isAlone = (to: readonly DraftPerson[]): boolean =>
  to.length === 1 && typeof to[0] === "object" && !to[0].can_group;

/**
 * Who can be put in To beside who is there. An outsider is offered only where
 * everyone already picked could be with them, so nobody ever has to be taken
 * out again.
 */
export function whoIsOffered({
  to,
  groupIds,
  findsPeople,
}: {
  to: readonly DraftPerson[];
  groupIds: GroupIds;
  /** A name finds people at other chapters for this member. */
  findsPeople: boolean;
}): WhoIsOffered {
  const own = to.filter((each) => typeof each === "string");
  const outside = to.filter((each) => typeof each !== "string");
  // Someone in two chapters is written to for one of them.
  const there = new Set([...own, ...outside.map(({ user_id }) => user_id)]);
  const room = to.length < SHARED_MOST;
  const base = { limited: false, full: null, ownFull: false, over: false };

  if (to.length === 0) {
    return {
      ...base,
      own: () => true,
      outside: () => findsPeople,
      others: findsPeople ? "offered" : "none",
    };
  }
  if (outside.length === 0) {
    const others = !findsPeople
      ? "none"
      : groupIds === null
        ? "unread"
        : groupIds === "failed"
          ? "failed"
          : room && own.every((id) => groupIds.has(id))
            ? "offered"
            : "none";
    const ownFull = own.length >= OWN_MOST;
    const over = own.length > OWN_MOST;
    const nobodyFits = others === "none" || others === "failed";
    return {
      own: (userId) => !ownFull && !there.has(userId),
      outside: (person) =>
        others === "offered" && person.can_group && !there.has(person.user_id),
      others,
      // Whoever is only written to alone is left out beside anyone.
      limited: findsPeople && (others === "none" || others === "offered"),
      full: over || (ownFull && nobodyFits) ? MAX_GROUP_DM_MEMBERS : null,
      ownFull,
      over,
    };
  }
  if (isAlone(to)) {
    return {
      ...base,
      own: () => false,
      outside: () => false,
      others: "none",
    };
  }
  return {
    ...base,
    own: (userId) =>
      room &&
      groupIds !== null &&
      groupIds !== "failed" &&
      groupIds.has(userId) &&
      !there.has(userId),
    outside: (person) => room && person.can_group && !there.has(person.user_id),
    others: room ? "offered" : "none",
    limited: true,
    full: room ? null : MAX_SHARED_GROUP_PEOPLE,
  };
}
