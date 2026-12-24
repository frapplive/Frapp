import { useCallback, useMemo } from "react";
import {
  NO_BASE_ROLE_ENTRY,
  NO_BASE_ROLE_LABEL,
  roleColorOrNull,
} from "@repo/validation";
import {
  attendanceTargets,
  type AttendanceTargetRow,
} from "./attendance-targets";
import { memberLabel } from "./display-names";
import { matchesWordStarts } from "./fuzzy-match";
import type { MemberAvatarTint } from "./member-avatar-color";
import { normalizeTieredRoles } from "./role-tiers";
import { useMemberDisplayNames, useMembers } from "./use-members";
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

/**
 * What a set's line leads with (2026-12-17, Paul: "adding photos or role
 * colors or name colors might add to the experience"): the chapter's mark,
 * a tier's, or a role's or class's people, so a line reads as a set before
 * its name is read.
 */
export type WhoChoiceMark = "chapter" | "tier" | "role" | "group";

/**
 * How a person's line looks, as a chat row draws them: their photo or
 * tinted initials, their name in their role's colour, and their title.
 */
export interface WhoLook {
  src: string | null;
  tint: MemberAvatarTint | null;
  /** Their name's colour, contrast-checked (`roleColorOrNull`); null for plain. */
  color: string | null;
  /** Their title ("Treasurer"), or null. */
  title: string | null;
}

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
      /** Its leading mark; a role's by default. */
      mark?: WhoChoiceMark;
      /** A role's own colour, contrast-checked; its mark wears it. */
      color?: string | null;
    }
  | {
      kind: "person";
      id: string;
      name: string;
      section?: string;
      /** Their face, name colour and title, once the roster has them. */
      look?: WhoLook;
    };

/**
 * The button at the finder's foot where its picks are sent together rather
 * than a tick at a time ("Add 2"), in place of Done. The finder closes once
 * `onPress` answers true, and stays with its picks on false.
 */
export interface WhoSubmit {
  label: string;
  /** Its recorded name, since the label counts the picks. */
  track: string;
  /** Why it is greyed, or null once it can go. */
  unmet?: string | null;
  pending?: boolean;
  onPress: () => Promise<boolean>;
}

/** A line's second line: a set's reach, or a person's title. */
export function whoChoiceDetail(choice: WhoChoice): string | null {
  return choice.kind === "role"
    ? (choice.detail ?? null)
    : (choice.look?.title ?? null);
}

/**
 * The symbol a set's line leads with, on web and the phone alike: the
 * chapter's (or Everyone invited's) mark, a tier's, or people for a role or
 * a class.
 */
export function whoChoiceSymbol(
  choice: Extract<WhoChoice, { kind: "role" }>,
): "everyone" | "tier" | "people" {
  switch (choice.mark ?? "role") {
    case "chapter":
      return "everyone";
    case "tier":
      return "tier";
    default:
      return "people";
  }
}

/** The person lines with their looks (pure, for the specs). */
export function withWhoLooks(
  choices: readonly WhoChoice[],
  lookOf: (userId: string) => WhoLook,
): WhoChoice[] {
  return choices.map((choice) =>
    choice.kind === "person" ? { ...choice, look: lookOf(choice.id) } : choice,
  );
}

/**
 * How each person looks in the finder, from the roster read every chat row
 * already makes (`useMemberDisplayNames`), so it costs no second request.
 */
export function useWhoLooks(): (userId: string) => WhoLook {
  const { avatarFor, avatarTintFor, roleColorFor, titleFor } =
    useMemberDisplayNames();
  return useCallback(
    (userId: string) => ({
      src: avatarFor(userId),
      tint: avatarTintFor(userId),
      color: roleColorFor(userId),
      title: titleFor(userId),
    }),
    [avatarFor, avatarTintFor, roleColorFor, titleFor],
  );
}

export interface WhoChoices {
  /** Tiers and roles, then people, each by name. */
  choices: WhoChoice[];
  /** A role's or tier's name, or a person's, for a chip. */
  nameOf: (kind: "role" | "person", id: string) => string;
  loading: boolean;
  failed: boolean;
  /** The members read's failure, and a way to read them again. */
  error?: unknown;
  retrying?: boolean;
  retry?: () => void;
}

/**
 * Members with no base role, as a line of a finder (#8816): Not invited and
 * Left out add them, so a finder only ever lists them to be ticked off.
 */
export function noBaseRoleChoice(
  line: { detail?: string; section?: string } = {},
): WhoChoice {
  return {
    kind: "role",
    id: NO_BASE_ROLE_ENTRY,
    name: NO_BASE_ROLE_LABEL,
    mark: "role",
    ...line,
  };
}

/** `choices` with their line after the roles, while `picked` holds them. */
export function withNoBaseRoleChoice(
  choices: WhoChoice[],
  picked: readonly string[],
): WhoChoice[] {
  if (!picked.includes(NO_BASE_ROLE_ENTRY)) return choices;
  const roles = choices.filter((choice) => choice.kind === "role");
  const people = choices.filter((choice) => choice.kind === "person");
  return [...roles, noBaseRoleChoice(), ...people];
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
  // A person is found by their title too ("treas"), since their line shows it.
  return choices.filter(
    (choice) =>
      matchesWordStarts(choice.name, typed) ||
      (choice.kind === "person" &&
        !!choice.look?.title &&
        matchesWordStarts(choice.look.title, typed)),
  );
}

/** The finder's lines, from the reads (pure, for the specs). */
export function whoChoicesFrom(
  rolesData: unknown,
  tiersData: unknown,
  members:
    | readonly { user_id?: string | null; display_name?: string | null }[]
    | undefined,
  options: {
    people: boolean;
    roles: boolean;
    rolesLoaded: boolean;
    tiersLoaded: boolean;
  },
): Omit<WhoChoices, "loading" | "failed"> {
  const targets = attendanceTargets(rolesData, tiersData, [], "", {
    missingRole: options.rolesLoaded ? "Removed role" : "Role",
    missingTier: options.tiersLoaded ? "Removed tier" : "Tier",
  });
  const colors = new Map(
    normalizeTieredRoles(rolesData).map((role) => [
      role.id,
      roleColorOrNull(role.color),
    ]),
  );
  const roles: WhoChoice[] = options.roles
    ? targets.rows.map((row: AttendanceTargetRow) => {
        const tier = row.id.startsWith("tier:");
        return {
          kind: "role" as const,
          id: row.id,
          name: row.name,
          ...(row.detail ? { detail: row.detail } : {}),
          mark: tier ? ("tier" as const) : ("role" as const),
          color: tier ? null : (colors.get(row.id) ?? null),
        };
      })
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
  const lookOf = useWhoLooks();
  const built = useMemo(() => {
    const read = whoChoicesFrom(
      rolesQuery.data,
      tiersQuery.data,
      membersQuery.data,
      {
        people: true,
        roles,
        rolesLoaded: rolesQuery.isSuccess,
        tiersLoaded: tiersQuery.isSuccess,
      },
    );
    return { ...read, choices: withWhoLooks(read.choices, lookOf) };
  }, [
    lookOf,
    rolesQuery.data,
    tiersQuery.data,
    membersQuery.data,
    roles,
    rolesQuery.isSuccess,
    tiersQuery.isSuccess,
  ]);
  return {
    ...built,
    loading:
      membersQuery.isLoading ||
      (roles && (rolesQuery.isLoading || tiersQuery.isLoading)),
    failed: membersQuery.isError,
    error: membersQuery.error ?? undefined,
    retrying: membersQuery.isFetching,
    retry: () => void membersQuery.refetch(),
  };
}
