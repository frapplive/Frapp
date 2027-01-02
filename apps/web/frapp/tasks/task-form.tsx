"use client";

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
  type AiSuggestionGuess,
  type OpenTask,
  useAcceptAiSuggestion,
  useMemberDisplayNames,
} from "@repo/hooks";
import type { MinutesTaskRow } from "@repo/hooks/event-minutes";
import {
  fromPickerOptions,
  FROM_JUST_YOU,
} from "@repo/hooks/task-follower-choices";
import type { SuggestionDecided } from "@repo/hooks/use-ai-suggestions";
import { useStepsToWrite } from "@repo/hooks/task-steps";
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
  type TaskFormChat,
  type TaskFormDuplicate,
  type TaskFormKit,
  type TaskFormModel,
} from "@repo/hooks/use-task-form";
import {
  POINTS_ADJUSTMENT_MAX,
  TASK_TITLE_MAX_LENGTH,
  type TaskProofKind,
} from "@repo/validation";
import { OpenedTask } from "@repo/ui/web/task-card";
import { RepeatPicker } from "../calendar/repeat-picker";
import { SeriesQuestion } from "../calendar/series-question";
import { WhoFinder } from "../calendar/who-finder";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { leavesDecided, useLeaveUnopened } from "../shell/opening-form";
import { Button } from "@repo/ui/web/button";
import { Chip } from "@repo/ui/web/chip";
import { DateField } from "@repo/ui/web/date-field";
import { NumberField } from "@repo/ui/web/number-field";
import { Face } from "@repo/ui/web/face";
import { FormPane, PropertyRow, useFocusFirst } from "../ui/form-pane";
import type { OwnPanePlace } from "../ui/pane-frame";
import { IconButton } from "@repo/ui/web/icon-button";
import { PaperField } from "@repo/ui/web/paper-field";
import { Picker } from "@repo/ui/web/picker";
import { Choice } from "@repo/ui/web/segments";
import { Switch } from "@repo/ui/web/switch";
import { TimeField } from "@repo/ui/web/time-field";
import { toast } from "@repo/ui/web/toast";
import { useUnsavedGuard } from "@repo/ui/web/unsaved-guard";
import { Symbol } from "@repo/ui/web/symbol";
import { TaskSteps } from "./task-steps";
import { memberFace } from "@repo/hooks/member-face";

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
  place,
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
  place?: OwnPanePlace;
}) {
  const form = useNewTaskForm(useTaskFormKit(), options);
  return <TaskFormFrame form={form} back={back} place={place} />;
}

/** A suggested task as Change before creating opens it. */
export interface SuggestionFormSeed extends TaskFormSeed {
  suggestionId: string;
  /** What the card guessed, for the change log only. */
  guessed?: AiSuggestionGuess;
}

/**
 * Change before creating a suggested task (`useSuggestionTaskForm`). What is
 * typed is kept under who and when its card said, so another pick there opens
 * on that pick.
 */
export function SuggestionTaskPane({
  seed,
  decided,
  onClose,
  onCreated,
}: {
  seed: SuggestionFormSeed;
  /** It was decided since the form opened on it, by this Create too. */
  decided: SuggestionDecided;
  onClose: () => void;
  onCreated: () => void;
}) {
  const accept = useAcceptAiSuggestion();
  useLeaveUnopened(
    !accept.isPending && !accept.isSuccess && leavesDecided(decided),
  );
  const { suggestionId, assigneeIds, audience, due } = seed;
  const form = useSuggestionTaskForm(useTaskFormKit(), {
    seed: {
      ...seed,
      keptAs: `suggestion:${JSON.stringify([suggestionId, assigneeIds, audience, due])}`,
    },
    accept: (task) =>
      accept.mutateAsync({
        id: suggestionId,
        guessed: seed.guessed,
        task,
      }),
    onClose,
    onCreated,
  });
  return <TaskFormFrame form={form} />;
}

/**
 * What Edit on Frapp Intelligence's own suggested task opens, in its card's
 * place or beside the conversation the card is in. Its card makes the task (`onCreate`), so it says it was made.
 */
export function AskTaskPane({
  onCreate,
  onClose,
  seed,
  openWho,
  inCard = true,
}: {
  /** In the card's place, rather than a pane. */
  inCard?: boolean;
  seed: TaskFormSeed;
  /** Opens on whom it is for: the card asked, and Pick someone was pressed. */
  openWho: boolean;
  onCreate: Parameters<typeof useSuggestionTaskForm>[1]["accept"];
  onClose: () => void;
}) {
  const form = useSuggestionTaskForm(useTaskFormKit(), {
    mode: "ask",
    seed,
    accept: onCreate,
    onClose,
    onCreated: onClose,
  });
  return <TaskFormFrame form={form} inCard={inCard} openWho={openWho} />;
}

/** Make a task from posted minutes' Not tasks yet row (`useActionItemTaskForm`). */
export function ActionItemTaskPane(options: {
  meetingId: string;
  row: Pick<MinutesTaskRow, "index" | "item">;
  onClose: () => void;
  onCreated: () => void;
}) {
  const form = useActionItemTaskForm(useTaskFormKit(), {
    ...options,
    keptAs: `minutes:${options.meetingId}:${options.row.index}`,
  });
  return <TaskFormFrame form={form} />;
}

/**
 * Edit, the same form, from a task's page (`/events?task=<id>&edit=1`), and
 * its This task or All upcoming tasks question (`useEditTaskForm`).
 */
export function EditTaskPane({
  task,
  onClose,
  openWho = false,
}: {
  task: TaskRowModel;
  onClose: () => void;
  /** Reassign (#8003): opens with the people picker open. */
  openWho?: boolean;
}) {
  const { form, question } = useEditTaskForm(useTaskFormKit(), {
    task,
    onClose,
  });
  return (
    <>
      <TaskFormFrame form={form} openWho={openWho} />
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
}: {
  posting: OpenTask;
  onClose: () => void;
}) {
  const form = useEditPostingForm(useTaskFormKit(), { posting, onClose });
  return <TaskFormFrame form={form} />;
}

/**
 * The one task form (#7976), for every job it does (`mode`): New task, a
 * conversation's New task, Edit and Change before creating. Which rows show
 * is `taskFormRows`, which the phone's form reads too.
 */
function TaskFormFrame({
  form,
  back,
  place,
  inCard,
  openWho = false,
}: {
  form: TaskFormModel;
  /** In a card's place (`FormPane`'s `inCard`). */
  inCard?: boolean;
  back?: { to: string; onBack: () => void };
  place?: OwnPanePlace;
  /** The people picker starts open: a task's Reassign (#8003). */
  openWho?: boolean;
}) {
  const { mode, draft, update } = form;
  const {
    words,
    rows,
    who,
    whose,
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
  const written = useStepsToWrite(form, rows.steps);
  const titleRef = useFocusFirst(startsInName);
  const names = useMemberDisplayNames();
  const { avatarFor, avatarTintFor } = names;

  return (
    <FormPane
      track="Task form submit"
      heading={form.heading}
      actionLabel={form.actionLabel}
      unmet={unmet}
      pending={form.pending}
      onAction={written.act}
      onClose={form.onClose}
      back={back}
      place={place}
      inCard={inCard}
      restored={form.restored}
      onDiscard={form.onDiscard}
      failure={form.failure}
      guard={guard}
      title={
        <>
          <OpenedTask
            box={whose.kind === "box" ? whose.box : null}
            lead={
              whose.kind === "face" ? (
                <Face size="medium" {...memberFace(names, whose.userId)} />
              ) : (
                <Symbol name="people" size="regular" />
              )
            }
            writing
            name={(at) => (
              <PaperField
                on="task"
                ref={titleRef}
                at={at}
                value={draft.title}
                onChange={(title) => update({ ...draft, title })}
                label={TASK_FORM_LABELS.name}
                maxLength={TASK_TITLE_MAX_LENGTH}
                aria-invalid={problemOf("title") ? true : undefined}
              />
            )}
            about={
              rows.details
                ? (at) => (
                    <PaperField
                      on="task"
                      breaks
                      at={at}
                      value={draft.description}
                      onChange={(description) =>
                        update({ ...draft, description })
                      }
                      label={TASK_FORM_LABELS.details}
                      placeholder={TASK_FORM_LABELS.detailsPlaceholder}
                    />
                  )
                : null
            }
          >
            {written.steps ? <TaskSteps {...written.steps} /> : null}
          </OpenedTask>
          {(problemOf("title") ?? problemOf("steps")) ? (
            <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
              {problemOf("title") ?? problemOf("steps")}
            </p>
          ) : null}
        </>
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
              label={TASK_FORM_LABELS.everyoneInvited}
              onRemove={() => update(withoutTaskFormAudience(draft))}
              removeLabel={TASK_FORM_LABELS.removePerson(
                TASK_FORM_LABELS.everyoneInvited,
              )}
            />
          ) : null}
          {set ? (
            // A set in place of people: the chapter, a tier, a role or a class.
            // Up for grabs, the chapter is who may claim it with nobody
            // picked, so it has no ×.
            <Chip
              label={taskWhoSetLabel(set, who.directory, rows.grabs)}
              fixed={!setRemovable}
              onRemove={
                setRemovable
                  ? () => update(withoutTaskFormAudience(draft))
                  : undefined
              }
              removeLabel={TASK_FORM_LABELS.removePerson(
                taskWhoSetLabel(set, who.directory, rows.grabs),
              )}
            />
          ) : null}
          {leftOut?.added.map((each) => (
            // Someone Everyone leaves out, added to this task (#8816).
            <Chip
              label={each.name}
              key={each.entry}
              track="task-form: left out"
              count={each.memberIds.length || null}
              onRemove={() =>
                update(withTaskFormLeftOut(draft, each.entry, false))
              }
              removeLabel={TASK_FORM_LABELS.removePerson(each.name)}
            />
          ))}
          {draft.assigneeIds.map((id) => {
            const name = who.personName(id);
            return (
              <Chip
                label={name}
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
              />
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
            trigger={<Button label={TASK_FORM_LABELS.addPeople} size="small" />}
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
              label={each.name}
              key={each.entry}
              track="task-form: add left out"
              count={each.memberIds.length || null}
              offer={TASK_FORM_LABELS.addLeftOut}
              onPress={() =>
                update(withTaskFormLeftOut(draft, each.entry, true))
              }
            />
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
                symbol="close"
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
              />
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
