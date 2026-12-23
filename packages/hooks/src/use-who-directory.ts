import { useMemo } from "react";
import { useClassWords } from "./use-class-words";
import { useGroups } from "./use-groups";
import { useChapterRoster, useMembers } from "./use-members";
import { useRoleTiers } from "./use-role-tiers";
import { useRoles } from "./use-roles";
import { useViewerUserId } from "./use-user";
import { followerChoices, type FollowerChoice } from "./task-follower-choices";
import {
  buildWhoDirectory,
  type WhoDirectory,
  type WhoGroupSource,
  type WhoMemberSource,
} from "./task-who-picker";

/** Where a part of the directory stands, for the picker's empty lines. */
export type WhoReadState = "loading" | "ready" | "error";

export interface WhoDirectoryRead {
  directory: WhoDirectory;
  /** The people tab: the members read, or the roster standing in for it. */
  people: WhoReadState;
  /** The roles and groups tab, which needs the members read itself. */
  sets: WhoReadState;
  /**
   * The tiers, roles and groups the viewer is in, which a task they make
   * or edit can be from (#5473, `followerChoices`); empty without `groups`.
   */
  followers: FollowerChoice[];
  /** Reads the members, the roster and the roles again after a failure. */
  retry: () => void;
}

/**
 * The chapter as the Who picker draws it (`./task-who-picker`), one hook for
 * web and the phone (#5502): active members with their roles
 * (`GET /v1/members`, which says who is alumni and who holds what; the
 * display-only roster can't), the roles in their tiers, and the chapter's
 * groups. A task officer holds `members:view`, which these reads need.
 *
 * The roster stands in for the people only once the members read has
 * failed, so one person can still be picked. Not before: the roster is
 * nearly always cached, and drawn first it would offer alumni (it can't
 * tell them apart) and show every role as empty until the members land.
 *
 * `groups` is off for a picker of one person, which never shows roles or
 * groups. `enabled` is off where nothing is drawn yet (a closed picker with
 * no pick), so a page of task rows doesn't read the chapter's members,
 * roster, roles, tiers or groups.
 */
export function useWhoDirectory(
  options: { groups?: boolean; enabled?: boolean } = {},
): WhoDirectoryRead {
  const enabled = options.enabled ?? true;
  const withSets = (options.groups ?? true) && enabled;
  return useWhoDirectoryOf({
    members: useMembers({ enabled }),
    roster: useChapterRoster({ enabled }),
    roles: useRoles({ enabled: withSets }),
    tiers: useRoleTiers({ enabled: withSets }),
    groups: useGroups({ enabled: withSets }),
    viewerUserId: useViewerUserId(),
    classTerm: useClassWords().classTerm,
    withSets,
  });
}

/** One read as the directory needs it: a TanStack query's own fields. */
interface Read<T> {
  data?: T | null;
  isError: boolean;
  refetch: () => unknown;
}

/** The reads {@link useWhoDirectory} draws the directory from. */
export interface WhoDirectoryReads {
  members: Read<readonly WhoMemberSource[]>;
  roster: Read<readonly WhoMemberSource[]>;
  roles: Read<unknown>;
  tiers: Read<unknown>;
  groups: Read<readonly WhoGroupSource[]>;
  viewerUserId: string | null;
  /** The chapter's own word for a class, over the ones a task can be from. */
  classTerm?: string;
  withSets: boolean;
}

/**
 * {@link useWhoDirectory} from reads the caller made: the hook itself, and
 * web specs that stub those reads on the `@repo/hooks` barrel, which the
 * hook's own imports don't go through. One place for the states and the
 * roster rule, so a spec's picker reads the way the app's does.
 */
export function useWhoDirectoryOf(reads: WhoDirectoryReads): WhoDirectoryRead {
  const { members, roster, roles, tiers, groups, viewerUserId, withSets } =
    reads;
  const { classTerm } = reads;
  const membersOut = members.isError && !members.data;
  // The roster's people, once the members read is out (see useWhoDirectory).
  const standIn = membersOut ? (roster.data ?? null) : null;

  const directory = useMemo(
    () =>
      buildWhoDirectory({
        members: members.data ?? null,
        roster: standIn,
        roles: withSets ? (roles.data ?? undefined) : undefined,
        tiers: withSets ? (tiers.data ?? undefined) : undefined,
        groups: withSets ? (groups.data ?? null) : null,
        viewerUserId,
      }),
    [
      members.data,
      standIn,
      roles.data,
      tiers.data,
      groups.data,
      viewerUserId,
      withSets,
    ],
  );

  const followers = useMemo(
    () =>
      withSets
        ? followerChoices(directory, {
            roles: roles.data ?? undefined,
            groups: groups.data ?? null,
            classTerm,
          })
        : [],
    [withSets, directory, roles.data, groups.data, classTerm],
  );

  const people: WhoReadState = members.data
    ? "ready"
    : !membersOut
      ? "loading"
      : roster.data
        ? "ready"
        : roster.isError
          ? "error"
          : "loading";
  const sets: WhoReadState =
    roles.data && members.data
      ? "ready"
      : roles.isError || membersOut
        ? "error"
        : "loading";

  const { refetch: refetchMembers } = members;
  const { refetch: refetchRoster } = roster;
  const { refetch: refetchRoles } = roles;
  const retry = useMemo(
    () => () => {
      void refetchMembers();
      void refetchRoster();
      if (withSets) void refetchRoles();
    },
    [refetchMembers, refetchRoster, refetchRoles, withSets],
  );

  return { directory, people, sets, followers, retry };
}
