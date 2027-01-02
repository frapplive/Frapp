"use client";

import { useState } from "react";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import { postFromForm } from "@repo/chat-core/create-form";
import type { DispatchResult, TaskInput } from "@repo/chat-core/dispatch";
import { calendarFormKey } from "@repo/chat-core/event-form";
import type { ActionFailure } from "@repo/chat-core/failed-send-notice";
import { formProblemText } from "@repo/chat-core/points-input";
import {
  postingFormDraftOf,
  postingFormSave,
  postingFormStoredOf,
  TASK_FORM_LABELS,
  taskFormChapter,
  taskFormDraftFrom,
  taskFormDraftOf,
  taskFormDraftOfSeed,
  taskFormRows,
  taskFormSave,
  taskFormSeriesLine,
  taskFormOneOff,
  taskFormSet,
  taskFormSetRemovable,
  taskFormUnmet,
  taskFormWhose,
  withTaskFormDefaults,
  type PostingFormEdit,
  type PostingFormStored,
  type TaskFormBody,
  type TaskFormDraft,
  type TaskFormEdit,
  type TaskFormField,
  type TaskFormMode,
  type TaskFormSeed,
  type TaskFormStored,
} from "@repo/chat-core/task-form";
import {
  ACT_COPY,
  AI_SUGGESTION_COPY,
  can,
  COMPOSER_CARD_WORDS,
  CREATE_CARD_WORDS,
  MINUTES_PAGE_COPY,
  TASK_SERIES_SCOPE_COPY,
  TASK_SUBTASKS_MAX,
} from "@repo/validation";
import { taskFormComposerCard } from "./composer-form-cards";
import {
  keepCreateDraft,
  keptCreateDraft,
  useCreateDraft,
} from "./create-drafts";
import type { MinutesTaskRow } from "./event-minutes";
import {
  actionItemFormSeed,
  actionItemTaskRefusal,
  useMinutesItemTask,
} from "./minutes-page";
import { POSTING_PAGE_WORDS } from "./posting-page";
import {
  suggestedTaskRefusal,
  suggestionEditsFromForm,
} from "./suggested-task-card";
import {
  checkSeededTaskForm,
  createTaskFromForm,
  postOpenTaskFromForm,
  savePostingEdit,
  saveTaskEdit,
  submitSeededTaskForm,
  taskFormFirstDue,
  taskFormNewStep,
  taskFormStages,
  type TaskFormProblem,
  type TaskFormToast,
  type TaskFormTrackPrefix,
} from "./task-form-submit";
import {
  taskDuplicateSeed,
  taskFormStoredOfRow,
  type TaskRowModel,
} from "./task-page";
import {
  taskFormKeep,
  taskFormLeftOut,
  taskWhoSetHint,
  useTaskWhoChoices,
} from "./task-who-finder";
import type { TaskSuggestionEdits } from "./use-ai-suggestions";
import { useActiveChapterId } from "./use-frapp-client";
import { useMemberDisplayNames } from "./use-members";
import {
  useCreateOpenTask,
  useUpdateOpenTask,
  type OpenTask,
} from "./use-open-tasks";
import { usePointWords } from "./use-point-words";
import { useSaveFailure } from "./use-failure-line";
import { useTaskPage } from "./use-task-page";
import { useCreateTask, useUpdateTask } from "./use-tasks";
import { useMyPermissions, useViewerUserId } from "./use-user";
import { useWhoDirectory } from "./use-who-directory";

/**
 * The task form's state and saves, for web's `tasks/task-form.tsx` and the
 * phone's `tasks/task-form-screen.tsx`. One hook per job (New task, a
 * suggestion's or an action item's form, Edit, a posting's Edit), each
 * answering a {@link TaskFormModel} its app draws, and
 * {@link useTaskFormFields} for what the drawn rows read. The draft and its
 * rules are `@repo/chat-core/task-form`'s.
 */

/** What an app lends the form: how it speaks, and whether it may write. */
export interface TaskFormKit {
  toast: (note: TaskFormToast) => void;
  track: TaskFormTrackPrefix;
  /** Reports a throw that came after a card's post went out. */
  report: (error: unknown) => void;
  /** The app's `usePaidWriteHold()`. */
  paid: { hold: string | null; loading: boolean };
}

/** A task form as its app draws it. */
export interface TaskFormModel {
  mode: TaskFormMode;
  heading: string;
  actionLabel: string;
  draft: TaskFormDraft;
  update: (next: TaskFormDraft) => void;
  problem: TaskFormProblem;
  hold: string | null;
  pending: boolean;
  /**
   * The form's action. `sent` is the draft to send when the press itself
   * changed it (the phone keeps a step still being typed).
   */
  onAction: (sent?: TaskFormDraft) => void;
  onClose: () => void;
  restored: boolean;
  onDiscard: () => void;
  failure: ActionFailure | null;
  changed: boolean;
  /** A one-off task starts no series on an edit. */
  repeatEditable: boolean;
  /** The task's From by its read's name, when the viewer isn't in it. */
  fromName: string | null;
  /** Edit: how many others a task given to several people is also on. */
  others?: number;
}

/** Where a new task's card goes, when New task opens from a conversation. */
export interface TaskFormChat {
  channelId: string;
  post: (input: TaskInput) => Promise<DispatchResult>;
  /** The plus's own rules: a role, a module, the connection. */
  hold?: { refused: string | null; loading: boolean };
  /**
   * Puts one person's task in the composer as a card instead of giving it
   * (#8187): it is made when that message is sent. A task for several
   * people has no card, so it is still given at once.
   */
  stage?: (card: ComposerCard | null) => void;
  /** The waiting card's draft, opened again by its pencil: Edit task. */
  editing?: TaskFormDraft;
}

/** A task's Duplicate (#7897): New task filled in from it. */
export interface TaskFormDuplicate {
  taskId: string;
  seed: TaskFormSeed;
}

/**
 * What a task's Duplicate opens New task on, once its page has read it. The
 * form keeps what it opens on, so `duplicate` waits for the group's people
 * and the viewer's From choices rather than opening on half of them.
 */
export function useTaskDuplicate(taskId: string): {
  page: ReturnType<typeof useTaskPage>;
  duplicate: TaskFormDuplicate | null;
} {
  const page = useTaskPage(taskId);
  const who = useWhoDirectory();
  const [now] = useState(() => new Date());
  const waits =
    page.status !== "ready" || page.peopleReading || who.sets === "loading";
  return {
    page,
    duplicate: waits
      ? null
      : {
          taskId,
          seed: taskDuplicateSeed(
            page.task,
            page.people?.rows.map((person) => person.userId) ?? [],
            now,
            (entry) => who.followers.some((choice) => choice.entry === entry),
          ),
        },
  };
}

/**
 * New task. From Calendar it gives the task out or puts it up for grabs;
 * from a conversation (`chat`) one person's task posts its card or waits in
 * the composer, and several people's copies are made without one (the API
 * posts none for a group).
 */
export function useNewTaskForm(
  kit: TaskFormKit,
  {
    chat,
    prefill,
    duplicate,
    viewerId: givenViewerId,
    onClose,
  }: {
    chat?: TaskFormChat;
    prefill?: Parameters<typeof taskFormDraftFrom>[0];
    /** Kept under its own key, so it never takes Calendar's blank draft. */
    duplicate?: TaskFormDuplicate;
    /** The conversation's viewer, so the plus's Draft mark finds this draft. */
    viewerId?: string | null;
    onClose: () => void;
  },
): TaskFormModel {
  const { toast, track, report, paid } = kit;
  const ownViewerId = useViewerUserId();
  const viewerId = givenViewerId !== undefined ? givenViewerId : ownViewerId;
  const chapterId = useActiveChapterId();
  const create = useCreateTask();
  const createOpen = useCreateOpenTask();
  const { nameFor } = useMemberDisplayNames();
  const kept = useCreateDraft<TaskFormDraft>(
    {
      viewerId,
      channelId: duplicate
        ? `duplicate:${duplicate.taskId}`
        : (chat?.channelId ?? calendarFormKey(chapterId, prefill?.due)),
      onDone: onClose,
      editing: chat?.editing,
    },
    "task",
    () =>
      duplicate
        ? taskFormDraftOfSeed(duplicate.seed)
        : taskFormDraftFrom(prefill),
  );
  // A draft kept by an older build lacks the newer rows' fields.
  const draft = withTaskFormDefaults(kept.draft);
  const [problem, setProblem] = useState<TaskFormProblem>(null);
  const editing = chat?.editing !== undefined;
  // One person's task waits in the composer as a card (#8187); a task for
  // several people, or a role, is given at once with no card.
  const stages = Boolean(chat?.stage) && taskFormStages(draft, new Date());
  // Made at once from Edit task, the card it was is taken out of the box.
  const madeInstead = () => {
    if (editing) chat?.stage?.(null);
  };

  const submit = (sent: TaskFormDraft = draft) => {
    const step = taskFormNewStep(sent, {
      inChat: Boolean(chat),
      canStage: Boolean(chat?.stage),
      now: new Date(),
    });
    if (step.kind === "refused") {
      setProblem(step.problem);
      return;
    }
    setProblem(null);
    if (step.kind === "open") {
      void kept.send(
        () =>
          postOpenTaskFromForm(step.body, {
            create: createOpen.mutateAsync,
            toast,
            track,
          }),
        sent,
      );
      return;
    }
    if (step.kind === "stage" && chat?.stage) {
      const stage = chat.stage;
      const card = taskFormComposerCard(
        step.input,
        nameFor(step.input.assignee_id),
        new Date(),
      );
      kept.stage((held) => stage({ ...card, draft: held }), sent);
      return;
    }
    if (step.kind === "post" && chat) {
      void kept.send(
        () =>
          postFromForm(
            () => chat.post(step.input),
            CREATE_CARD_WORDS.taskUnconfirmed,
            {
              report,
              lasting: (line) =>
                toast({ line, track: `${track}: line`, lasting: true }),
            },
          ),
        sent,
      );
      return;
    }
    if (step.kind === "create") {
      void kept.send(
        () =>
          createTaskFromForm(step.body, {
            create: create.mutateAsync,
            inChat: Boolean(chat),
            madeInstead,
            toast,
            track,
          }),
        sent,
      );
    }
  };

  return {
    // A task up for grabs posts no card, so a conversation's New task
    // gives to people only.
    mode: chat ? "chat" : "new",
    heading: editing
      ? COMPOSER_CARD_WORDS.editTitle.task
      : TASK_FORM_LABELS.newTitle,
    actionLabel: stages
      ? editing
        ? COMPOSER_CARD_WORDS.update
        : COMPOSER_CARD_WORDS.addToMessage
      : TASK_FORM_LABELS.give,
    draft,
    update: (next) => {
      setProblem(null);
      kept.update(next);
    },
    problem,
    hold:
      chat?.hold?.refused ??
      paid.hold ??
      (editing && !kept.touched ? COMPOSER_CARD_WORDS.unchanged : null),
    pending: kept.posting || paid.loading || (chat?.hold?.loading ?? false),
    onAction: submit,
    onClose: () => {
      // Closing Edit task drops its changes; the waiting card stays as it was.
      kept.drop();
      onClose();
    },
    restored: kept.restored,
    onDiscard: kept.discard,
    failure: kept.failure,
    changed: kept.changed,
    repeatEditable: true,
    fromName: null,
  };
}

/**
 * New task's form opened on what another place handed it, whose Create
 * task is that place's own save: a suggestion's accept, or an action
 * item's task. What is typed is kept while the app runs where the seed says
 * so (`seed.keptAs`), and lost when it is left where it doesn't.
 */
function useSeededTaskForm(
  { toast, track, paid }: TaskFormKit,
  {
    seed,
    mode,
    heading,
    save,
    refusal,
    onClose,
    onCreated,
  }: {
    seed: TaskFormSeed;
    mode: "suggestion" | "ask" | "action-item";
    heading: string;
    /** Saves what the form holds; answers the toast's line, throws when refused. */
    save: (body: TaskFormBody, draft: TaskFormDraft) => Promise<string>;
    refusal: (error: unknown) => string;
    onClose: () => void;
    onCreated: () => void;
  },
): TaskFormModel {
  const { keptAs } = seed;
  const viewerId = useViewerUserId();
  const [start] = useState<TaskFormDraft>(() => taskFormDraftOfSeed(seed));
  const [kept] = useState(() =>
    keptAs ? keptCreateDraft<TaskFormDraft>(viewerId, keptAs, "task") : null,
  );
  const [draft, setDraft] = useState(kept ?? start);
  const [restored, setRestored] = useState(!!kept);
  const keep = (next: TaskFormDraft | undefined) => {
    if (keptAs) keepCreateDraft(viewerId, keptAs, "task", next);
  };
  const [problem, setProblem] = useState<TaskFormProblem>(null);
  const [pending, setPending] = useState(false);
  const { failure, movePage, clear, say } = useSaveFailure(
    "task-form: not created",
    keptAs,
  );

  const submit = async (sent: TaskFormDraft = draft) => {
    const checked = checkSeededTaskForm(
      sent.upForGrabs ? taskFormOneOff(sent) : sent,
      start,
      new Date(),
    );
    if (!checked.ok) {
      setProblem(checked.problem);
      return;
    }
    setProblem(null);
    clear();
    setPending(true);
    try {
      const refused = await submitSeededTaskForm(checked.body, sent, {
        save,
        refusal,
        toast,
        track,
      });
      if (refused !== null) {
        say(refused, () => void submit(sent));
        return;
      }
      keep(undefined);
      movePage(onCreated);
    } finally {
      setPending(false);
    }
  };

  return {
    mode,
    heading,
    actionLabel: AI_SUGGESTION_COPY.accept,
    draft,
    update: (next) => {
      setProblem(null);
      setDraft(next);
      keep(next);
    },
    problem,
    hold: paid.hold,
    pending: pending || paid.loading,
    onAction: (sent) => void submit(sent),
    onClose,
    restored,
    onDiscard: () => {
      keep(undefined);
      setRestored(false);
      setDraft(start);
    },
    failure,
    // Cancel on Ask's own card leaves and keeps it, so it has nothing to ask.
    changed: mode !== "ask" && draft !== start,
    repeatEditable: true,
    fromName: null,
  };
}

/**
 * Change before creating (cutover 3B7, #7289; `spec/behavior/meetings.md`
 * § Suggested tasks): New task's own form, opened on the suggestion as its
 * card stood, whose Create task accepts the suggestion with exactly what
 * the form holds, so the task is made under the officer's permission, keeps
 * the minutes' id and is no longer offered.
 */
export function useSuggestionTaskForm(
  kit: TaskFormKit,
  {
    seed,
    mode = "suggestion",
    accept,
    onClose,
    onCreated,
  }: {
    seed: TaskFormSeed;
    /** Whose suggestion it is: a meeting's minutes', or Ask's. */
    mode?: "suggestion" | "ask";
    /** Accepts the suggestion with these fields; throws when refused. */
    accept: (task: TaskSuggestionEdits) => Promise<unknown>;
    onClose: () => void;
    onCreated: () => void;
  },
): TaskFormModel {
  return useSeededTaskForm(kit, {
    seed,
    mode,
    heading: mode === "ask" ? ACT_COPY.editing : TASK_FORM_LABELS.newTitle,
    save: async (body, draft) => {
      const { assigneeIds, upForGrabs } = draft;
      const audience =
        draft.audience === "invited"
          ? draft.audience
          : (taskFormSet(draft) ?? taskFormChapter(draft));
      await accept({
        ...suggestionEditsFromForm(body, { assigneeIds, audience, upForGrabs }),
        ...(mode === "ask" ? { followed_by: body.followed_by ?? null } : {}),
      });
      return AI_SUGGESTION_COPY.created;
    },
    refusal: suggestedTaskRefusal,
    onClose,
    onCreated,
  });
}

/**
 * Make a task, from a Not tasks yet row of posted minutes (#6062;
 * `spec/behavior/meetings.md` § Suggested tasks): New task's own form,
 * opened on the action item (its name, the people the minutes named, their
 * day), whose Create task makes it over the action-item route, so the task
 * links to the minutes by id and an item never gets two.
 */
export function useActionItemTaskForm(
  kit: TaskFormKit,
  {
    meetingId,
    row,
    keptAs,
    onClose,
    onCreated,
  }: {
    meetingId: string;
    row: Pick<MinutesTaskRow, "index" | "item">;
    /** Keeps what is typed under this name (`TaskFormSeed`). */
    keptAs?: string;
    onClose: () => void;
    onCreated: () => void;
  },
): TaskFormModel {
  const make = useMinutesItemTask(meetingId);
  const [seed] = useState(() => ({ ...actionItemFormSeed(row.item), keptAs }));
  return useSeededTaskForm(kit, {
    seed,
    mode: "action-item",
    heading: MINUTES_PAGE_COPY.tasks.makeTask,
    save: (body, draft) =>
      make.create(row, {
        title: body.title,
        assigneeIds: draft.assigneeIds,
        due: body.due_date ?? null,
      }),
    refusal: actionItemTaskRefusal,
    onClose,
    onCreated,
  });
}

/** What saving an Edit decides, for a task or a posting (`Save`). */
type EditSave<Save> =
  | { kind: "refused"; field: TaskFormField; problem: string }
  | { kind: "unchanged" }
  | Save;

/**
 * What Edit on a task and on a posting share: the kept draft, a refusal
 * under its row, and closing without a write when nothing changed. `go`
 * sends what did.
 */
function useKeptEdit<Save extends { kind: "save" }>(
  { paid }: TaskFormKit,
  {
    channelId,
    blank,
    save,
    go,
    onClose,
  }: {
    channelId: string;
    blank: () => TaskFormDraft;
    save: (draft: TaskFormDraft, now: Date) => EditSave<Save>;
    /** `sent` is the draft Save took, which a refused write puts back. */
    go: (saved: Save, sent: TaskFormDraft) => void;
    onClose: () => void;
  },
) {
  const viewerId = useViewerUserId();
  const kept = useCreateDraft<TaskFormDraft>(
    { viewerId, channelId, onDone: onClose },
    "task",
    blank,
  );
  const draft = withTaskFormDefaults(kept.draft);
  const [problem, setProblem] = useState<TaskFormProblem>(null);
  const send = (
    run: () => Promise<ActionFailure | null>,
    sent: TaskFormDraft,
  ) => void kept.send(run, sent);
  const close = () => {
    kept.drop();
    onClose();
  };
  const submit = (sent: TaskFormDraft = draft) => {
    const saved = save(sent, new Date());
    if (saved.kind === "refused") {
      setProblem({ field: saved.field, text: saved.problem });
      return;
    }
    setProblem(null);
    if (saved.kind === "unchanged") close();
    else go(saved, sent);
  };
  return {
    send,
    form: {
      actionLabel: TASK_FORM_LABELS.save,
      draft,
      update: (next: TaskFormDraft) => {
        setProblem(null);
        kept.update(next);
      },
      problem,
      hold: paid.hold,
      pending: kept.posting || paid.loading,
      onAction: submit,
      onClose: close,
      restored: kept.restored,
      onDiscard: kept.discard,
      failure: kept.failure,
      changed: kept.changed,
    },
  };
}

/** The words of This task or All upcoming tasks, for `SeriesQuestion`. */
const TASK_SERIES_QUESTION_WORDS = {
  title: TASK_SERIES_SCOPE_COPY.saveTitle,
  thisOne: TASK_SERIES_SCOPE_COPY.thisTask,
  upcoming: TASK_SERIES_SCOPE_COPY.allUpcoming,
  upcomingNote: TASK_FORM_LABELS.seriesUpcomingNote,
} as const;

/** What an app's `SeriesQuestion` is given. */
export interface TaskSeriesQuestion {
  open: boolean;
  line: string;
  thisDay: string;
  words: typeof TASK_SERIES_QUESTION_WORDS;
  onCancel: () => void;
  onPick: (scope: "instance" | "series") => void;
}

/**
 * Edit, the same form, from a task's page: it sends only what changed. On
 * the copy of a repeating task still to come it asks This task or All
 * upcoming tasks (`taskSaveScope`), the server's `instance` and `series`,
 * which the app draws from `question`.
 */
export function useEditTaskForm(
  kit: TaskFormKit,
  { task, onClose }: { task: TaskRowModel; onClose: () => void },
): { form: TaskFormModel; question: TaskSeriesQuestion } {
  const update = useUpdateTask();
  // The task as Edit opened it: a refetch mid-edit (someone else's rename)
  // must not make a field this form never touched read as changed.
  const [stored] = useState<TaskFormStored>(() => taskFormStoredOfRow(task));
  const [asking, setAsking] = useState<{
    body: TaskFormEdit;
    sent: TaskFormDraft;
  } | null>(null);
  const write = (body: TaskFormEdit, scope: "instance" | "series") => () =>
    saveTaskEdit(task, body, scope, {
      update: update.mutateAsync,
      toast: kit.toast,
    });
  const { form, send } = useKeptEdit<{
    kind: "save";
    scope: "instance" | "series" | "ask";
    body: TaskFormEdit;
  }>(kit, {
    channelId: `edit:${task.id}`,
    blank: () => taskFormDraftOf(stored),
    save: (draft, now) =>
      taskFormSave(
        stored,
        draft,
        { status: task.displayStatus ?? "TODO", series: task.series },
        now,
      ),
    go: (saved, sent) => {
      if (saved.scope === "ask") setAsking({ body: saved.body, sent });
      else send(write(saved.body, saved.scope), sent);
    },
    onClose,
  });
  return {
    form: {
      ...form,
      mode: "edit",
      heading: TASK_FORM_LABELS.editTitle,
      repeatEditable: stored.recurrence_rule !== null,
      fromName: task.followedByName,
      others: (task.group?.total ?? 1) - 1,
    },
    question: {
      open: asking !== null,
      line: taskFormSeriesLine(form.draft),
      thisDay: task.dueDate ?? task.createdAt ?? new Date().toISOString(),
      words: TASK_SERIES_QUESTION_WORDS,
      onCancel: () => setAsking(null),
      onPick: (scope) => {
        setAsking(null);
        if (asking) send(write(asking.body, scope), asking.sent);
      },
    },
  };
}

/**
 * Edit on a task up for grabs (#7840), the same form in `posting` mode:
 * name, due (which it keeps), points, proof and details, sending only what
 * changed (`PATCH /v1/open-tasks/:id`). A claim that got there first (a
 * 409) says so and goes back to the page, which says it is no longer up for
 * grabs.
 */
export function useEditPostingForm(
  kit: TaskFormKit,
  { posting, onClose }: { posting: OpenTask; onClose: () => void },
): TaskFormModel {
  const update = useUpdateOpenTask();
  // The posting as Edit opened it, so a refetch mid-edit changes nothing.
  const [stored] = useState<PostingFormStored>(() =>
    postingFormStoredOf(posting),
  );
  const { form, send } = useKeptEdit<{
    kind: "save";
    body: PostingFormEdit;
  }>(kit, {
    channelId: `edit-posting:${posting.id}`,
    blank: () => postingFormDraftOf(stored),
    save: (draft, now) => postingFormSave(stored, draft, now),
    go: (saved, sent) =>
      send(
        () =>
          savePostingEdit(posting.id, saved.body, {
            update: update.mutateAsync,
            toast: kit.toast,
          }),
        sent,
      ),
    onClose,
  });
  return {
    ...form,
    mode: "posting",
    heading: POSTING_PAGE_WORDS.editTitle,
    repeatEditable: false,
    fromName: null,
  };
}

/** The steps with one more typed, or `null` when it is blank or they are full. */
export function withTypedStep(
  steps: readonly string[],
  typed: string,
): string[] | null {
  const step = typed.trim();
  return step && steps.length < TASK_SUBTASKS_MAX ? [...steps, step] : null;
}

/** What the form's drawn rows read: which show, who it can go to, its words. */
export function useTaskFormFields({
  mode,
  draft,
  problem,
  hold,
  repeatEditable,
  others = 0,
}: Pick<
  TaskFormModel,
  "mode" | "draft" | "problem" | "hold" | "repeatEditable" | "others"
>) {
  const words = usePointWords();
  const viewerId = useViewerUserId();
  const permissions = useMyPermissions().data?.permissions;
  const rows = taskFormRows(mode, draft, {
    managesTasks: can("tasks:manage", permissions),
    repeatEditable,
  });
  // People's finder: the chapter, its tiers, roles and classes, then its
  // people, where the task can go to a set (2026-12-17).
  const who = useTaskWhoChoices({
    sets: rows.peopleSets,
    keep: taskFormKeep(draft),
  });
  const set = rows.grabs
    ? (taskFormSet(draft) ?? taskFormChapter(draft))
    : taskFormSet(draft);
  return {
    words,
    rows,
    who,
    whose: taskFormWhose(draft, viewerId),
    /**
     * The set the task is for. Up for grabs with nobody picked, that is the
     * chapter, which `setRemovable` says has no ×.
     */
    set,
    setRemovable: taskFormSetRemovable(draft),
    /** Whom Everyone leaves out, and whom the officer added (#8816). */
    leftOut: rows.leftOut ? taskFormLeftOut(draft, who.directory) : null,
    /**
     * How many get a copy, or may claim it, once the chapter is read. On
     * Edit, who else has it: all but who is on everyone's copy.
     */
    reach: others
      ? TASK_FORM_LABELS.othersHaveIt(others)
      : set && !who.loading
        ? taskWhoSetHint(set, who.directory, rows.grabs)
        : null,
    followers: useWhoDirectory().followers,
    unmet: hold ?? taskFormUnmet(draft),
    /** The refusal on any of these rows, points' in the chapter's word (#7551). */
    problemOf: (...fields: TaskFormField[]) =>
      problem && fields.includes(problem.field)
        ? formProblemText(problem, words)
        : null,
    firstDue: taskFormFirstDue(draft),
    // The cursor starts in the name only on a blank new task: a form opened
    // on something already written is opened to change one thing in it.
    startsInName: (mode === "new" || mode === "chat") && !draft.title.trim(),
  };
}
