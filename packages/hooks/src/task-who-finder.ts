import { useMemo } from "react";
import {
  TASK_AUDIENCE_COPY,
  actionItemWhoLabel,
  toggleActionItemWho,
  type ActionItemWho,
  type TaskWhoSet,
} from "@repo/validation";
import type { WhoChoice } from "./event-who-choices";
import {
  CLASSES_HEADING,
  EVERYONE_IN_CHAPTER,
  type WhoDirectory,
  type WhoSet,
} from "./task-who-picker";
import { useWhoDirectory } from "./use-who-directory";

/**
 * Who a task goes to, as the new look's finder lists it (2026-12-17, Paul:
 * "when I am searching for people to assign the tasks to, I don't have a
 * way to pick roles or tiers"): one searchable list, the way Slack's and
 * Notion's people pickers put groups beside names, with the chapter, its
 * tiers and roles first, then its classes and majors, then its people,
 * each under a heading. A set's line says how many members it reaches, and
 * a set nobody active is in isn't offered, since the API refuses it.
 *
 * A set and people are two kinds of answer: ticking a set replaces the
 * people, and ticking a person replaces the set, as a posting's Who can
 * claim already reads (`postingWhoToggle`). The task form, the suggested-
 * task card and a posting's Who can claim all list these lines, on web and
 * the phone, from `buildWhoDirectory`'s read of the chapter.
 *
 * A line's id is the set's key: a role's id, `tier:<id>`, `group:<id>`, or
 * `chapter` (`taskWhoSetKey`), so one tick reads the same everywhere.
 */

export const TASK_WHO_FINDER_WORDS = {
  search: "Find a name, role or tier",
  none: "Nothing starts that way",
  /** The heading over the chapter, its tiers and its roles. */
  sets: "Roles and tiers",
  classes: CLASSES_HEADING,
  people: "People",
  /** A set's line: how many members it reaches now. */
  count: (count: number) => (count === 1 ? "1 person" : `${count} people`),
  tier: (count: number) =>
    `Tier · ${count === 1 ? "1 person" : `${count} people`}`,
} as const;

/** The chapter's line's key. */
const CHAPTER_KEY = "chapter";
const TIER_PREFIX = "tier:";
const GROUP_PREFIX = "group:";

/** A set's key as a finder line's id. */
export function taskWhoSetKey(set: TaskWhoSet): string {
  switch (set.kind) {
    case "chapter":
      return CHAPTER_KEY;
    case "tier":
      return `${TIER_PREFIX}${set.id}`;
    case "group":
      return `${GROUP_PREFIX}${set.id}`;
    case "role":
      return set.id;
  }
}

/** The set a finder line stands for; null for a person. */
export function taskWhoSetOf(choice: WhoChoice): TaskWhoSet | null {
  if (choice.kind === "person") return null;
  if (choice.id === CHAPTER_KEY) return { kind: "chapter" };
  if (choice.id.startsWith(TIER_PREFIX)) {
    return { kind: "tier", id: choice.id.slice(TIER_PREFIX.length) };
  }
  if (choice.id.startsWith(GROUP_PREFIX)) {
    return { kind: "group", id: choice.id.slice(GROUP_PREFIX.length) };
  }
  return { kind: "role", id: choice.id };
}

/** Whether two sets are the same one. */
export function sameTaskWhoSet(
  a: TaskWhoSet | null | undefined,
  b: TaskWhoSet | null | undefined,
): boolean {
  if (!a || !b) return false;
  return taskWhoSetKey(a) === taskWhoSetKey(b);
}

/** The directory's entry for a set; null for the chapter or one it lacks. */
function setIn(set: TaskWhoSet, directory: WhoDirectory): WhoSet | null {
  if (set.kind === "chapter") return null;
  const found = directory.sets.get(set.id);
  return found && found.kind === set.kind ? found : null;
}

/**
 * A set's name as a chip says it: "Everyone in the chapter", "Exec board".
 * One the directory doesn't hold yet (still loading, or since deleted)
 * reads by its kind, so a chip never reads blank.
 */
export function taskWhoSetName(
  set: TaskWhoSet,
  directory: WhoDirectory,
): string {
  if (set.kind === "chapter") return EVERYONE_IN_CHAPTER;
  const found = setIn(set, directory);
  if (found) return found.name;
  return set.kind === "tier" ? "Tier" : set.kind === "group" ? "Class" : "Role";
}

/**
 * A set as People's chip says it on the task form: "Everyone in Exec
 * board", or, up for grabs, "Someone in Exec board" (the chapter: "Anyone
 * in the chapter"), as a group task's tile and a posting read.
 */
export function taskWhoSetChip(
  set: TaskWhoSet,
  directory: WhoDirectory,
  upForGrabs: boolean,
): string {
  if (set.kind === "chapter") {
    return upForGrabs ? TASK_AUDIENCE_COPY.anyone : EVERYONE_IN_CHAPTER;
  }
  const name = taskWhoSetName(set, directory);
  return upForGrabs
    ? TASK_AUDIENCE_COPY.someoneIn(name)
    : TASK_AUDIENCE_COPY.everyoneIn(name);
}

/** How many active members a set reaches now. */
export function taskWhoSetCount(
  set: TaskWhoSet,
  directory: WhoDirectory,
): number {
  if (set.kind === "chapter") return directory.activeIds.length;
  return setIn(set, directory)?.memberIds.length ?? 0;
}

/**
 * The line under People while a set is picked: "Each of 6 members gets
 * their own copy.", or, up for grabs, how many may claim it.
 */
export function taskWhoSetHint(
  set: TaskWhoSet,
  directory: WhoDirectory,
  upForGrabs: boolean,
): string {
  const count = taskWhoSetCount(set, directory);
  if (upForGrabs) return TASK_AUDIENCE_COPY.someoneHint(count);
  return set.kind === "chapter"
    ? TASK_AUDIENCE_COPY.everyoneHint(count)
    : TASK_AUDIENCE_COPY.eachHint(count);
}

/**
 * The finder's lines (pure, for the specs): the chapter (unless
 * `chapter` is off, as on a posting, where nothing picked is the chapter),
 * the tiers of two roles or more (a tier of one role is that role), the
 * roles, the classes and majors, then the people. Sets nobody active is in
 * are left out. `sets` off lists the people alone.
 */
export function taskWhoChoicesOf(
  directory: WhoDirectory,
  options: { sets?: boolean; chapter?: boolean } = {},
): WhoChoice[] {
  const lines: WhoChoice[] = [];
  if (options.sets ?? true) {
    const heading = TASK_WHO_FINDER_WORDS.sets;
    if ((options.chapter ?? true) && directory.activeIds.length > 0) {
      lines.push({
        kind: "role",
        id: CHAPTER_KEY,
        name: EVERYONE_IN_CHAPTER,
        detail: TASK_WHO_FINDER_WORDS.count(directory.activeIds.length),
        section: heading,
      });
    }
    for (const tier of directory.tiers) {
      if (tier.set && tier.roles.length > 1 && tier.set.memberIds.length > 0) {
        lines.push({
          kind: "role",
          id: `${TIER_PREFIX}${tier.set.id}`,
          name: tier.set.name,
          detail: TASK_WHO_FINDER_WORDS.tier(tier.set.memberIds.length),
          section: heading,
        });
      }
    }
    for (const tier of directory.tiers) {
      for (const role of tier.roles) {
        if (role.memberIds.length === 0) continue;
        lines.push({
          kind: "role",
          id: role.id,
          name: role.name,
          detail: TASK_WHO_FINDER_WORDS.count(role.memberIds.length),
          section: heading,
        });
      }
    }
    for (const group of directory.groups) {
      lines.push({
        kind: "role",
        id: `${GROUP_PREFIX}${group.id}`,
        name: group.name,
        detail: TASK_WHO_FINDER_WORDS.count(group.memberIds.length),
        section: TASK_WHO_FINDER_WORDS.classes,
      });
    }
  }
  for (const person of directory.people) {
    lines.push({
      kind: "person",
      id: person.userId,
      name: person.name,
      section: TASK_WHO_FINDER_WORDS.people,
    });
  }
  return lines;
}

export interface TaskWhoChoices {
  choices: WhoChoice[];
  directory: WhoDirectory;
  loading: boolean;
  nameOf: (set: TaskWhoSet) => string;
  countOf: (set: TaskWhoSet) => number;
}

/**
 * The finder's lines for this chapter. `sets` off for a finder that gives
 * a task to people only (an Edit, an action item's task, a chat's task);
 * `enabled` off until it is drawn.
 */
export function useTaskWhoChoices(
  options: { sets?: boolean; chapter?: boolean; enabled?: boolean } = {},
): TaskWhoChoices {
  const sets = options.sets ?? true;
  const chapter = options.chapter ?? true;
  const read = useWhoDirectory({ groups: sets, enabled: options.enabled });
  const { directory } = read;
  const loading =
    read.people === "loading" || (sets && read.sets === "loading");
  return useMemo(
    () => taskWhoChoicesIn(directory, { sets, chapter }, loading),
    [directory, sets, chapter, loading],
  );
}

/**
 * {@link useTaskWhoChoices} over a directory already built: the hook
 * itself, and specs that stand a chapter in for the reads.
 */
export function taskWhoChoicesIn(
  directory: WhoDirectory,
  options: { sets?: boolean; chapter?: boolean } = {},
  loading = false,
): TaskWhoChoices {
  return {
    choices: taskWhoChoicesOf(directory, options),
    directory,
    loading,
    nameOf: (set) => taskWhoSetName(set, directory),
    countOf: (set) => taskWhoSetCount(set, directory),
  };
}

/**
 * Who a suggested task's chip holds (2026-12-17): an action item's who
 * (people, Everyone invited, or nobody), or a set ticked in its finder.
 */
export type TaskPickedWho = ActionItemWho | { kind: "set"; set: TaskWhoSet };

/** A line of the chip's finder: a person, Everyone invited, or a set. */
export type TaskPickedLine =
  | { kind: "person"; userId: string }
  | { kind: "invited" }
  | { kind: "set"; set: TaskWhoSet };

/** Whether the chip's finder shows a line ticked. */
export function taskPickedWhoHas(
  who: TaskPickedWho,
  line: TaskPickedLine,
): boolean {
  if (line.kind === "set") {
    return who.kind === "set" && sameTaskWhoSet(who.set, line.set);
  }
  if (line.kind === "invited") return who.kind === "invited";
  return who.kind === "people" && who.userIds.includes(line.userId);
}

/**
 * A tick in the chip's finder: a set replaces whoever was picked, and a
 * person or Everyone invited replaces a set (`toggleActionItemWho` for the
 * rest). Unticking the set picks nobody.
 */
export function toggleTaskPickedWho(
  who: TaskPickedWho,
  line: TaskPickedLine,
  on: boolean,
): TaskPickedWho {
  if (line.kind === "set") {
    if (on) return { kind: "set", set: line.set };
    return taskPickedWhoHas(who, line) ? { kind: "nobody" } : who;
  }
  const base: ActionItemWho = who.kind === "set" ? { kind: "nobody" } : who;
  return toggleActionItemWho(base, line, on);
}

/** The chip's words: names, Everyone invited, a set's name, or null. */
export function taskPickedWhoLabel(
  who: TaskPickedWho,
  nameOf: (userId: string) => string,
  directory: WhoDirectory,
): string | null {
  if (who.kind === "set") return taskWhoSetName(who.set, directory);
  return actionItemWhoLabel(who, nameOf);
}
