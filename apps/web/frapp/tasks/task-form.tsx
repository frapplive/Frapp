"use client";

import { useState } from "react";
import * as Sentry from "@sentry/nextjs";
import {
  TASK_FORM_LABELS,
  TASK_FORM_PROOF_CHOICES,
  taskFormDraftFrom,
  withoutTaskFormAudience,
  withoutTaskFormPerson,
  withTaskFormDue,
  withTaskFormLeftOut,
  withTaskFormUpForGrabs,
  type TaskFormSeed,
} from "@repo/chat-core/task-form";
import {
  useAcceptAiSuggestion,
  useMemberDisplayNames,
  type AiSuggestionGuess,
  type OpenTask,
} from "@repo/hooks";
import type { MinutesTaskRow } from "@repo/hooks/event-minutes";
import {
  fromPickerOptions,
  FROM_JUST_YOU,
} from "@repo/hooks/task-follower-choices";
import type { TaskRowModel } from "@repo/hooks/task-page";
import {
  TASK_WHO_FINDER_WORDS,
  taskFormWhoPicked,
  taskWhoSetLabel,
  toggleTaskFormWho,
} from "@repo/hooks/task-who-finder";
import {
  useActionItemTaskForm,
  useEditPostingForm,
  useEditTaskForm,
  useNewTaskForm,
  useSuggestionTaskForm,
  useTaskFormFields,
  withTypedStep,
  type TaskFormChat,
  type TaskFormDuplicate,
  type TaskFormKit,
  type TaskFormModel,
} from "@repo/hooks/use-task-form";
import {
  POINTS_ADJUSTMENT_MAX,
  TASK_SUBTASK_TITLE_MAX_LENGTH,
  TASK_SUBTASKS_MAX,
  TASK_TITLE_MAX_LENGTH,
  type TaskProofKind,
} from "@repo/validation";
import { RepeatPicker } from "../calendar/repeat-picker";
import { SeriesQuestion } from "../calendar/series-question";
import { WhoFinder } from "../calendar/who-finder";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { DateField } from "../ui/date-field";
import { TextArea, TextField } from "../ui/field";
import { NumberField } from "../ui/number-field";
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
import { S } from "../ui/symbol";

/** What the shared form (`@repo/hooks/use-task-form`) borrows from web. */
function useTaskFormKit(): TaskFormKit {
  return {
    toast,
    track: "task-form",
    report: (error) =>
      Sentry.captureException(error, { tags: { plus_menu_form: "task" } }),
    paid: usePaidWriteHold(),
  };
}

/**
 * New task (R15Calendar, cutover 3A9, #7008): "the same shape as an
 * event". People, Due (a day, then Add a time), Repeats, Proof (None, Photo
 * or Link), Points and details; Give stays grey until there is a name and
 * someone it's for. From Calendar (`/events?new=task`) or chat's plus
 * (`chat`). What it does is `useNewTaskForm`, which the phone's twin
 * (`apps/mobile/frapp/tasks/task-form-screen.tsx`) draws from too.
 */
export function NewTaskPane({
  back,
  width,
  ...options
}: {
  chat?: TaskFormChat;
  prefill?: Parameters<typeof taskFormDraftFrom>[0];
  /** A task's Duplicate (#7897): New task filled in from it. */
  duplicate?: TaskFormDuplicate;
  /** The conversation's viewer, so the plus's Draft mark finds this draft. */
  viewerId?: string | null;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
  width?: "side" | "fill";
}) {
  const form = useNewTaskForm(useTaskFormKit(), options);
  return <TaskFormFrame form={form} back={back} width={width} />;
}

/** A suggested task as Change before creating opens it. */
export interface SuggestionFormSeed extends TaskFormSeed {
  suggestionId: string;
  /** What the card guessed, for the change log only. */
  guessed?: AiSuggestionGuess;
}

/** Change before creating a suggested task (`useSuggestionTaskForm`). */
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
  const form = useSuggestionTaskForm(useTaskFormKit(), {
    seed,
    accept: (task) =>
      accept.mutateAsync({
        id: seed.suggestionId,
        guessed: seed.guessed,
        task,
      }),
    onClose,
    onCreated,
  });
  return <TaskFormFrame form={form} back={back} width="fill" />;
}

/** Make a task from posted minutes' Not tasks row (`useActionItemTaskForm`). */
export function ActionItemTaskPane({
  back,
  ...options
}: {
  meetingId: string;
  row: Pick<MinutesTaskRow, "index" | "item">;
  onClose: () => void;
  onCreated: () => void;
  back?: { to: string; onBack: () => void };
}) {
  const form = useActionItemTaskForm(useTaskFormKit(), options);
  return <TaskFormFrame form={form} back={back} width="fill" />;
}

/**
 * Edit, the same form, from a task's page (`/events?task=<id>&edit=1`), and
 * its This task or All upcoming tasks question (`useEditTaskForm`).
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
  const { form, question } = useEditTaskForm(useTaskFormKit(), {
    task,
    onClose,
  });
  return (
    <>
      <TaskFormFrame form={form} width={width} openWho={openWho} />
      <SeriesQuestion {...question} />
    </>
  );
}

/**
 * Edit on a task up for grabs (#7840), from its page
 * (`/events?view=tasks&posting=<id>&edit=1`), by `useEditPostingForm`.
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
  const form = useEditPostingForm(useTaskFormKit(), { posting, onClose });
  return <TaskFormFrame form={form} width={width} />;
}

/**
 * The one task form (#7976), for every job it does (`mode`): New task, a
 * conversation's New task, Edit and Change before creating. Which rows show
 * is `taskFormRows`, which the phone's form reads too.
 */
function TaskFormFrame({
  form,
  back,
  width,
  openWho = false,
}: {
  form: TaskFormModel;
  back?: { to: string; onBack: () => void };
  width?: "side" | "fill";
  /** The people picker starts open: a task's Reassign (#8003). */
  openWho?: boolean;
}) {
  const { mode, draft, update } = form;
  const {
    words,
    rows,
    who,
    set,
    setRemovable,
    leftOut,
    reach,
    followers,
    unmet,
    problemOf,
    firstDue,
    startsInName,
  } = useTaskFormFields(form);
  const guard = useUnsavedGuard({ changed: form.changed });
  const titleRef = useFocusFirst(startsInName);
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();

  return (
    <FormPane
      track="Task form submit"
      heading={form.heading}
      actionLabel={form.actionLabel}
      unmet={unmet}
      pending={form.pending}
      onAction={() => form.onAction()}
      onClose={form.onClose}
      back={back}
      width={width}
      restored={form.restored}
      onDiscard={form.onDiscard}
      failure={form.failure}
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
          folds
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
            // Up for grabs, the chapter is who may claim it with nobody
            // picked, so it has no ×.
            <Chip
              fixed={!setRemovable}
              onRemove={
                setRemovable
                  ? () => update(withoutTaskFormAudience(draft))
                  : undefined
              }
              removeLabel={TASK_FORM_LABELS.removePerson(
                taskWhoSetLabel(set, who.directory, rows.grabs),
              )}
            >
              {taskWhoSetLabel(set, who.directory, rows.grabs)}
            </Chip>
          ) : null}
          {leftOut?.added.map((each) => (
            // Someone Everyone leaves out, added to this task (#8816).
            <Chip
              key={each.entry}
              track="task-form: left out"
              count={each.memberIds.length || null}
              onRemove={() =>
                update(withTaskFormLeftOut(draft, each.entry, false))
              }
              removeLabel={TASK_FORM_LABELS.removePerson(each.name)}
            >
              {each.name}
            </Chip>
          ))}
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
              update(
                toggleTaskFormWho(draft, choice, on, {
                  oneOnly: mode === "edit",
                }),
              )
            }
            trigger={<Button size="small">{TASK_FORM_LABELS.addPeople}</Button>}
          />
          {reach && !rows.grabs ? (
            // How many copies go out, before Give task sends them.
            <p className="fr:m-0 fr:basis-full fr:text-right fr:text-meta fr:text-text-muted">
              {reach}
            </p>
          ) : null}
        </PropertyRow>
      ) : null}
      {leftOut && leftOut.out.length > 0 ? (
        <PropertyRow folds label={TASK_FORM_LABELS.leftOut}>
          {leftOut.out.map((each) => (
            <Chip
              key={each.entry}
              track="task-form: add left out"
              count={each.memberIds.length || null}
              offer={TASK_FORM_LABELS.addLeftOut}
              onPress={() =>
                update(withTaskFormLeftOut(draft, each.entry, true))
              }
            >
              {each.name}
            </Chip>
          ))}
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
            start={firstDue}
            onChange={(repeat) => update({ ...draft, repeat })}
          />
        </PropertyRow>
      ) : null}
      {rows.proof ? (
        <PropertyRow folds label={TASK_FORM_LABELS.proof}>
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
          <NumberField
            label={TASK_FORM_LABELS.points(words)}
            max={POINTS_ADJUSTMENT_MAX}
            placeholder="0"
            value={draft.pointsInput}
            onChange={(pointsInput) => update({ ...draft, pointsInput })}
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
            options={fromPickerOptions(
              followers,
              draft.followedBy,
              form.fromName,
            )}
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
            onCheckedChange={(on) => update(withTaskFormUpForGrabs(draft, on))}
          />
          {reach && rows.grabs ? (
            <p className="fr:m-0 fr:basis-full fr:text-right fr:text-meta fr:text-text-muted">
              {reach}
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
    const next = withTypedStep(steps, text);
    if (!next) return;
    onChange(next);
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
