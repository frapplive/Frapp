import { type ReactNode, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as Sentry from "@sentry/react-native";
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
  withTaskFormDefaults,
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
  useCreateOpenTask,
  useCreateTask,
  useMyPermissions,
  useUpdateTask,
  useViewerUserId,
  useActiveChapterId,
} from "@repo/hooks";
import { useCreateDraft } from "@repo/hooks/create-drafts";
import {
  suggestedTaskRefusal,
  suggestionEditsFromForm,
} from "@repo/hooks/suggested-task-card";
import type { TaskSuggestionEdits } from "@repo/hooks/use-ai-suggestions";
import { errorCopy } from "@repo/hooks/error-copy";
import { useWhoChoices } from "@repo/hooks/event-who-choices";
import {
  taskDuplicateSeed,
  taskFormStoredOfRow,
  type TaskRowModel,
} from "@repo/hooks/task-page";
import {
  fromPickerOptions,
  FROM_JUST_YOU,
} from "@repo/hooks/task-follower-choices";
import { useWhoDirectory } from "@repo/hooks/use-who-directory";
import { TASK_PAGE_WORDS, useTaskPage } from "@repo/hooks/use-task-page";
import {
  AI_SUGGESTION_COPY,
  can,
  CREATE_CARD_WORDS,
  TASK_SERIES_SCOPE_COPY,
  TASK_SUBTASK_TITLE_MAX_LENGTH,
  TASK_SUBTASKS_MAX,
  TASK_TITLE_MAX_LENGTH,
  taskFirstDue,
  taskSeriesBody,
  type TaskProofKind,
} from "@repo/validation";
import {
  ControlRow,
  FormTitle,
  ProblemLine,
  SwitchRow,
  TypedRow,
  ValueRow,
} from "../calendar/form-rows";
import { RepeatSheet } from "../calendar/repeat-sheet";
import { SeriesQuestion } from "../calendar/series-question";
import { WhoSheet } from "../calendar/who-sheet";
import { Chip } from "../ui/chip";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { calendarFormKey } from "@repo/chat-core/event-form";
import { color, size, space, text } from "../theme";
import { Button, IconButton } from "../ui/button";
import { DateField, TimeField } from "../ui/date-field";
import { TextField } from "../ui/field";
import { Header } from "../ui/header";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { Sheet } from "../ui/sheet";
import { Screen } from "../ui/screen";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";
import { DraftRestored, useUnsavedGuard } from "../ui/unsaved-guard";
import { usePointWords } from "@repo/hooks/use-point-words";
import { formProblemText } from "@repo/chat-core/points-input";

type Problem = { field: TaskFormField; text: string } | null;

/** Where a new task's card goes, when New task opens from a conversation. */
export type TaskFormChat = {
  channelId: string;
  /** The conversation's viewer, so the plus's Draft mark finds this draft. */
  viewerId: string | null;
  post: (input: TaskInput) => Promise<DispatchResult>;
  /** The plus's own rules: a role, a module, the connection. */
  hold?: { refused: string | null; loading: boolean };
};

/**
 * New task on the phone (R15Calendar, "New task on the phone: a row opens
 * its own picker"; cutover 3A9, #7008), web's `NewTaskPane`
 * (`apps/web/frapp/tasks/task-form.tsx`) as a pushed screen: Cancel, the
 * title and Give on top, the name, then People, Due, Repeats, Proof,
 * Points and Details. Give stays grey until there is a name and someone
 * it's for. From Calendar's Tasks (`/x/task-new`) or chat's plus (`chat`),
 * where one person's task posts its card; several people's copies are made
 * without one, as web decides. Both apps hold `@repo/chat-core/task-form`'s
 * draft.
 */
export function NewTaskScreen({
  chat,
  duplicate,
  onClose,
}: {
  chat?: TaskFormChat;
  /**
   * A task's Duplicate (#7897), web's `NewTaskPane` `duplicate`: New task
   * filled in from it, kept under its own key.
   */
  duplicate?: { taskId: string; seed: TaskFormSeed };
  onClose: () => void;
}) {
  const ownViewerId = useViewerUserId();
  const viewerId = chat ? chat.viewerId : ownViewerId;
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
    },
    "task",
    () =>
      duplicate ? taskFormDraftOfSeed(duplicate.seed) : taskFormDraftFrom(),
  );
  // A draft kept by an older build lacks the newer rows' fields.
  const draft = withTaskFormDefaults(kept.draft);
  const [problem, setProblem] = useState<Problem>(null);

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
          toast({ line: TASK_FORM_LABELS.posted(open.title) });
          return null;
        } catch (error) {
          return errorCopy(error, CREATE_CARD_WORDS.postFailed);
        }
      });
      return;
    }
    const body = checked.value.body;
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
      draft={draft}
      creating
      // A task up for grabs posts no card, so a conversation's New task
      // gives to people only.
      offersGrabs={!chat}
      update={(next) => {
        setProblem(null);
        kept.update(next);
      }}
      problem={problem}
      hold={chat?.hold?.refused ?? paid.hold}
      pending={kept.posting || paid.loading || (chat?.hold?.loading ?? false)}
      onAction={submit}
      onClose={() => {
        kept.drop();
        onClose();
      }}
      restored={kept.restored}
      onDiscard={kept.discard}
      failure={kept.failure}
      changed={kept.changed}
    />
  );
}

/** What Change before creating opens on: the suggestion as its card stands. */
export type SuggestionTaskSeed = TaskFormSeed;

/**
 * Change before creating, from a suggested task's card on a meeting's
 * screen (cutover 3B7, #7289; `spec/behavior/meetings.md` § Suggested
 * tasks: "on the phone either opens the task form on the suggestion"): New
 * task's own form, opened on the suggestion, whose Create task accepts the
 * suggestion with exactly what the form holds, so the task is made under
 * the officer's permission and keeps the minutes' id. Nothing is kept as a
 * draft: the card is where the suggestion waits.
 */
export function SuggestionTaskScreen({
  seed,
  onClose,
  onCreate,
}: {
  seed: SuggestionTaskSeed;
  onClose: () => void;
  /** Accepts the suggestion with these fields; throws when refused. */
  onCreate: (task: TaskSuggestionEdits) => Promise<void>;
}) {
  const paid = usePaidWriteHold();
  const [start] = useState<TaskFormDraft>(() => taskFormDraftOfSeed(seed));
  const [draft, setDraft] = useState(start);
  const [problem, setProblem] = useState<Problem>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    const checked = checkTaskForm(draft, new Date());
    if (!checked.ok) {
      setProblem({ field: checked.field, text: checked.problem });
      return;
    }
    setProblem(null);
    setFailure(null);
    setPending(true);
    const body = checked.value;
    try {
      await onCreate(suggestionEditsFromForm(body, draft));
      toast({ line: AI_SUGGESTION_COPY.created });
      onClose();
    } catch (error) {
      setFailure(suggestedTaskRefusal(error));
    } finally {
      setPending(false);
    }
  };

  return (
    <TaskFormFrame
      heading={AI_SUGGESTION_COPY.change}
      actionLabel={AI_SUGGESTION_COPY.accept}
      draft={draft}
      suggested
      update={(next) => {
        setProblem(null);
        setDraft(next);
      }}
      problem={problem}
      hold={paid.hold}
      pending={pending || paid.loading}
      onAction={() => void submit()}
      onClose={onClose}
      restored={false}
      onDiscard={() => setDraft(start)}
      failure={failure}
      changed={draft !== start}
    />
  );
}

/**
 * A task's Edit at `/x/task-edit?id=<id>`, once its page has read it, as
 * web's `EditTaskPlace`: for whoever may change it (`controls.edit`), the
 * form; while it reads, its skeleton; anyone else, the line a task's screen
 * says when it isn't theirs to see.
 */
export function TaskEditScreen({
  taskId,
  onClose,
}: {
  taskId: string;
  onClose: () => void;
}) {
  const page = useTaskPage(taskId);
  if (page.status === "ready" && page.controls.edit) {
    return <EditTaskScreen task={page.task} onClose={onClose} />;
  }
  return (
    <Screen
      header={
        <Header
          lead="close"
          title={TASK_FORM_LABELS.editTitle}
          onLead={onClose}
        />
      }
    >
      <View style={styles.form}>
        {page.status === "loading" ? (
          <Skeleton label={TASK_PAGE_WORDS.loading}>
            <SkeletonRow lead="none" />
            <SkeletonRow lead="none" />
            <SkeletonRow lead="none" />
          </Skeleton>
        ) : page.status === "error" ? (
          <ErrorCard
            title={TASK_FORM_LABELS.cantOpen}
            retrying={page.retrying}
            onRetry={page.retry}
          />
        ) : (
          <EmptyLine line={TASK_PAGE_WORDS.gone} />
        )}
      </View>
    </Screen>
  );
}

/**
 * Edit, the same form, from a task's screen (`/x/task-edit?id=<id>`), web's
 * `EditTaskPane`: it sends only what changed, to one person. On the copy of
 * a repeating task still to come it asks This task or All upcoming tasks
 * (`taskSaveScope`), the server's `instance` and `series`.
 */
export function EditTaskScreen({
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
      restored={kept.restored}
      onDiscard={kept.discard}
      failure={kept.failure}
      changed={kept.changed}
      editing
      repeatEditable={stored.recurrence_rule !== null}
      question={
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
      }
    />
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
  restored,
  onDiscard,
  failure,
  changed,
  editing = false,
  creating = false,
  offersGrabs = false,
  suggested = false,
  fromName = null,
  repeatEditable = true,
  question,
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
  restored: boolean;
  onDiscard: () => void;
  failure: string | null;
  changed: boolean;
  /** Edit gives the task to one person: People picks one. */
  editing?: boolean;
  /** A one-off task starts no series on an edit. */
  repeatEditable?: boolean;
  /** Edit's series question, drawn over the form. */
  question?: ReactNode;
  /** New task: Steps and Up for grabs are a new task's only. */
  creating?: boolean;
  /** New task's Up for grabs, where nothing needs its card posted. */
  offersGrabs?: boolean;
  /** A suggestion's accept takes no From or fixed deadline: neither row. */
  suggested?: boolean;
  /** The task's From by its read's name, when the viewer isn't in it. */
  fromName?: string | null;
}) {
  const words = usePointWords();
  const guard = useUnsavedGuard({ changed });
  const permissions = useMyPermissions().data?.permissions;
  const people = useWhoChoices({ roles: false });
  const followers = useWhoDirectory().followers;
  const [finding, setFinding] = useState(false);
  const unmet = hold ?? taskFormUnmet(draft);
  // A refused points field says so in the chapter's word (#7551).
  const problemOf = (...fields: TaskFormField[]) =>
    problem && fields.includes(problem.field)
      ? formProblemText(problem, words)
      : null;
  const first =
    (draft.due
      ? taskFirstDue(
          draft.dueTime ? `${draft.due}T${draft.dueTime}` : draft.due,
          draft.repeat.timeZone,
        )
      : null) ?? new Date();
  // Points are a manager's to give (`tasks:manage`), as the API holds;
  // so is putting a task up for grabs (`POST /v1/open-tasks`).
  const givesPoints = can("tasks:manage", permissions);
  const grabs = creating && offersGrabs && draft.upForGrabs;
  const names = draft.assigneeIds.map((id) => people.nameOf("person", id));
  const who = names.length > 0 ? names.join(", ") : null;

  return (
    <Screen
      header={
        <Header
          lead="cancel"
          title={heading}
          onLead={() => guard.attempt(onClose)}
          action={
            <Button
              variant="main"
              size="base"
              label={actionLabel}
              unmet={unmet}
              pending={pending}
              onPress={onAction}
            />
          }
        />
      }
    >
      <View style={styles.form}>
        <View style={styles.inset}>
          {restored ? <DraftRestored onDiscard={onDiscard} /> : null}
          <FormTitle
            display
            value={draft.title}
            onChange={(title) => update({ ...draft, title })}
            label={TASK_FORM_LABELS.name}
            maxLength={TASK_TITLE_MAX_LENGTH}
          />
          {problemOf("title") ? (
            <Text accessibilityRole="alert" style={styles.failure}>
              {problemOf("title")}
            </Text>
          ) : null}
          {failure ? (
            <Text accessibilityRole="alert" style={styles.failure}>
              {failure}
            </Text>
          ) : null}
        </View>
        <Group>
          {draft.audience === "invited" ? (
            // A suggested task's meeting invitees, kept until a pick
            // replaces them or its × takes them off (#7533), as web's chip.
            <ControlRow title={TASK_FORM_LABELS.people}>
              <Chip
                label={TASK_FORM_LABELS.everyoneInvited}
                onRemove={() => update(withoutTaskFormAudience(draft))}
                removeLabel={TASK_FORM_LABELS.removePerson(
                  TASK_FORM_LABELS.everyoneInvited,
                )}
              />
              {/* Picking anyone replaces everyone invited. */}
              <Chip
                label={TASK_FORM_LABELS.addPeople}
                onPress={() => setFinding(true)}
              />
            </ControlRow>
          ) : (
            <ValueRow
              title={TASK_FORM_LABELS.people}
              value={who}
              placeholder={TASK_FORM_LABELS.addPeople}
              onOpen={() => setFinding(true)}
            />
          )}
          <ControlRow title={TASK_FORM_LABELS.due}>
            <DateField
              size="chip"
              label={TASK_FORM_LABELS.due}
              placeholder={TASK_FORM_LABELS.addDue}
              value={draft.due}
              onChange={(due) => update(withTaskFormDue(draft, due))}
            />
            {draft.due ? (
              <>
                <TimeField
                  size="chip"
                  label={TASK_FORM_LABELS.addTime}
                  placeholder={TASK_FORM_LABELS.addTime}
                  value={draft.dueTime}
                  onChange={(dueTime) => update({ ...draft, dueTime })}
                />
                <IconButton
                  symbol="close"
                  size="base"
                  label={
                    draft.dueTime
                      ? TASK_FORM_LABELS.clearTime
                      : TASK_FORM_LABELS.clearDue
                  }
                  onPress={() =>
                    update(
                      draft.dueTime
                        ? { ...draft, dueTime: null }
                        : withTaskFormDue(draft, null),
                    )
                  }
                />
              </>
            ) : null}
          </ControlRow>
          {repeatEditable && !grabs ? (
            <RepeatSheet
              owner="task"
              label={TASK_FORM_LABELS.repeats}
              draft={draft.repeat}
              start={first}
              onChange={(repeat) => update({ ...draft, repeat })}
            />
          ) : null}
        </Group>
        <ProblemLine problem={problemOf("people", "due", "repeat")} />
        <Group>
          <ControlRow title={TASK_FORM_LABELS.proof}>
            <Picker<TaskProofKind>
              size="chip"
              label={TASK_FORM_LABELS.proof}
              value={draft.proof}
              options={TASK_FORM_PROOF_CHOICES}
              onChange={(proof) => update({ ...draft, proof })}
            />
          </ControlRow>
          {givesPoints ? (
            <TypedRow
              numeric
              title={TASK_FORM_LABELS.points(words)}
              placeholder="0"
              value={draft.pointsInput}
              onChange={(pointsInput) => update({ ...draft, pointsInput })}
            />
          ) : null}
          <TypedRow
            long
            title={TASK_FORM_LABELS.details}
            placeholder={TASK_FORM_LABELS.none}
            value={draft.description}
            onChange={(description) => update({ ...draft, description })}
          />
        </Group>
        <ProblemLine problem={problemOf("points")} />
        <Group>
          {creating ? (
            <StepsRow
              steps={draft.steps}
              onChange={(steps) => update({ ...draft, steps })}
            />
          ) : null}
          {grabs || suggested ? null : (
            <ControlRow title={TASK_FORM_LABELS.from}>
              <Picker
                size="chip"
                label={TASK_FORM_LABELS.from}
                value={draft.followedBy ?? FROM_JUST_YOU}
                options={fromPickerOptions(
                  followers,
                  draft.followedBy,
                  fromName,
                )}
                onChange={(entry) =>
                  update({
                    ...draft,
                    followedBy: entry === FROM_JUST_YOU ? null : entry,
                  })
                }
              />
            </ControlRow>
          )}
          {draft.due && !grabs && !suggested ? (
            <SwitchRow
              title={TASK_FORM_LABELS.fixedDeadline}
              checked={draft.fixedDeadline}
              onChange={(fixedDeadline) => update({ ...draft, fixedDeadline })}
            />
          ) : null}
          {creating && offersGrabs && givesPoints ? (
            <SwitchRow
              title={TASK_FORM_LABELS.upForGrabs}
              checked={draft.upForGrabs}
              onChange={(upForGrabs) => update({ ...draft, upForGrabs })}
            />
          ) : null}
        </Group>
        {grabs ? (
          <Text style={styles.hint}>
            {TASK_FORM_LABELS.upForGrabsHint(draft.assigneeIds.length)}
          </Text>
        ) : null}
        <ProblemLine problem={problemOf("steps")} />
      </View>
      <WhoSheet
        peopleOnly
        open={finding}
        onClose={() => setFinding(false)}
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
      />
      {question}
      {guard.dialog}
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4], paddingTop: space[2], paddingBottom: space[8] },
  inset: { gap: space[3], paddingHorizontal: size.screenInset },
  failure: { ...text("meta"), color: color.bad },
  hint: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: size.screenInset,
  },
  steps: { gap: space[2], paddingHorizontal: size.screenInset },
});

/**
 * A new task's steps (#4003), web's `StepsField` as a row: Steps and how
 * many, opening a sheet with each step and its ×, and a field where Return
 * adds the next and keeps the keyboard up.
 */
function StepsRow({
  steps,
  onChange,
}: {
  steps: string[];
  onChange: (next: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const full = steps.length >= TASK_SUBTASKS_MAX;
  const commit = () => {
    const step = text.trim();
    if (!step || full) return;
    onChange([...steps, step]);
    setText("");
  };
  return (
    <>
      <ValueRow
        title={TASK_FORM_LABELS.steps}
        value={steps.length > 0 ? String(steps.length) : null}
        placeholder={TASK_FORM_LABELS.addStep}
        onOpen={() => setOpen(true)}
      />
      <Sheet
        open={open}
        onClose={() => {
          commit();
          setOpen(false);
        }}
        title={TASK_FORM_LABELS.steps}
      >
        <View style={styles.steps}>
          {steps.length > 0 ? (
            <Group>
              {steps.map((step, index) => (
                <Row
                  key={`${index}-${step}`}
                  size="base"
                  title={step}
                  trailing={
                    <IconButton
                      symbol="close"
                      size="base"
                      label={TASK_FORM_LABELS.removeStep(step)}
                      onPress={() =>
                        onChange(steps.filter((_, at) => at !== index))
                      }
                    />
                  }
                />
              ))}
            </Group>
          ) : null}
          {full ? null : (
            <TextField
              accessibilityLabel={TASK_FORM_LABELS.addStep}
              placeholder={
                steps.length > 0
                  ? TASK_FORM_LABELS.stepPlaceholder
                  : TASK_FORM_LABELS.addStep
              }
              maxLength={TASK_SUBTASK_TITLE_MAX_LENGTH}
              value={text}
              autoFocus
              onChangeText={setText}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={commit}
            />
          )}
        </View>
      </Sheet>
    </>
  );
}

/**
 * A task's Duplicate (#7897), `/x/task-new?duplicate=<id>`, web's
 * `DuplicateTaskPlace`: New task filled in from the task once its page has
 * read it (`taskDuplicateSeed`); a task that can't be read says so.
 */
export function DuplicateTaskScreen({
  taskId,
  onClose,
}: {
  taskId: string;
  onClose: () => void;
}) {
  const page = useTaskPage(taskId);
  const who = useWhoDirectory();
  const [now] = useState(() => new Date());
  // The form keeps what it opens on, so it waits for the group's people
  // and the viewer's From choices, as web's `DuplicateTaskPlace`.
  if (
    page.status === "ready" &&
    !page.peopleReading &&
    who.sets !== "loading"
  ) {
    return (
      <NewTaskScreen
        duplicate={{
          taskId,
          seed: taskDuplicateSeed(
            page.task,
            page.people?.rows.map((person) => person.userId) ?? [],
            now,
            (entry) => who.followers.some((choice) => choice.entry === entry),
          ),
        }}
        onClose={onClose}
      />
    );
  }
  return (
    <Screen
      header={
        <Header
          lead="close"
          title={TASK_FORM_LABELS.newTitle}
          onLead={onClose}
        />
      }
    >
      <View style={styles.form}>
        {page.status === "loading" || page.status === "ready" ? (
          <Skeleton label={TASK_PAGE_WORDS.loading}>
            <SkeletonRow lead="none" />
            <SkeletonRow lead="none" />
          </Skeleton>
        ) : page.status === "error" ? (
          <ErrorCard
            title={TASK_FORM_LABELS.cantOpen}
            retrying={page.retrying}
            onRetry={page.retry}
          />
        ) : (
          <EmptyLine line={TASK_PAGE_WORDS.gone} />
        )}
      </View>
    </Screen>
  );
}
