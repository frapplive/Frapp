import { useCallback, useMemo, useRef, useState } from "react";
import type { WhoChoice, WhoSubmit } from "./event-who-choices";
import { useTaskWhoChoices } from "./task-who-finder";
import type { TaskPage } from "./use-task-page";
import { useAddToTaskGroup } from "./use-tasks";

/**
 * Add people on a group task's page (#8303), web's popover and the phone's
 * bubble alike: the finder New task uses, for people only, over the task's
 * People. Each person added gets a copy of their own
 * (`spec/behavior/tasks.md` § Tasks for everyone, Add members). The picks go
 * together on Add, so closing the finder any other way adds no one.
 */
export const TASK_ADD_PEOPLE_WORDS = {
  open: "Add people",
  /** The heading over the people who already have it, ticked and fixed. */
  onThisTask: "On this task",
  add: (count: number) => (count > 0 ? `Add ${count}` : "Add"),
  /** Add's hover word before anyone is picked. */
  unmet: "Nobody picked",
  failed: "Couldn't add them. Try again.",
  added: (count: number) =>
    // Every pick was given it meanwhile, from another phone or the web.
    count === 0
      ? "They were already on this task"
      : `Added ${count === 1 ? "1 person" : `${count} people`} to this task`,
} as const;

/**
 * The finder's lines: who can be added, then who already has the task under
 * their own heading, each by name as the finder lists them.
 */
export function addPeopleLines(
  choices: readonly WhoChoice[],
  onTask: ReadonlySet<string>,
): WhoChoice[] {
  const people = choices.filter((choice) => choice.kind === "person");
  return [
    ...people
      .filter((person) => !onTask.has(person.id))
      .map((person) => ({ ...person, section: undefined })),
    ...people
      .filter((person) => onTask.has(person.id))
      .map((person) => ({
        ...person,
        section: TASK_ADD_PEOPLE_WORDS.onThisTask,
      })),
  ];
}

export interface TaskAddPeople {
  /** Whether Add people shows: an officer's group task someone isn't on. */
  offered: boolean;
  choices: WhoChoice[];
  loading: boolean;
  /** Ticked: a pick, or someone who already has the task. */
  picked: (choice: WhoChoice) => boolean;
  /** Already on the task, so their line is fixed. */
  held: (choice: WhoChoice) => boolean;
  toggle: (choice: WhoChoice, on: boolean) => void;
  submit: WhoSubmit;
  /** The finder closed without Add: the picks go. */
  dismiss: () => void;
}

export function useTaskAddPeople(
  page: Extract<TaskPage, { status: "ready" }>,
  {
    hold,
    say,
  }: {
    /** Why a paid write can't be made right now, or null (`paidWriteHold`). */
    hold: string | null;
    /**
     * Says what was added, once the page's People has them; or that it
     * failed, when the finder was closed before the answer.
     */
    say: (line: string) => void;
  },
): TaskAddPeople {
  const { id, groupId } = page.task;
  const rows = page.people?.rows;
  const forOfficer = page.canManage && groupId !== null && rows !== undefined;
  const onTask = useMemo(
    () => new Set((rows ?? []).map((person) => person.userId)),
    [rows],
  );
  const who = useTaskWhoChoices({
    sets: false,
    enabled: forOfficer,
    // An alumnus given it before they left is on it still.
    keep: { userIds: [...onTask] },
  });
  const choices = useMemo(
    () => addPeopleLines(who.choices, onTask),
    [who.choices, onTask],
  );
  const add = useAddToTaskGroup();
  const { mutateAsync, isPending } = add;
  const [picks, setPicks] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState(false);
  // Which opening of the finder is on screen, so an Add knows if its own went.
  const opening = useRef(0);
  // A pick given the task meanwhile, or no longer active, neither counts nor
  // goes: the API turns away the whole list for one person who left.
  const active = new Set(who.directory.activeIds);
  const adding = [...picks].filter(
    (userId) => !onTask.has(userId) && active.has(userId),
  );

  const toggle = useCallback(
    (choice: WhoChoice, on: boolean) => {
      if (isPending || onTask.has(choice.id)) return;
      setFailed(false);
      setPicks((now) => {
        const next = new Set(now);
        if (on) next.add(choice.id);
        else next.delete(choice.id);
        return next;
      });
    },
    [isPending, onTask],
  );
  const dismiss = () => {
    opening.current += 1;
    setPicks(new Set());
    setFailed(false);
  };

  return {
    offered:
      forOfficer &&
      (who.loading || who.directory.activeIds.some((one) => !onTask.has(one))),
    choices,
    loading: who.loading,
    picked: (choice) => onTask.has(choice.id) || picks.has(choice.id),
    held: (choice) => onTask.has(choice.id),
    toggle,
    submit: {
      label: TASK_ADD_PEOPLE_WORDS.add(adding.length),
      track: "task-add-people: add",
      unmet: hold ?? (adding.length === 0 ? TASK_ADD_PEOPLE_WORDS.unmet : null),
      pending: isPending,
      problem: failed ? TASK_ADD_PEOPLE_WORDS.failed : null,
      onPress: async () => {
        setFailed(false);
        const mine = opening.current;
        try {
          const { added } = await mutateAsync({ id, assigneeIds: adding });
          if (mine === opening.current) setPicks(new Set());
          say(TASK_ADD_PEOPLE_WORDS.added(added.length));
          return true;
        } catch {
          if (mine === opening.current) setFailed(true);
          else say(TASK_ADD_PEOPLE_WORDS.failed);
          return false;
        }
      },
    },
    dismiss,
  };
}
