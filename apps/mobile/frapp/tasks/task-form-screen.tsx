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
import { taskFormStoredOfRow, type TaskRowModel } from "@repo/hooks/task-page";
import { TASK_PAGE_WORDS, useTaskPage } from "@repo/hooks/use-task-page";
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
import {
  ControlRow,
  FormTitle,
  ProblemLine,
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
import { Header } from "../ui/header";
import { Picker } from "../ui/picker";
import { Group } from "../ui/row";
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
  onClose,
}: {
  chat?: TaskFormChat;
  onClose: () => void;
}) {
  const ownViewerId = useViewerUserId();
  const viewerId = chat ? chat.viewerId : ownViewerId;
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
    () => taskFormDraftFrom(),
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
      restored={kept.restored}
      onDiscard={kept.discard}
      failure={kept.failure}
      changed={kept.changed}
      editing
      repeatEditable={stored.recurrence_rule !== null}
      question={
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
}) {
  const words = usePointWords();
  const guard = useUnsavedGuard({ changed });
  const permissions = useMyPermissions().data?.permissions;
  const people = useWhoChoices({ roles: false });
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
  // Points are a manager's to give (`tasks:manage`), as the API holds.
  const givesPoints = can("tasks:manage", permissions);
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
          {repeatEditable ? (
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
});
