/**
 * The tiers, roles and groups a task can be from (#5473, `spec/behavior/tasks.md`
 * § Following a task): the ones the viewer is in, since the API takes only a
 * follower its sender is in, so "From Exec board" is true. Pure, from the
 * Who picker's directory (`./task-who-picker`) and the chapter's reads, and
 * platform-free, so any From control can list them; the phone's From sheet
 * does.
 *
 * Left out, as the API refuses or nothing would come of them: every one of
 * them for a viewer holding a role with Tasks off, who follows no task
 * (`TaskAudienceService.followEntriesOf`, #8816), a class year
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
  /** Its kind's heading, a class's in the chapter's own word. */
  heading: string;
  /** How many members follow a task from it now. */
  count: number;
}

/**
 * Each kind's heading, in the order the choices list them. A group here is
 * only ever a pledge class: a class year or a major is left out (above), and
 * manual groups are gone (#6290, #6317). "Classes" is for a caller with no
 * chapter to read its word from.
 */
export const FOLLOWER_HEADINGS: Readonly<Record<TaskFollowerKind, string>> = {
  tier: "Tiers",
  role: "Roles",
  group: "Classes",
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
    /** The chapter's own word for a class (`useClassWords`). */
    classTerm?: string;
  },
): FollowerChoice[] {
  const viewer = directory.people.find((person) => person.isViewer)?.userId;
  if (!viewer || directory.heldOut.has(viewer)) return [];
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
      heading: (kind === "group" && reads.classTerm) || FOLLOWER_HEADINGS[kind],
      count: memberIds.filter((id) => !directory.heldOut.has(id)).length,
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
      // By the name its kind already has in this list, so one list never
      // says both "Line" and "Classes".
      heading:
        choices.find((choice) => choice.kind === parsed.kind)?.heading ??
        FOLLOWER_HEADINGS[parsed.kind],
      count: 0,
    },
  ];
}

/** The From picker's value for "Just you": a picker value can't be "". */
export const FROM_JUST_YOU = "none";

/**
 * From's options in the new look (#7897): the task form on web and the
 * phone, and an Ask card's suggested task (`ask-card-parts.tsx`). "Just
 * you", then each tier, role and pledge class the viewer is in, in
 * `listedFollowers`' order, with its kind and how many it reaches as the
 * quiet line. The task's own follower stays listed by its read's name.
 */
export function fromPickerOptions(
  choices: readonly FollowerChoice[],
  value: string | null,
  currentName: string | null = null,
): { value: string; label: string; detail?: string }[] {
  return [
    { value: FROM_JUST_YOU, label: TASK_FOLLOWER_COPY.justYou },
    ...listedFollowers(choices, value, currentName).map((choice) => ({
      value: choice.entry,
      label: choice.name,
      detail:
        choice.count > 0
          ? `${choice.heading} · ${choice.count}`
          : choice.heading,
    })),
  ];
}
