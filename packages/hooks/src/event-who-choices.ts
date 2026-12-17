import { useMemo } from "react";
import { attendanceTargets, type AttendanceTargetRow } from "./attendance-targets";
import { memberLabel } from "./display-names";
import { matchesWordStarts } from "./fuzzy-match";
import { useMembers } from "./use-members";
import { useRoleTiers } from "./use-role-tiers";
import { useRoles } from "./use-roles";

/**
 * The people and roles finder that New event's Who and a task's finders
 * open (R15Calendar, cutover 3A9, #7008), on web and the phone alike: one
 * list of the chapter's tiers, roles and members, searched by the start of
 * any word, as Take attendance's Find a name and today's attendance editor
 * search (`matchesWordStarts`). A task's finder lists its own lines
 * (`task-who-finder.ts`): the chapter, tiers, roles and classes with how
 * many each reaches, then people.
 */

/** The finder's words, the same on web's popover and the phone's sheet. */
export const WHO_FINDER_WORDS = {
  search: "Find a name or a role",
  searchPeople: "Find a name",
  done: "Done",
  none: "No name or role starts that way",
  nonePeople: "No name starts that way",
  loading: "Loading the chapter",
} as const;

/** One thing the finder offers: a tier or role (its draft key), or a person. */
export type WhoChoice =
  | {
      kind: "role";
      /** A role id, or a tier as `tier:<id>`. */
      id: string;
      name: string;
      /** A tier's "Tier · 3 roles". */
      detail?: string;
      /** The heading it sits under, where the finder draws headings. */
      section?: string;
    }
  | { kind: "person"; id: string; name: string; section?: string };

export interface WhoChoices {
  /** Tiers and roles, then people, each by name. */
  choices: WhoChoice[];
  /** How many active members the chapter has: "Everyone 47". */
  memberCount: number | null;
  /** A role's or tier's name, or a person's, for a chip. */
  nameOf: (kind: "role" | "person", id: string) => string;
  loading: boolean;
  failed: boolean;
  /** The members read's failure, and a way to read them again. */
  error?: unknown;
  retrying?: boolean;
  retry?: () => void;
}

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, undefined, {
    sensitivity: "base",
    numeric: true,
  });

/** What the finder lists for `query`: everything while it is empty. */
export function whoChoicesMatching(
  choices: readonly WhoChoice[],
  query: string,
): WhoChoice[] {
  const typed = query.trim();
  if (!typed) return [...choices];
  return choices.filter((choice) => matchesWordStarts(choice.name, typed));
}

/** The finder's lines, from the reads (pure, for the specs). */
export function whoChoicesFrom(
  rolesData: unknown,
  tiersData: unknown,
  members: readonly { user_id?: string | null; display_name?: string | null }[] | undefined,
  options: { people: boolean; roles: boolean; rolesLoaded: boolean; tiersLoaded: boolean },
): Omit<WhoChoices, "loading" | "failed"> {
  const targets = attendanceTargets(rolesData, tiersData, [], "", {
    missingRole: options.rolesLoaded ? "Removed role" : "Role",
    missingTier: options.tiersLoaded ? "Removed tier" : "Tier",
  });
  const roles: WhoChoice[] = options.roles
    ? targets.rows.map((row: AttendanceTargetRow) => ({
        kind: "role" as const,
        id: row.id,
        name: row.name,
        ...(row.detail ? { detail: row.detail } : {}),
      }))
    : [];
  const names = new Map<string, string>();
  const people: WhoChoice[] = [];
  for (const member of members ?? []) {
    if (!member.user_id) continue;
    const name = memberLabel(member.display_name, member.user_id);
    names.set(member.user_id, name);
    if (options.people) {
      people.push({ kind: "person", id: member.user_id, name });
    }
  }
  people.sort(byName);
  return {
    choices: [...roles, ...people],
    memberCount: members ? names.size : null,
    nameOf: (kind, id) =>
      kind === "role"
        ? targets.nameOf(id)
        : (names.get(id) ?? memberLabel(null, id)),
  };
}

/**
 * The finder's choices for this chapter. `roles: false` for a finder of
 * people alone (a posting's Assign, To tell's member).
 */
export function useWhoChoices(
  options: { roles?: boolean; enabled?: boolean } = {},
): WhoChoices {
  const roles = options.roles ?? true;
  const enabled = options.enabled ?? true;
  const rolesQuery = useRoles({ enabled: enabled && roles });
  const tiersQuery = useRoleTiers({ enabled: enabled && roles });
  const membersQuery = useMembers({ enabled });
  const built = useMemo(
    () =>
      whoChoicesFrom(rolesQuery.data, tiersQuery.data, membersQuery.data, {
        people: true,
        roles,
        rolesLoaded: rolesQuery.isSuccess,
        tiersLoaded: tiersQuery.isSuccess,
      }),
    [
      rolesQuery.data,
      tiersQuery.data,
      membersQuery.data,
      roles,
      rolesQuery.isSuccess,
      tiersQuery.isSuccess,
    ],
  );
  return {
    ...built,
    loading:
      membersQuery.isLoading || (roles && (rolesQuery.isLoading || tiersQuery.isLoading)),
    failed: membersQuery.isError,
    error: membersQuery.error ?? undefined,
    retrying: membersQuery.isFetching,
    retry: () => void membersQuery.refetch(),
  };
}
