import { useMemo } from "react";
import {
  taskFormChapter,
  taskFormSet,
  withTaskFormAudience,
  withTaskFormLeftOut,
  withTaskFormPerson,
  withoutTaskFormAudience,
  withoutTaskFormPerson,
  type TaskFormDraft,
} from "@repo/chat-core/task-form";
import {
  ACTION_ITEM_INVITED_ID,
  MINUTES_DRAFT_COPY,
  NO_BASE_ROLE_ENTRY,
  NO_BASE_ROLE_LABEL,
  actionItemWhoLabel,
  taskWhoAdded,
  toggleActionItemWho,
  type ActionItemWho,
  type TaskWho,
  type TaskWhoSet,
} from "@repo/validation";
import {
  noBaseRoleChoice,
  useWhoLooks,
  withWhoLooks,
  type WhoChoice,
} from "./event-who-choices";
import {
  CLASSES_HEADING,
  EVERYONE_IN_CHAPTER,
  personName,
  whoHint,
  whoLabel,
  type WhoDirectory,
  type WhoLeftOut,
} from "./task-who-picker";
import { useWhoDirectory } from "./use-who-directory";

/**
 * Who a task goes to, as the new look's finder lists it (2026-12-17, Paul:
 * "when I am searching for people to assign the tasks to, I don't have a
 * way to pick roles or tiers"): one searchable list, the way Slack's and
 * Notion's people pickers put groups beside names, with the chapter, its
 * tiers and roles first, then its classes and majors, then its people,
 * each under a heading. A set's line says how many members it reaches, and
 * a set that reaches nobody isn't offered, since the API refuses it.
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

/**
 * A set as People's chip says it: "Everyone in Exec board", or, up for
 * grabs, "Someone in Exec board" (the chapter: "Everyone", "Anyone in the
 * chapter"). The words are a group task's own (`whoLabel`), so the form,
 * the suggested-task card and a group task's tile read one pick alike.
 */
export function taskWhoSetLabel(
  set: TaskWhoSet,
  directory: WhoDirectory,
  upForGrabs: boolean,
): string {
  return whoLabel(whoOfSet(set, upForGrabs), directory) ?? "";
}

/**
 * The line under People while a set is picked: how many get the task, or, up
 * for grabs, how many it is one of (`whoHint`).
 */
export function taskWhoSetHint(
  set: TaskWhoSet,
  directory: WhoDirectory,
  upForGrabs: boolean,
): string {
  return whoHint(whoOfSet(set, upForGrabs), directory) ?? "";
}

function whoOfSet(set: TaskWhoSet, upForGrabs: boolean): TaskWho {
  return { kind: upForGrabs ? "someone" : "each", target: set };
}

/**
 * What a finder keeps listed although its own rules would leave it out:
 * the answer it already holds. A posting open to a tier of one role, a role
 * whose holders have all left, or a task given to someone who has left the
 * chapter still shows ticked, so it can be seen and unticked.
 */
export interface TaskWhoKeep {
  sets?: readonly TaskWhoSet[];
  /** People, with the name to show for one the directory doesn't hold. */
  people?: readonly { userId: string; name: string }[];
}

/**
 * The finder's lines (pure, for the specs): the chapter (unless
 * `chapter` is off, as on a posting, where nothing picked is the chapter),
 * the tiers of two roles or more (a tier of one role is that role), the
 * roles, the classes and majors, then the people. Sets that reach nobody
 * are left out. `sets` off lists the people alone.
 */
export function taskWhoChoicesOf(
  directory: WhoDirectory,
  options: { sets?: boolean; chapter?: boolean; keep?: TaskWhoKeep } = {},
): WhoChoice[] {
  const lines: WhoChoice[] = [];
  const kept = (set: TaskWhoSet) =>
    (options.keep?.sets ?? []).some((held) => sameTaskWhoSet(held, set));
  if (options.sets ?? true) {
    const heading = TASK_WHO_FINDER_WORDS.sets;
    if ((options.chapter ?? true) && directory.everyoneIds.length > 0) {
      lines.push({
        kind: "role",
        id: CHAPTER_KEY,
        name: EVERYONE_IN_CHAPTER,
        ...(directory.everyoneKnown
          ? {
              detail: TASK_WHO_FINDER_WORDS.count(directory.everyoneIds.length),
            }
          : {}),
        section: heading,
        mark: "chapter",
      });
    }
    for (const tier of directory.tiers) {
      if (!tier.set) continue;
      const offered = tier.roles.length > 1 && tier.set.memberIds.length > 0;
      if (offered || kept({ kind: "tier", id: tier.set.id })) {
        lines.push({
          kind: "role",
          id: `${TIER_PREFIX}${tier.set.id}`,
          name: tier.set.name,
          detail: TASK_WHO_FINDER_WORDS.tier(tier.set.memberIds.length),
          section: heading,
          mark: "tier",
        });
      }
    }
    for (const tier of directory.tiers) {
      for (const role of tier.roles) {
        const offered = role.memberIds.length > 0;
        if (!offered && !kept({ kind: "role", id: role.id })) continue;
        lines.push({
          kind: "role",
          id: role.id,
          name: role.name,
          detail: TASK_WHO_FINDER_WORDS.count(role.memberIds.length),
          section: heading,
          mark: "role",
          color: role.color ?? null,
        });
      }
    }
    if (kept({ kind: "role", id: NO_BASE_ROLE_ENTRY })) {
      const members = directory.leftOut.find(
        (each) => each.entry === NO_BASE_ROLE_ENTRY,
      )?.memberIds;
      lines.push(
        noBaseRoleChoice({
          ...(members
            ? { detail: TASK_WHO_FINDER_WORDS.count(members.length) }
            : {}),
          section: heading,
        }),
      );
    }
    for (const group of directory.groups) {
      lines.push({
        kind: "role",
        id: `${GROUP_PREFIX}${group.id}`,
        name: group.name,
        detail: TASK_WHO_FINDER_WORDS.count(group.memberIds.length),
        section: TASK_WHO_FINDER_WORDS.classes,
        mark: "group",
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
  for (const person of options.keep?.people ?? []) {
    if (directory.byId.has(person.userId)) continue;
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
  /** A person's name, or the shared fallback for one who has left. */
  personName: (userId: string) => string;
}

/** What {@link useTaskWhoChoices} keeps listed: sets, and people by id. */
export interface TaskWhoKeepIds {
  sets?: readonly TaskWhoSet[];
  userIds?: readonly string[];
}

/**
 * The finder's lines for this chapter. `sets` off for a finder that gives
 * a task to people only (an Edit, an action item's task, a chat's task);
 * `enabled` off until it is drawn; `keep` the answer it holds now.
 */
export function useTaskWhoChoices(
  options: {
    sets?: boolean;
    chapter?: boolean;
    enabled?: boolean;
    keep?: TaskWhoKeepIds;
  } = {},
): TaskWhoChoices {
  const sets = options.sets ?? true;
  const chapter = options.chapter ?? true;
  const read = useWhoDirectory({ groups: sets, enabled: options.enabled });
  const { directory } = read;
  const lookOf = useWhoLooks();
  const loading =
    read.people === "loading" || (sets && read.sets === "loading");
  const keepSets = options.keep?.sets;
  const keepIds = options.keep?.userIds;
  const keepKey = JSON.stringify([keepSets ?? [], keepIds ?? []]);
  return useMemo(
    () => {
      const read = taskWhoChoicesIn(
        directory,
        { sets, chapter, keep: { sets: keepSets, userIds: keepIds } },
        loading,
      );
      return { ...read, choices: withWhoLooks(read.choices, lookOf) };
    },
    // keepKey stands for keepSets and keepIds, which callers build inline.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [directory, sets, chapter, loading, keepKey, lookOf],
  );
}

/**
 * {@link useTaskWhoChoices} over a directory already built: the hook
 * itself, and specs that stand a chapter in for the reads.
 */
export function taskWhoChoicesIn(
  directory: WhoDirectory,
  options: { sets?: boolean; chapter?: boolean; keep?: TaskWhoKeepIds } = {},
  loading = false,
): TaskWhoChoices {
  const personNameOf = (userId: string) => personName(userId, directory);
  return {
    choices: taskWhoChoicesOf(directory, {
      sets: options.sets,
      chapter: options.chapter,
      keep: {
        sets: options.keep?.sets,
        people: (options.keep?.userIds ?? []).map((userId) => ({
          userId,
          name: personNameOf(userId),
        })),
      },
    }),
    directory,
    loading,
    personName: personNameOf,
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
  if (who.kind === "set") return taskWhoSetLabel(who.set, directory, false);
  return actionItemWhoLabel(who, nameOf);
}

/** The chip's finder's first line: everyone the meeting invites (#6449). */
export const TASK_PICKED_INVITED: WhoChoice = {
  kind: "role",
  id: ACTION_ITEM_INVITED_ID,
  name: MINUTES_DRAFT_COPY.everyoneInvited,
  mark: "chapter",
};

/** What a line of the chip's finder picks: Everyone invited, a set, or a person. */
export function taskPickedLineOf(choice: WhoChoice): TaskPickedLine {
  if (choice.kind === "role" && choice.id === ACTION_ITEM_INVITED_ID) {
    return { kind: "invited" };
  }
  const set = taskWhoSetOf(choice);
  return set ? { kind: "set", set } : { kind: "person", userId: choice.id };
}

/** What the chip's finder keeps listed: the set or the people it holds. */
export function taskPickedKeep(who: TaskPickedWho): TaskWhoKeepIds {
  if (who.kind === "set") return { sets: [who.set] };
  if (who.kind === "people") return { userIds: who.userIds };
  return {};
}

/**
 * Whom a task form for everyone leaves out (#8816), and whom of those the
 * officer added: the Left out row, and the chips beside Everyone.
 */
export interface TaskFormLeftOut {
  /** All of them, added or not, in the chapter's order. */
  listed: WhoLeftOut[];
  /** Still left out, each with Add. */
  out: WhoLeftOut[];
  /** Added to this task, each with its ×. */
  added: WhoLeftOut[];
}

/**
 * The Left out row's answer, or null where the form has none: the task isn't
 * for the chapter, its roles aren't read, or nobody is left out. Someone
 * added stays listed though their role was since switched on or deleted, so
 * a kept draft can still drop them.
 */
export function taskFormLeftOut(
  draft: TaskFormDraft,
  directory: WhoDirectory,
): TaskFormLeftOut | null {
  const chapter = taskFormChapter(draft);
  if (!chapter || !directory.everyoneKnown) return null;
  const entries = taskWhoAdded(chapter);
  const added = entries.map((entry): WhoLeftOut => {
    const listed = directory.leftOut.find((each) => each.entry === entry);
    if (listed) return listed;
    const role = directory.sets.get(entry);
    return {
      entry,
      name:
        role?.name ??
        (entry === NO_BASE_ROLE_ENTRY ? NO_BASE_ROLE_LABEL : "Removed role"),
      color: role?.color ?? null,
      memberIds: role?.memberIds ?? [],
    };
  });
  const listed = [
    ...directory.leftOut,
    ...added.filter((each) => !directory.leftOut.includes(each)),
  ];
  if (listed.length === 0) return null;
  return {
    listed,
    out: listed.filter((each) => !entries.includes(each.entry)),
    added,
  };
}

/** One of them as its chip says it: "Alumni 62". */
export function taskLeftOutLabel(each: WhoLeftOut): string {
  return each.memberIds.length > 0
    ? `${each.name} ${each.memberIds.length}`
    : each.name;
}

/** Whether the task form's People finder shows a line ticked. */
export function taskFormWhoPicked(
  draft: Pick<TaskFormDraft, "assigneeIds" | "audience" | "upForGrabs">,
  choice: WhoChoice,
): boolean {
  const line = taskWhoSetOf(choice);
  if (!line) return draft.assigneeIds.includes(choice.id);
  // Up for grabs with nobody picked, that is the chapter.
  const set = taskFormSet(draft) ?? taskFormChapter(draft);
  if (line.kind === "role" && set?.kind === "chapter") {
    return taskWhoAdded(set).includes(line.id);
  }
  return sameTaskWhoSet(line, set);
}

/**
 * A tick in the task form's People finder: a set replaces the people, and a
 * person replaces the set, so a role ticked while the task is for Everyone
 * narrows it to that role, as it does on an event; Left out's Add is what
 * adds one to Everyone (#8816), and unticking it here puts it back. An edit
 * gives the task to one person, so there a new pick replaces them.
 */
export function toggleTaskFormWho(
  draft: TaskFormDraft,
  choice: WhoChoice,
  on: boolean,
  { oneOnly = false }: { oneOnly?: boolean } = {},
): TaskFormDraft {
  const line = taskWhoSetOf(choice);
  if (line) {
    if (on) return withTaskFormAudience(draft, line);
    return line.kind === "role" && taskFormSet(draft)?.kind === "chapter"
      ? withTaskFormLeftOut(draft, line.id, false)
      : withoutTaskFormAudience(draft);
  }
  if (!on) return withoutTaskFormPerson(draft, choice.id);
  return oneOnly
    ? { ...draft, assigneeIds: [choice.id], audience: null }
    : withTaskFormPerson(draft, choice.id);
}

/** What a finder keeps listed for a set: it, and whom the chapter's adds. */
export function taskWhoSetKeep(set: TaskWhoSet): TaskWhoSet[] {
  return [
    set,
    ...(set.kind === "chapter"
      ? taskWhoAdded(set).map((id) => ({ kind: "role" as const, id }))
      : []),
  ];
}

/** What the task form's People finder keeps listed: its set and people. */
export function taskFormKeep(
  draft: Pick<TaskFormDraft, "assigneeIds" | "audience" | "upForGrabs">,
): TaskWhoKeepIds {
  const set = taskFormSet(draft) ?? taskFormChapter(draft);
  return {
    sets: set ? taskWhoSetKeep(set) : [],
    userIds: draft.assigneeIds,
  };
}
