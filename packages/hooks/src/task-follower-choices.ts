/**
 * The tiers, roles and groups a task can be from (#5473, `spec/behavior/tasks.md`
 * § Following a task): the ones the viewer is in, since the API takes only a
 * follower its sender is in, so "From Exec board" is true. Pure, from the
 * Who picker's directory (`./task-who-picker`) and the chapter's reads, and
 * platform-free, so any From control can list them; the phone's From sheet
 * does.
 *
 * Left out, as the API refuses or nothing would come of them: a class year
 * or a major (automatic groups members set themselves, which open nothing), and the tier holding the Everyone
 * role, which is the whole chapter.
 */

import {
  TASK_FOLLOWER_COPY,
  groupKindOpensChannels,
  isEveryoneRole,
  parseTaskFollower,
  taskFollowerEntry,
  type TaskFollowerKind,
} from "@repo/validation";
import { normalizeTieredRoles } from "./role-tiers";
import {
  allRoles,
  type WhoDirectory,
  type WhoGroupSource,
} from "./task-who-picker";

/** One tier, role or group a task can be from. */
export interface FollowerChoice {
  /** The stored entry, `tier:<id>` / `role:<id>` / `group:<id>`. */
  entry: string;
  kind: TaskFollowerKind;
  name: string;
  /** How many active members it reaches now. */
  count: number;
}

/**
 * Each kind's heading, in the order the choices list them. A group here is
 * only ever a pledge class: a class year or a major is left out (above), and
 * manual groups are gone (#6290, #6317).
 */
export const FOLLOWER_HEADINGS: Readonly<Record<TaskFollowerKind, string>> = {
  tier: "Tiers",
  role: "Roles",
  group: "Pledge classes",
};

/** The viewer's choices: their tiers, then roles, then groups. */
export function followerChoices(
  directory: WhoDirectory,
  reads: {
    /**
     * `GET /v1/roles`, the read the directory was built from: which tier
     * holds the Everyone role. Required, so no caller offers that tier by
     * leaving it out.
     */
    roles: unknown;
    /**
     * `GET /v1/groups`, likewise: which groups are class years or majors,
     * which open nothing (`groupKindOpensChannels`).
     */
    groups: readonly WhoGroupSource[] | null;
  },
): FollowerChoice[] {
  const viewer = directory.people.find((person) => person.isViewer)?.userId;
  if (!viewer) return [];
  const selfSet = new Set(
    (reads.groups ?? [])
      .filter((group) => group.kind && !groupKindOpensChannels(group.kind))
      .map((group) => group.id),
  );
  const everyoneTiers = new Set(
    normalizeTieredRoles(reads.roles)
      .filter((role) => isEveryoneRole(role) && role.tier_id)
      .map((role) => role.tier_id as string),
  );
  const choices: FollowerChoice[] = [];
  const add = (
    kind: TaskFollowerKind,
    id: string,
    name: string,
    memberIds: readonly string[],
  ) => {
    if (!memberIds.includes(viewer)) return;
    choices.push({
      entry: taskFollowerEntry(kind, id),
      kind,
      name,
      count: memberIds.length,
    });
  };
  for (const tier of directory.tiers) {
    if (tier.set && !everyoneTiers.has(tier.set.id)) {
      add("tier", tier.set.id, tier.set.name, tier.set.memberIds);
    }
  }
  for (const role of allRoles(directory)) {
    add("role", role.id, role.name, role.memberIds);
  }
  for (const group of directory.groups) {
    if (!selfSet.has(group.id)) {
      add("group", group.id, group.name, group.memberIds);
    }
  }
  return choices;
}

/**
 * The choices with a task's own follower kept in, by the name its read
 * carries, when the viewer isn't in it (an edit by another officer, or a
 * group deleted since): picking something else is a change, never a loss on
 * opening. A value that isn't an entry adds nothing.
 */
export function listedFollowers(
  choices: readonly FollowerChoice[],
  value: string | null,
  currentName: string | null = null,
): FollowerChoice[] {
  if (!value || choices.some((choice) => choice.entry === value)) {
    return [...choices];
  }
  const parsed = parseTaskFollower(value);
  if (!parsed) return [...choices];
  return [
    ...choices,
    {
      entry: value,
      kind: parsed.kind,
      name: currentName?.trim() || TASK_FOLLOWER_COPY.deleted,
      count: 0,
    },
  ];
}

/** What a From control says: "Just you", or the follower's name. */
export function followerLabel(
  choices: readonly FollowerChoice[],
  value: string | null,
  currentName: string | null = null,
): string {
  if (!value) return TASK_FOLLOWER_COPY.justYou;
  return (
    listedFollowers(choices, value, currentName).find(
      (choice) => choice.entry === value,
    )?.name ?? TASK_FOLLOWER_COPY.deleted
  );
}

/** The From picker's value for "Just you": a picker value can't be "". */
export const FROM_JUST_YOU = "none";

/**
 * From's options in the new look's task form (#7897), on web and the phone
 * alike: "Just you", then each tier, role and pledge class the viewer is in,
 * with its kind and how many it reaches as the quiet line. The task's own
 * follower stays listed by its read's name (`listedFollowers`).
 */
export function fromPickerOptions(
  choices: readonly FollowerChoice[],
  value: string | null,
  currentName: string | null = null,
): { value: string; label: string; detail?: string }[] {
  const kinds: TaskFollowerKind[] = ["tier", "role", "group"];
  const listed = listedFollowers(choices, value, currentName);
  return [
    { value: FROM_JUST_YOU, label: TASK_FOLLOWER_COPY.justYou },
    ...kinds.flatMap((kind) =>
      listed
        .filter((choice) => choice.kind === kind)
        .map((choice) => ({
          value: choice.entry,
          label: choice.name,
          detail:
            choice.count > 0
              ? `${FOLLOWER_HEADINGS[kind]} · ${choice.count}`
              : FOLLOWER_HEADINGS[kind],
        })),
    ),
  ];
}
