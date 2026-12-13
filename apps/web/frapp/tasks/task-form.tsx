"use client";

import { useState } from "react";
import * as Sentry from "@sentry/nextjs";
import { X } from "lucide-react";
import { postFromForm } from "@repo/chat-core/create-form";
import type { DispatchResult, TaskInput } from "@repo/chat-core/dispatch";
import {
  checkTaskForm,
  TASK_FORM_LABELS,
  TASK_FORM_PROOF_CHOICES,
  taskFormDraftFrom,
  taskFormDraftOfSeed,
  taskFormDraftOf,
  taskFormSave,
  taskFormUnmet,
  taskFormSeriesLine,
  withoutTaskFormAudience,
  withoutTaskFormPerson,
  withTaskFormDue,
  withTaskFormPerson,
  type TaskFormDraft,
  type TaskFormEdit,
  type TaskFormField,
  type TaskFormStored,
  type TaskFormSeed,
} from "@repo/chat-core/task-form";
import {
  useActiveChapterId,
  useCreateTask,
  useMemberDisplayNames,
  useMyPermissions,
  useAcceptAiSuggestion,
  useUpdateTask,
  useViewerUserId,
  type AiSuggestionGuess,
} from "@repo/hooks";
import {
  suggestedTaskRefusal,
  suggestionEditsFromForm,
} from "@repo/hooks/suggested-task-card";
import { useCreateDraft } from "@repo/hooks/create-drafts";
import { errorCopy } from "@repo/hooks/error-copy";
import { useWhoChoices } from "@repo/hooks/event-who-choices";
import { taskFormStoredOfRow, type TaskRowModel } from "@repo/hooks/task-page";
import {
  AI_SUGGESTION_COPY,
  can,
  CREATE_CARD_WORDS,
  TASK_SERIES_SCOPE_COPY,
  TASK_TITLE_MAX_LENGTH,
  taskFirstDue,
  taskSeriesBody,
  type TaskProofKind,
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
import { Choice } from "../ui/segments";
import { TimeField } from "../ui/time-field";
import { toast } from "../ui/toast";
import { useUnsavedGuard } from "../ui/unsaved-guard";
import { usePointWords } from "@repo/hooks/use-point-words";
import { formProblemText } from "@repo/chat-core/points-input";

type Problem = { field: TaskFormField; text: string } | null;

/** Where a new task's card goes, when New task opens from a conversation. */
export type TaskFormChat = {
  channelId: string;
  post: (input: TaskInput) => Promise<DispatchResult>;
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
  viewerId: givenViewerId,
  onClose,
  back,
  width,
}: {
  chat?: TaskFormChat;
  prefill?: Parameters<typeof taskFormDraftFrom>[0];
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
  const paid = usePaidWriteHold();
  const kept = useCreateDraft<TaskFormDraft>(
    {
      viewerId,
      channelId: chat?.channelId ?? calendarFormKey(chapterId),
      onDone: onClose,
    },
    "task",
    () => taskFormDraftFrom(prefill),
  );
  const [problem, setProblem] = useState<Problem>(null);

  const submit = () => {
    const checked = checkTaskForm(kept.draft, new Date());
    if (!checked.ok) {
      setProblem({ field: checked.field, text: checked.problem });
      return;
    }
    setProblem(null);
    const body = checked.value;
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
            lasting: (line) => toast({ line, lasting: true }),
          },
        ),
      );
      return;
    }
    void kept.send(async () => {
      try {
        await create.mutateAsync(body);
        toast({
          line:
            chat && body.assignee_ids
              ? TASK_FORM_LABELS.givenNoCard(body.assignee_ids.length)
              : TASK_FORM_LABELS.given(body.title),
        });
        return null;
      } catch (error) {
        return errorCopy(error, CREATE_CARD_WORDS.postFailed);
      }
    });
  };

  return (
    <TaskFormFrame
      heading={TASK_FORM_LABELS.newTitle}
      actionLabel={TASK_FORM_LABELS.give}
      draft={kept.draft}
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
  const paid = usePaidWriteHold();
  const [draft, setDraft] = useState<TaskFormDraft>(() =>
    taskFormDraftOfSeed(seed),
  );
  const [changed, setChanged] = useState(false);
  const [problem, setProblem] = useState<Problem>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    const checked = checkTaskForm(draft, new Date());
    if (!checked.ok) {
      setProblem({ field: checked.field, text: checked.problem });
      return;
    }
    setProblem(null);
    setFailure(null);
    const body = checked.value;
    try {
      await accept.mutateAsync({
        id: seed.suggestionId,
        guessed: seed.guessed,
        task: suggestionEditsFromForm(body, draft),
      });
      toast({ line: AI_SUGGESTION_COPY.created });
      onCreated();
    } catch (error) {
      setFailure(suggestedTaskRefusal(error));
    }
  };

  return (
    <TaskFormFrame
      heading={AI_SUGGESTION_COPY.change}
      actionLabel={AI_SUGGESTION_COPY.accept}
      draft={draft}
      update={(next) => {
        setProblem(null);
        setChanged(true);
        setDraft(next);
      }}
      problem={problem}
      hold={paid.hold}
      pending={accept.isPending || paid.loading}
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
}: {
  task: TaskRowModel;
  onClose: () => void;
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
      kept.draft,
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
        draft={kept.draft}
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
        width="fill"
        restored={kept.restored}
        onDiscard={kept.discard}
        failure={kept.failure}
        changed={kept.changed}
        editing
        repeatEditable={stored.recurrence_rule !== null}
      />
      <SeriesQuestion
        open={asking !== null}
        line={taskFormSeriesLine(kept.draft)}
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

/** The rows of New task and Edit, in R15Calendar's order. */
function TaskFormFrame({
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
  editing = false,
  repeatEditable = true,
}: {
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
  /** Edit gives the task to one person: People picks one. */
  editing?: boolean;
  /** A one-off task starts no series on an edit. */
  repeatEditable?: boolean;
}) {
  const words = usePointWords();
  const guard = useUnsavedGuard({ changed });
  const titleRef = useFocusFirst();
  const permissions = useMyPermissions().data?.permissions;
  const people = useWhoChoices({ roles: false });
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
  // Points are a manager's to give (`tasks:manage`), as the API holds.
  const givesPoints = can("tasks:manage", permissions);

  return (
    <FormPane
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
        <TextArea
          aria-label={TASK_FORM_LABELS.details}
          placeholder={TASK_FORM_LABELS.detailsPlaceholder}
          value={draft.description}
          onChange={(event) =>
            update({ ...draft, description: event.target.value })
          }
        />
      }
    >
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
        {draft.assigneeIds.map((id) => {
          const name = people.nameOf("person", id);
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
          peopleOnly
          label={TASK_FORM_LABELS.people}
          choices={people.choices}
          loading={people.loading}
          picked={(choice) => draft.assigneeIds.includes(choice.id)}
          onToggle={(choice, on) => {
            if (!on) return update(withoutTaskFormPerson(draft, choice.id));
            // An edit gives the task to one person: a new pick replaces them.
            update(
              editing
                ? { ...draft, assigneeIds: [choice.id] }
                : withTaskFormPerson(draft, choice.id),
            );
          }}
          trigger={<Button size="small">{TASK_FORM_LABELS.addPeople}</Button>}
        />
      </PropertyRow>
      <PropertyRow label={TASK_FORM_LABELS.due} problem={problemOf("due")}>
        <DateField
          label={TASK_FORM_LABELS.due}
          placeholder={TASK_FORM_LABELS.addDue}
          value={draft.due}
          onChange={(due) => update(withTaskFormDue(draft, due))}
        />
        {draft.due ? (
          <>
            <TimeField
              label={TASK_FORM_LABELS.addTime}
              placeholder={TASK_FORM_LABELS.addTime}
              value={draft.dueTime}
              onChange={(dueTime) => update({ ...draft, dueTime })}
            />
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
              <X aria-hidden="true" />
            </IconButton>
          </>
        ) : null}
      </PropertyRow>
      {repeatEditable ? (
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
      <PropertyRow label={TASK_FORM_LABELS.proof}>
        <Choice<TaskProofKind>
          label={TASK_FORM_LABELS.proof}
          value={draft.proof}
          options={TASK_FORM_PROOF_CHOICES}
          onChange={(proof) => update({ ...draft, proof })}
        />
      </PropertyRow>
      {givesPoints ? (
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
    </FormPane>
  );
}
