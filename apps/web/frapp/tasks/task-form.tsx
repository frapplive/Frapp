"use client";

import { useState } from "react";
import * as Sentry from "@sentry/nextjs";
import { postFromForm } from "@repo/chat-core/create-form";
import type { DispatchResult, TaskInput } from "@repo/chat-core/dispatch";
import {
  checkTaskForm,
  TASK_FORM_LABELS,
  TASK_FORM_PROOF_CHOICES,
  taskFormDraftFrom,
  taskFormDraftOfSeed,
  taskFormDraftOf,
  taskFormCreate,
  taskFormSave,
  postingFormDraftOf,
  postingFormSave,
  postingFormStoredOf,
  withTaskFormDefaults,
  taskFormUnmet,
  taskFormSeriesLine,
  taskFormSet,
  withoutTaskFormAudience,
  withoutTaskFormPerson,
  withTaskFormDue,
  type TaskFormBody,
  type PostingFormStored,
  type TaskFormDraft,
  type TaskFormEdit,
  type TaskFormField,
  type TaskFormStored,
  type TaskFormSeed,
  type TaskFormMode,
  taskFormRows,
} from "@repo/chat-core/task-form";
import {
  useActiveChapterId,
  useCreateTask,
  useMemberDisplayNames,
  useMyPermissions,
  useAcceptAiSuggestion,
  useCreateOpenTask,
  useUpdateOpenTask,
  useUpdateTask,
  useViewerUserId,
  type AiSuggestionGuess,
  type OpenTask,
} from "@repo/hooks";
import { POSTING_PAGE_WORDS } from "@repo/hooks/posting-page";
import { claimLost } from "@repo/hooks/open-task-lines";
import {
  suggestedTaskRefusal,
  suggestionEditsFromForm,
} from "@repo/hooks/suggested-task-card";
import { useCreateDraft } from "@repo/hooks/create-drafts";
import { taskFormComposerCard } from "@repo/hooks/composer-form-cards";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import type { MinutesTaskRow } from "@repo/hooks/event-minutes";
import {
  actionItemFormSeed,
  actionItemTaskRefusal,
  useMinutesItemTask,
} from "@repo/hooks/minutes-tabs-view";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  TASK_WHO_FINDER_WORDS,
  taskFormKeep,
  taskFormWhoPicked,
  taskWhoSetHint,
  taskWhoSetLabel,
  toggleTaskFormWho,
  useTaskWhoChoices,
} from "@repo/hooks/task-who-finder";
import { taskFormStoredOfRow, type TaskRowModel } from "@repo/hooks/task-page";
import {
  fromPickerOptions,
  FROM_JUST_YOU,
} from "@repo/hooks/task-follower-choices";
import { useWhoDirectory } from "@repo/hooks/use-who-directory";
import {
  AI_SUGGESTION_COPY,
  can,
  CREATE_CARD_WORDS,
  MINUTES_PAGE_COPY,
  TASK_SERIES_SCOPE_COPY,
  TASK_SUBTASK_TITLE_MAX_LENGTH,
  TASK_SUBTASKS_MAX,
  TASK_TITLE_MAX_LENGTH,
  taskFirstDue,
  taskSeriesBody,
  type TaskProofKind,
  COMPOSER_CARD_WORDS,
} from "@repo/validation";
import { calendarFormKey } from "@repo/chat-core/event-form";
import { RepeatPicker } from "../calendar/repeat-picker";
import { SeriesQuestion } from "../calendar/series-question";
import { WhoFinder } from "../calendar/who-finder";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { DateField } from "../ui/date-field";
import { TextArea, TextField } from "../ui/field";
import { Face } from "../ui/face";
import {
  FormPane,
  FormTitle,
  PropertyRow,
  useFocusFirst,
} from "../ui/form-pane";
import { IconButton } from "../ui/icon-button";
import { Picker } from "../ui/picker";
import { Choice } from "../ui/segments";
import { Switch } from "../ui/switch";
import { TimeField } from "../ui/time-field";
import { toast } from "../ui/toast";
import { useUnsavedGuard } from "../ui/unsaved-guard";
import { usePointWords } from "@repo/hooks/use-point-words";
import { formProblemText } from "@repo/chat-core/points-input";
import { S } from "../ui/symbol";

type Problem = { field: TaskFormField; text: string } | null;

/** Where a new task's card goes, when New task opens from a conversation. */
export type TaskFormChat = {
  channelId: string;
  post: (input: TaskInput) => Promise<DispatchResult>;
  /**
   * Puts one person's task in the composer as a card instead of giving it
   * (#8187): it is made when that message is sent. A task for several
   * people has no card, so it is still given at once.
   */
  stage?: (card: ComposerCard | null) => void;
  /** The waiting card's draft, opened again by its pencil: Edit task. */
  editing?: TaskFormDraft;
};

/**
 * New task (R15Calendar, cutover 3A9, #7008): "the same shape as an
 * event". People, Due (a day, then Add a time), Repeats, Proof (None, Photo
 * or Link), Points and details; Give stays grey until there is a name and
 * someone it's for. From Calendar (`/events?new=task`) or chat's plus
 * (`chat`), where one person's task posts its card; several people's
 * copies are made without one (the API posts none for a group). The phone's
 * twin is `apps/mobile/frapp/tasks/task-form-screen.tsx`; both hold
 * `@repo/chat-core/task-form`'s draft.
 */
export function NewTaskPane({
  chat,
  prefill,
  duplicate,
  viewerId: givenViewerId,
  onClose,
  back,
  width,
}: {
  chat?: TaskFormChat;
  prefill?: Parameters<typeof taskFormDraftFrom>[0];
  /**
   * A task's Duplicate (#7897): New task filled in from it, kept under its
   * own key so it never takes Calendar's blank draft.
   */
  duplicate?: { taskId: string; seed: TaskFormSeed };
  /** The conversation's viewer, so the plus's Draft mark finds this draft. */
  viewerId?: string | null;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
  width?: "side" | "fill";
}) {
  const ownViewerId = useViewerUserId();
  const viewerId = givenViewerId !== undefined ? givenViewerId : ownViewerId;
  const chapterId = useActiveChapterId();
  const create = useCreateTask();
  const createOpen = useCreateOpenTask();
  const paid = usePaidWriteHold();
  const kept = useCreateDraft<TaskFormDraft>(
    {
      viewerId,
      channelId: duplicate
        ? `duplicate:${duplicate.taskId}`
        : (chat?.channelId ?? calendarFormKey(chapterId)),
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
  const [problem, setProblem] = useState<Problem>(null);
  const { nameFor } = useMemberDisplayNames();
  const editing = chat?.editing !== undefined;
  // One person's task waits in the composer as a card (#8187); a task for
  // several people, or a role, is given at once with no card.
  const preview = chat?.stage
    ? taskFormCreate({ ...draft, upForGrabs: false }, new Date())
    : null;
  const stages =
    preview !== null &&
    (!preview.ok ||
      (preview.value.route !== "open-tasks" &&
        Boolean(preview.value.body.assignee_id)));
  // Made at once from Edit task, the card it was is taken out of the box.
  const madeInstead = () => {
    if (editing) chat?.stage?.(null);
  };

  const submit = () => {
    const checked = taskFormCreate(
      chat ? { ...draft, upForGrabs: false } : draft,
      new Date(),
    );
    if (!checked.ok) {
      setProblem({ field: checked.field, text: checked.problem });
      return;
    }
    setProblem(null);
    if (checked.value.route === "open-tasks") {
      const open = checked.value.body;
      void kept.send(async () => {
        try {
          await createOpen.mutateAsync(open);
          toast({
            line: TASK_FORM_LABELS.posted(open.title),
            track: "task-form: posted",
          });
          return null;
        } catch (error) {
          return errorCopy(error, CREATE_CARD_WORDS.postFailed);
        }
      });
      return;
    }
    const body = checked.value.body;
    if (chat?.stage && body.assignee_id) {
      const stage = chat.stage;
      const input: TaskInput = { ...body, assignee_id: body.assignee_id };
      const card = taskFormComposerCard(
        input,
        nameFor(body.assignee_id),
        new Date(),
      );
      kept.stage((held) => stage({ ...card, draft: held }));
      return;
    }
    if (chat && body.assignee_id) {
      const input: TaskInput = { ...body, assignee_id: body.assignee_id };
      void kept.send(() =>
        postFromForm(
          () => chat.post(input),
          CREATE_CARD_WORDS.taskUnconfirmed,
          {
            report: (error) =>
              Sentry.captureException(error, {
                tags: { plus_menu_form: "task" },
              }),
            lasting: (line) =>
              toast({ line, track: "task-form: line", lasting: true }),
          },
        ),
      );
      return;
    }
    void kept.send(async () => {
      try {
        await create.mutateAsync(body);
        madeInstead();
        toast({
          line:
            chat && body.assignee_ids
              ? TASK_FORM_LABELS.givenNoCard(body.assignee_ids.length)
              : TASK_FORM_LABELS.given(body.title),
          track: "task-form: given no card",
        });
        return null;
      } catch (error) {
        return errorCopy(error, CREATE_CARD_WORDS.postFailed);
      }
    });
  };

  return (
    <TaskFormFrame
      heading={
        editing ? COMPOSER_CARD_WORDS.editTitle.task : TASK_FORM_LABELS.newTitle
      }
      actionLabel={
        stages
          ? editing
            ? COMPOSER_CARD_WORDS.update
            : COMPOSER_CARD_WORDS.addToMessage
          : TASK_FORM_LABELS.give
      }
      draft={draft}
      // A task up for grabs posts no card, so a conversation's New task
      // gives to people only.
      mode={chat ? "chat" : "new"}
      update={(next) => {
        setProblem(null);
        kept.update(next);
      }}
      problem={problem}
      hold={
        paid.hold ??
        (editing && !kept.touched ? COMPOSER_CARD_WORDS.unchanged : null)
      }
      pending={kept.posting || paid.loading}
      onAction={submit}
      onClose={() => {
        // Closing Edit task drops its changes; the waiting card stays as it was.
        kept.drop();
        onClose();
      }}
      back={back}
      width={width}
      restored={kept.restored}
      onDiscard={kept.discard}
      failure={kept.failure}
      changed={kept.changed}
    />
  );
}

/** A suggested task as Change before creating opens it. */
export interface SuggestionFormSeed extends TaskFormSeed {
  suggestionId: string;
  /** What the card guessed, for the change log only. */
  guessed?: AiSuggestionGuess;
}

/**
 * Change before creating (cutover 3B7, #7289; `spec/behavior/meetings.md`
 * § Suggested tasks): New task's own form, opened on the suggestion as the
 * card stood, whose Create task accepts the suggestion with exactly what the
 * form holds, so the task is made under the officer's permission, keeps the
 * minutes' id and is no longer offered.
 */
export function SuggestionTaskPane({
  seed,
  onClose,
  onCreated,
  back,
}: {
  seed: SuggestionFormSeed;
  onClose: () => void;
  onCreated: () => void;
  back?: { to: string; onBack: () => void };
}) {
  const accept = useAcceptAiSuggestion();
  return (
    <SeededTaskPane
      seed={seed}
      mode="suggestion"
      heading={AI_SUGGESTION_COPY.change}
      pending={accept.isPending}
      save={async (body, draft) => {
        await accept.mutateAsync({
          id: seed.suggestionId,
          guessed: seed.guessed,
          task: suggestionEditsFromForm(body, draft),
        });
        return AI_SUGGESTION_COPY.created;
      }}
      refusal={suggestedTaskRefusal}
      onClose={onClose}
      onCreated={onCreated}
      back={back}
    />
  );
}

/**
 * Make a task, from a Not tasks row of posted minutes (#6062;
 * `spec/behavior/meetings.md` § Suggested tasks): New task's own form,
 * opened on the action item (its name, the people the minutes named, their
 * day), whose Create task makes it over the action-item route, so the task
 * links to the minutes by id and an item never gets two.
 */
export function ActionItemTaskPane({
  meetingId,
  row,
  onClose,
  onCreated,
  back,
}: {
  meetingId: string;
  row: Pick<MinutesTaskRow, "index" | "item">;
  onClose: () => void;
  onCreated: () => void;
  back?: { to: string; onBack: () => void };
}) {
  const make = useMinutesItemTask(meetingId);
  const [seed] = useState(() => actionItemFormSeed(row.item));
  return (
    <SeededTaskPane
      seed={seed}
      mode="action-item"
      heading={MINUTES_PAGE_COPY.tasks.makeTask}
      pending={make.pending}
      save={(body, draft) =>
        make.create(row, {
          title: body.title,
          assigneeIds: draft.assigneeIds,
          due: body.due_date ?? null,
        })
      }
      refusal={actionItemTaskRefusal}
      onClose={onClose}
      onCreated={onCreated}
      back={back}
    />
  );
}

/**
 * New task's form opened on what another place handed it, whose Create
 * task is that place's own save: a suggestion's accept, or an action
 * item's task. Nothing is kept as a draft: the place it came from still
 * holds it.
 */
function SeededTaskPane({
  seed,
  mode,
  heading,
  pending,
  save,
  refusal,
  onClose,
  onCreated,
  back,
}: {
  seed: TaskFormSeed;
  mode: "suggestion" | "action-item";
  heading: string;
  pending: boolean;
  /** Saves what the form holds; answers the toast's line, throws when refused. */
  save: (body: TaskFormBody, draft: TaskFormDraft) => Promise<string>;
  refusal: (error: unknown) => string;
  onClose: () => void;
  onCreated: () => void;
  back?: { to: string; onBack: () => void };
}) {
  const paid = usePaidWriteHold();
  const [start] = useState<TaskFormDraft>(() => taskFormDraftOfSeed(seed));
  const [draft, setDraft] = useState<TaskFormDraft>(start);
  const [changed, setChanged] = useState(false);
  const [problem, setProblem] = useState<Problem>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    // The day it opened on stands even once it has passed: the minutes'
    // own day for an older meeting, which the server takes (#6062).
    const checked = checkTaskForm(draft, new Date(), start);
    if (!checked.ok) {
      setProblem({ field: checked.field, text: checked.problem });
      return;
    }
    setProblem(null);
    setFailure(null);
    try {
      toast({
        line: await save(checked.value, draft),
        track: "task-form: name",
      });
      onCreated();
    } catch (error) {
      setFailure(refusal(error));
    }
  };

  return (
    <TaskFormFrame
      heading={heading}
      actionLabel={AI_SUGGESTION_COPY.accept}
      draft={draft}
      mode={mode}
      update={(next) => {
        setProblem(null);
        setChanged(true);
        setDraft(next);
      }}
      problem={problem}
      hold={paid.hold}
      pending={pending || paid.loading}
      onAction={() => void submit()}
      onClose={onClose}
      back={back}
      width="fill"
      restored={false}
      onDiscard={onClose}
      failure={failure}
      changed={changed}
    />
  );
}

/**
 * Edit, the same form, from a task's page (`/events?task=<id>&edit=1`): it
 * sends only what changed, to one person. On the copy of a repeating task
 * still to come it asks This task or All upcoming tasks
 * (`taskSaveScope`), the server's `instance` and `series`.
 */
export function EditTaskPane({
  task,
  onClose,
  openWho = false,
  width = "fill",
}: {
  task: TaskRowModel;
  onClose: () => void;
  /** Reassign (#8003): opens with the people picker open. */
  openWho?: boolean;
  /** Beside Calendar's list (#8003), or the page. */
  width?: "side" | "fill";
}) {
  const viewerId = useViewerUserId();
  const update = useUpdateTask();
  const paid = usePaidWriteHold();
  // The task as Edit opened it: a refetch mid-edit (someone else's rename)
  // must not make a field this form never touched read as changed.
  const [stored] = useState<TaskFormStored>(() => taskFormStoredOfRow(task));
  const kept = useCreateDraft<TaskFormDraft>(
    { viewerId, channelId: `edit:${task.id}`, onDone: onClose },
    "task",
    () => taskFormDraftOf(stored),
  );
  const draft = withTaskFormDefaults(kept.draft);
  const [problem, setProblem] = useState<Problem>(null);
  const [asking, setAsking] = useState<TaskFormEdit | null>(null);

  const send = (body: TaskFormEdit, scope: "instance" | "series") => {
    void kept.send(async () => {
      try {
        await update.mutateAsync({
          id: task.id,
          body: (scope === "series"
            ? taskSeriesBody(body)
            : body) as Parameters<typeof update.mutateAsync>[0]["body"],
        });
        toast({ line: TASK_FORM_LABELS.saved });
        return null;
      } catch (error) {
        return errorCopy(error);
      }
    });
  };

  const submit = () => {
    const saved = taskFormSave(
      stored,
      draft,
      { status: task.displayStatus ?? "TODO", series: task.series },
      new Date(),
    );
    if (saved.kind === "refused") {
      setProblem({ field: saved.field, text: saved.problem });
      return;
    }
    setProblem(null);
    if (saved.kind === "unchanged") {
      kept.drop();
      onClose();
      return;
    }
    if (saved.scope === "ask") {
      setAsking(saved.body);
      return;
    }
    send(saved.body, saved.scope);
  };

  return (
    <>
      <TaskFormFrame
        heading={TASK_FORM_LABELS.editTitle}
        actionLabel={TASK_FORM_LABELS.save}
        draft={draft}
        fromName={task.followedByName}
        update={(next) => {
          setProblem(null);
          kept.update(next);
        }}
        problem={problem}
        hold={paid.hold}
        pending={kept.posting || paid.loading}
        onAction={submit}
        onClose={() => {
          kept.drop();
          onClose();
        }}
        width={width}
        restored={kept.restored}
        onDiscard={kept.discard}
        failure={kept.failure}
        changed={kept.changed}
        openWho={openWho}
        mode="edit"
        repeatEditable={stored.recurrence_rule !== null}
      />
      <SeriesQuestion
        open={asking !== null}
        line={taskFormSeriesLine(draft)}
        thisDay={task.dueDate ?? task.createdAt ?? new Date().toISOString()}
        words={{
          title: TASK_SERIES_SCOPE_COPY.saveTitle,
          thisOne: TASK_SERIES_SCOPE_COPY.thisTask,
          upcoming: TASK_SERIES_SCOPE_COPY.allUpcoming,
          upcomingNote: TASK_FORM_LABELS.seriesUpcomingNote,
        }}
        onCancel={() => setAsking(null)}
        onPick={(scope) => {
          const body = asking;
          setAsking(null);
          if (body) send(body, scope);
        }}
      />
    </>
  );
}

/**
 * Edit on a task up for grabs (#7840), the same form in `posting` mode,
 * from its page (`/events?view=tasks&posting=<id>&edit=1`): name, due
 * (which it keeps), points, proof and details, sending only what changed
 * (`PATCH /v1/open-tasks/:id`). A claim that got there first (a 409) says
 * so and goes back to the page, which says it is no longer up for grabs.
 */
export function EditPostingPane({
  posting,
  onClose,
  width = "fill",
}: {
  posting: OpenTask;
  onClose: () => void;
  width?: "side" | "fill";
}) {
  const viewerId = useViewerUserId();
  const update = useUpdateOpenTask();
  const paid = usePaidWriteHold();
  // The posting as Edit opened it, so a refetch mid-edit changes nothing.
  const [stored] = useState<PostingFormStored>(() =>
    postingFormStoredOf(posting),
  );
  const kept = useCreateDraft<TaskFormDraft>(
    { viewerId, channelId: `edit-posting:${posting.id}`, onDone: onClose },
    "task",
    () => postingFormDraftOf(stored),
  );
  const draft = withTaskFormDefaults(kept.draft);
  const [problem, setProblem] = useState<Problem>(null);

  const submit = () => {
    const saved = postingFormSave(stored, draft, new Date());
    if (saved.kind === "refused") {
      setProblem({ field: saved.field, text: saved.problem });
      return;
    }
    setProblem(null);
    if (saved.kind === "unchanged") {
      kept.drop();
      onClose();
      return;
    }
    void kept.send(async () => {
      try {
        await update.mutateAsync({ id: posting.id, body: saved.body });
        toast({ line: POSTING_PAGE_WORDS.saved });
        return null;
      } catch (error) {
        if (claimLost(error)) {
          toast({ line: POSTING_PAGE_WORDS.claimedFirst });
          return null;
        }
        return errorCopy(error);
      }
    });
  };

  return (
    <TaskFormFrame
      heading={POSTING_PAGE_WORDS.editTitle}
      actionLabel={TASK_FORM_LABELS.save}
      draft={draft}
      update={(next) => {
        setProblem(null);
        kept.update(next);
      }}
      problem={problem}
      hold={paid.hold}
      pending={kept.posting || paid.loading}
      onAction={submit}
      onClose={() => {
        kept.drop();
        onClose();
      }}
      width={width}
      restored={kept.restored}
      onDiscard={kept.discard}
      failure={kept.failure}
      changed={kept.changed}
      mode="posting"
      repeatEditable={false}
    />
  );
}

/**
 * The one task form (#7976), for every job it does (`mode`): New task, a
 * conversation's New task, Edit and Change before creating. Which rows show
 * is `taskFormRows`, which the phone's form reads too.
 */
function TaskFormFrame({
  mode,
  heading,
  actionLabel,
  draft,
  update,
  problem,
  hold,
  pending,
  onAction,
  onClose,
  back,
  width,
  restored,
  onDiscard,
  failure,
  changed,
  fromName = null,
  repeatEditable = true,
  openWho = false,
}: {
  mode: TaskFormMode;
  heading: string;
  actionLabel: string;
  draft: TaskFormDraft;
  update: (next: TaskFormDraft) => void;
  problem: Problem;
  hold: string | null;
  pending: boolean;
  onAction: () => void;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
  width?: "side" | "fill";
  restored: boolean;
  onDiscard: () => void;
  failure: string | null;
  changed: boolean;
  /** A one-off task starts no series on an edit. */
  repeatEditable?: boolean;
  /** The task's From by its read's name, when the viewer isn't in it. */
  fromName?: string | null;
  /** The people picker starts open: a task's Reassign (#8003). */
  openWho?: boolean;
}) {
  const words = usePointWords();
  const guard = useUnsavedGuard({ changed });
  // The cursor starts in the name only on a blank new task: a form opened
  // on something already written is opened to change one thing in it.
  const titleRef = useFocusFirst(
    (mode === "new" || mode === "chat") && !draft.title.trim(),
  );
  const permissions = useMyPermissions().data?.permissions;
  const rows = taskFormRows(mode, draft, {
    managesTasks: can("tasks:manage", permissions),
    repeatEditable,
  });
  const grabs = rows.grabs;
  // People's finder: the chapter, its tiers, roles and classes, then its
  // people, where the task can go to a set (2026-12-17).
  const who = useTaskWhoChoices({
    sets: rows.peopleSets,
    keep: taskFormKeep(draft),
  });
  const set = taskFormSet(draft);
  const followers = useWhoDirectory().followers;
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  const unmet = hold ?? taskFormUnmet(draft);
  // A refused points field says so in the chapter's word (#7551).
  const problemOf = (field: TaskFormField) =>
    problem?.field === field ? formProblemText(problem, words) : null;
  const first =
    (draft.due
      ? taskFirstDue(
          draft.dueTime ? `${draft.due}T${draft.dueTime}` : draft.due,
          draft.repeat.timeZone,
        )
      : null) ?? new Date();

  return (
    <FormPane
      track="Task form submit"
      heading={heading}
      actionLabel={actionLabel}
      unmet={unmet}
      pending={pending}
      onAction={onAction}
      onClose={onClose}
      back={back}
      width={width}
      restored={restored}
      onDiscard={onDiscard}
      failure={failure}
      guard={guard}
      title={
        <>
          <FormTitle
            ref={titleRef}
            value={draft.title}
            maxLength={TASK_TITLE_MAX_LENGTH}
            aria-label={TASK_FORM_LABELS.name}
            aria-invalid={problemOf("title") ? true : undefined}
            placeholder={TASK_FORM_LABELS.name}
            onChange={(event) =>
              update({ ...draft, title: event.target.value })
            }
          />
          {problemOf("title") ? (
            <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
              {problemOf("title")}
            </p>
          ) : null}
        </>
      }
      after={
        rows.details ? (
          <TextArea
            aria-label={TASK_FORM_LABELS.details}
            placeholder={TASK_FORM_LABELS.detailsPlaceholder}
            value={draft.description}
            onChange={(event) =>
              update({ ...draft, description: event.target.value })
            }
          />
        ) : undefined
      }
    >
      {rows.people ? (
        <PropertyRow
          label={TASK_FORM_LABELS.people}
          problem={problemOf("people")}
        >
          {draft.audience === "invited" ? (
            // A suggested task's meeting invitees, kept until a pick (#7533).
            <Chip
              onRemove={() => update(withoutTaskFormAudience(draft))}
              removeLabel={TASK_FORM_LABELS.removePerson(
                TASK_FORM_LABELS.everyoneInvited,
              )}
            >
              {TASK_FORM_LABELS.everyoneInvited}
            </Chip>
          ) : null}
          {set ? (
            // A set in place of people: the chapter, a tier, a role or a class.
            <Chip
              onRemove={() => update(withoutTaskFormAudience(draft))}
              removeLabel={TASK_FORM_LABELS.removePerson(
                taskWhoSetLabel(set, who.directory, grabs),
              )}
            >
              {taskWhoSetLabel(set, who.directory, grabs)}
            </Chip>
          ) : null}
          {draft.assigneeIds.map((id) => {
            const name = who.personName(id);
            return (
              <Chip
                key={id}
                lead={
                  <Face
                    name={name}
                    src={avatarFor(id)}
                    tint={avatarTintFor(id)}
                    size="small"
                  />
                }
                onRemove={() => update(withoutTaskFormPerson(draft, id))}
                removeLabel={TASK_FORM_LABELS.removePerson(name)}
              >
                {name}
              </Chip>
            );
          })}
          <WhoFinder
            defaultOpen={openWho}
            peopleOnly={!rows.peopleSets}
            words={
              rows.peopleSets
                ? {
                    search: TASK_WHO_FINDER_WORDS.search,
                    none: TASK_WHO_FINDER_WORDS.none,
                  }
                : undefined
            }
            label={TASK_FORM_LABELS.people}
            choices={who.choices}
            loading={who.loading}
            picked={(choice) => taskFormWhoPicked(draft, choice)}
            onToggle={(choice, on) =>
              update(toggleTaskFormWho(draft, choice, on, mode === "edit"))
            }
            trigger={<Button size="small">{TASK_FORM_LABELS.addPeople}</Button>}
          />
          {set && !grabs ? (
            // How many copies go out, before Give task sends them.
            <p className="fr:m-0 fr:basis-full fr:text-right fr:text-meta fr:text-text-muted">
              {taskWhoSetHint(set, who.directory, false)}
            </p>
          ) : null}
        </PropertyRow>
      ) : null}
      <PropertyRow label={TASK_FORM_LABELS.due} problem={problemOf("due")}>
        <DateField
          label={TASK_FORM_LABELS.due}
          placeholder={TASK_FORM_LABELS.addDue}
          value={draft.due}
          onChange={(due) => update(withTaskFormDue(draft, due))}
        />
        {draft.due ? (
          <>
            {rows.dueTime ? (
              <TimeField
                label={TASK_FORM_LABELS.addTime}
                placeholder={TASK_FORM_LABELS.addTime}
                value={draft.dueTime}
                onChange={(dueTime) => update({ ...draft, dueTime })}
              />
            ) : null}
            {draft.dueTime || rows.clearDue ? (
              <IconButton
                size="small"
                label={
                  draft.dueTime
                    ? TASK_FORM_LABELS.clearTime
                    : TASK_FORM_LABELS.clearDue
                }
                onClick={() =>
                  update(
                    draft.dueTime
                      ? { ...draft, dueTime: null }
                      : withTaskFormDue(draft, null),
                  )
                }
              >
                <S.close aria-hidden="true" />
              </IconButton>
            ) : null}
          </>
        ) : null}
      </PropertyRow>
      {rows.repeat ? (
        <PropertyRow
          label={TASK_FORM_LABELS.repeats}
          problem={problemOf("repeat")}
        >
          <RepeatPicker
            owner="task"
            label={TASK_FORM_LABELS.repeats}
            draft={draft.repeat}
            start={first}
            onChange={(repeat) => update({ ...draft, repeat })}
          />
        </PropertyRow>
      ) : null}
      {rows.proof ? (
        <PropertyRow label={TASK_FORM_LABELS.proof}>
          <Choice<TaskProofKind>
            label={TASK_FORM_LABELS.proof}
            value={draft.proof}
            options={TASK_FORM_PROOF_CHOICES}
            onChange={(proof) => update({ ...draft, proof })}
          />
        </PropertyRow>
      ) : null}
      {rows.points ? (
        <PropertyRow
          label={TASK_FORM_LABELS.points(words)}
          problem={problemOf("points")}
        >
          <TextField
            size="base"
            inputMode="numeric"
            aria-label={TASK_FORM_LABELS.points(words)}
            placeholder="0"
            value={draft.pointsInput}
            onChange={(event) =>
              update({ ...draft, pointsInput: event.target.value })
            }
            className="fr:w-16 fr:text-right"
          />
        </PropertyRow>
      ) : null}
      {rows.steps ? (
        <PropertyRow
          label={TASK_FORM_LABELS.steps}
          problem={problemOf("steps")}
        >
          <StepsField
            steps={draft.steps}
            onChange={(steps) => update({ ...draft, steps })}
          />
        </PropertyRow>
      ) : null}
      {!rows.from ? null : (
        <PropertyRow label={TASK_FORM_LABELS.from}>
          <Picker
            label={TASK_FORM_LABELS.from}
            value={draft.followedBy ?? FROM_JUST_YOU}
            options={fromPickerOptions(followers, draft.followedBy, fromName)}
            onChange={(entry) =>
              update({
                ...draft,
                followedBy: entry === FROM_JUST_YOU ? null : entry,
              })
            }
          />
        </PropertyRow>
      )}
      {rows.fixedDeadline ? (
        <PropertyRow label={TASK_FORM_LABELS.fixedDeadline}>
          <Switch
            label={TASK_FORM_LABELS.fixedDeadline}
            title={TASK_FORM_LABELS.fixedDeadlineHint}
            checked={draft.fixedDeadline}
            onCheckedChange={(fixedDeadline) =>
              update({ ...draft, fixedDeadline })
            }
          />
        </PropertyRow>
      ) : null}
      {rows.upForGrabs ? (
        <PropertyRow label={TASK_FORM_LABELS.upForGrabs}>
          <Switch
            label={TASK_FORM_LABELS.upForGrabs}
            checked={draft.upForGrabs}
            onCheckedChange={(upForGrabs) => update({ ...draft, upForGrabs })}
          />
          {grabs ? (
            <p className="fr:m-0 fr:text-meta fr:text-text-muted">
              {set
                ? taskWhoSetHint(set, who.directory, true)
                : TASK_FORM_LABELS.upForGrabsHint(draft.assigneeIds.length)}
            </p>
          ) : null}
        </PropertyRow>
      ) : null}
    </FormPane>
  );
}

/**
 * A new task's steps (#4003), as today's `SubtaskListEditor`: each step a
 * line with its ×, and a field where Enter adds the next and keeps the
 * cursor, the way Todoist's and Apple Reminders' subtask entry works.
 * Leaving the field with text in it adds that text too.
 */
function StepsField({
  steps,
  onChange,
}: {
  steps: string[];
  onChange: (next: string[]) => void;
}) {
  const [text, setText] = useState("");
  const full = steps.length >= TASK_SUBTASKS_MAX;
  const commit = () => {
    const step = text.trim();
    if (!step || full) return;
    onChange([...steps, step]);
    setText("");
  };
  return (
    <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:gap-1">
      {steps.map((step, index) => (
        <div
          key={`${index}-${step}`}
          className="fr:flex fr:min-w-0 fr:items-center fr:gap-2"
        >
          <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-body fr:text-text">
            {step}
          </span>
          <IconButton
            track="task-form: remove step"
            size="small"
            label={TASK_FORM_LABELS.removeStep(step)}
            onClick={() => onChange(steps.filter((_, at) => at !== index))}
          >
            <S.close aria-hidden="true" />
          </IconButton>
        </div>
      ))}
      {full ? null : (
        <div className="fr:flex fr:min-w-0 fr:items-center fr:gap-2">
          <TextField
            size="base"
            aria-label={TASK_FORM_LABELS.addStep}
            placeholder={
              steps.length > 0
                ? TASK_FORM_LABELS.stepPlaceholder
                : TASK_FORM_LABELS.addStep
            }
            maxLength={TASK_SUBTASK_TITLE_MAX_LENGTH}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              // Enter here means "next step", not "give the task".
              if (event.key !== "Enter" || event.nativeEvent.isComposing) {
                return;
              }
              event.preventDefault();
              commit();
            }}
            onBlur={commit}
            className="fr:min-w-0 fr:flex-1"
          />
          {text.trim() ? (
            <IconButton
              size="small"
              label={TASK_FORM_LABELS.addStep}
              onClick={commit}
            >
              <S.plus aria-hidden="true" />
            </IconButton>
          ) : null}
        </div>
      )}
    </div>
  );
}
