import { type ReactNode, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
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
  postingFormDraftOf,
  postingFormSave,
  postingFormStoredOf,
  withTaskFormDefaults,
  taskFormUnmet,
  taskFormSeriesLine,
  taskFormSet,
  withoutTaskFormAudience,
  withTaskFormDue,
  withTaskFormAudience,
  taskFormRows,
  type TaskFormMode,
  type PostingFormStored,
  type TaskFormBody,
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
  useUpdateOpenTask,
  useUpdateTask,
  useViewerUserId,
  useActiveChapterId,
  type OpenTask,
  useMemberDisplayNames,
} from "@repo/hooks";
import { claimLost } from "@repo/hooks/open-task-lines";
import { POSTING_PAGE_WORDS, usePostingPage } from "@repo/hooks/posting-page";
import { useCreateDraft } from "@repo/hooks/create-drafts";
import { taskFormComposerCard } from "@repo/hooks/composer-form-cards";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import type { MinutesTaskRow } from "@repo/hooks/event-minutes";
import {
  actionItemFormSeed,
  actionItemTaskRefusal,
  useMinutesItemTask,
} from "@repo/hooks/minutes-tabs-view";
import {
  suggestedTaskRefusal,
  suggestionEditsFromForm,
} from "@repo/hooks/suggested-task-card";
import type { TaskSuggestionEdits } from "@repo/hooks/use-ai-suggestions";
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
import {
  ChoiceRow,
  FormTitle,
  PickRow,
  ProblemLine,
  SwitchRow,
  TypeRow,
} from "../calendar/form-rows";
import { RepeatRow } from "../calendar/repeat-row";
import { SeriesQuestion } from "../calendar/series-question";
import { WhenRow } from "../calendar/when-row";
import { WhoFinder } from "../calendar/who-finder";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { calendarFormKey } from "@repo/chat-core/event-form";
import { color, entryText, size, space, text } from "../theme";
import { Button, IconButton } from "../ui/button";
import { Header } from "../ui/header";
import { useAccent } from "../ui/provider";
import { Group, Row } from "../ui/row";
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
 * New task on the phone (R15Calendar, "New task on the phone: a row opens
 * its own picker"; cutover 3A9, #7008), web's `NewTaskPane`
 * (`apps/web/frapp/tasks/task-form.tsx`) as a pushed screen: Cancel, the
 * title and Give on top, the name, then People, Due, Repeats, Proof,
 * Points and Details. Give stays grey until there is a name and someone
 * it's for. From Calendar's Tasks (`/task-new`) or chat's plus (`chat`),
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
      editing: chat?.editing,
    },
    "task",
    () =>
      duplicate ? taskFormDraftOfSeed(duplicate.seed) : taskFormDraftFrom(),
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

  const submit = (sent: TaskFormDraft = draft) => {
    const checked = taskFormCreate(
      chat ? { ...sent, upForGrabs: false } : sent,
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
            track: "task-form-screen: posted",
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
              toast({ line, track: "task-form-screen: line", lasting: true }),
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
          track: "task-form-screen: given no card",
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
        chat?.hold?.refused ??
        paid.hold ??
        (editing && !kept.touched ? COMPOSER_CARD_WORDS.unchanged : null)
      }
      pending={kept.posting || paid.loading || (chat?.hold?.loading ?? false)}
      onAction={submit}
      onClose={() => {
        // Closing Edit task drops its changes; the waiting card stays as it was.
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
  return (
    <SeededTaskScreen
      seed={seed}
      mode="suggestion"
      heading={AI_SUGGESTION_COPY.change}
      save={async (body, draft) => {
        await onCreate(suggestionEditsFromForm(body, draft));
        return AI_SUGGESTION_COPY.created;
      }}
      refusal={suggestedTaskRefusal}
      onClose={onClose}
    />
  );
}

/**
 * Make a task, from a Not tasks row of posted minutes (#6062), as web's
 * `ActionItemTaskPane`: New task's own form, opened on the action item (its
 * name, the people the minutes named, their day), whose Create task makes
 * it over the action-item route, so the task links to the minutes by id and
 * an item never gets two.
 */
export function ActionItemTaskScreen({
  meetingId,
  row,
  onClose,
}: {
  meetingId: string;
  row: Pick<MinutesTaskRow, "index" | "item">;
  onClose: () => void;
}) {
  const make = useMinutesItemTask(meetingId);
  const [seed] = useState(() => actionItemFormSeed(row.item));
  return (
    <SeededTaskScreen
      seed={seed}
      mode="action-item"
      heading={MINUTES_PAGE_COPY.tasks.makeTask}
      save={(body, draft) =>
        make.create(row, {
          title: body.title,
          assigneeIds: draft.assigneeIds,
          due: body.due_date ?? null,
        })
      }
      refusal={actionItemTaskRefusal}
      onClose={onClose}
    />
  );
}

/**
 * New task's form opened on what another place handed it, whose Create
 * task is that place's own save: a suggestion's accept, or an action
 * item's task. Nothing is kept as a draft: the place it came from still
 * holds it.
 */
function SeededTaskScreen({
  seed,
  mode,
  heading,
  save,
  refusal,
  onClose,
}: {
  seed: TaskFormSeed;
  mode: "suggestion" | "action-item";
  heading: string;
  /** Saves what the form holds; answers the toast's line, throws when refused. */
  save: (body: TaskFormBody, draft: TaskFormDraft) => Promise<string>;
  refusal: (error: unknown) => string;
  onClose: () => void;
}) {
  const paid = usePaidWriteHold();
  const [start] = useState<TaskFormDraft>(() => taskFormDraftOfSeed(seed));
  const [draft, setDraft] = useState(start);
  const [problem, setProblem] = useState<Problem>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async (sent: TaskFormDraft = draft) => {
    // The day it opened on stands even once it has passed: the minutes'
    // own day for an older meeting, which the server takes (#6062).
    const checked = checkTaskForm(sent, new Date(), start);
    if (!checked.ok) {
      setProblem({ field: checked.field, text: checked.problem });
      return;
    }
    setProblem(null);
    setFailure(null);
    setPending(true);
    try {
      toast({
        line: await save(checked.value, sent),
        track: "task-form-screen: name",
      });
      onClose();
    } catch (error) {
      setFailure(refusal(error));
    } finally {
      setPending(false);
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
        setDraft(next);
      }}
      problem={problem}
      hold={paid.hold}
      pending={pending || paid.loading}
      onAction={(sent) => void submit(sent)}
      onClose={onClose}
      restored={false}
      onDiscard={() => setDraft(start)}
      failure={failure}
      changed={draft !== start}
    />
  );
}

/**
 * A task's Edit at `/task-edit?id=<id>`, once its page has read it, as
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
 * Edit, the same form, from a task's screen (`/task-edit?id=<id>`), web's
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

  const submit = (sent: TaskFormDraft = draft) => {
    const saved = taskFormSave(
      stored,
      sent,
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
      mode="edit"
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

/**
 * A posting up for grabs's Edit (#7840), `/task-edit?posting=<id>`, web's
 * `EditPostingPlace`: for a manager, the form; while it reads, its
 * skeleton; anyone else, or a posting no longer open, the line its screen
 * says.
 */
export function PostingEditScreen({
  postingId,
  onClose,
}: {
  postingId: string;
  onClose: () => void;
}) {
  const page = usePostingPage(postingId);
  if (page.status === "ready" && page.canManage) {
    return <EditPostingScreen posting={page.posting} onClose={onClose} />;
  }
  return (
    <Screen
      header={
        <Header
          lead="close"
          title={POSTING_PAGE_WORDS.editTitle}
          onLead={onClose}
        />
      }
    >
      <View style={styles.form}>
        {page.status === "loading" ? (
          <Skeleton label={POSTING_PAGE_WORDS.loading}>
            <SkeletonRow lead="none" />
            <SkeletonRow lead="none" />
            <SkeletonRow lead="none" />
          </Skeleton>
        ) : page.status === "error" ? (
          <ErrorCard
            title={POSTING_PAGE_WORDS.cantLoad}
            error={page.error}
            retrying={page.retrying}
            onRetry={page.retry}
          />
        ) : (
          <EmptyLine line={POSTING_PAGE_WORDS.gone} />
        )}
      </View>
    </Screen>
  );
}

/**
 * The form in its `posting` mode, web's `EditPostingPane`: name, due (which
 * it keeps), points, proof and details, sending only what changed
 * (`PATCH /v1/open-tasks/:id`). A claim that got there first says so and
 * goes back to the posting's screen, which says it is no longer up for
 * grabs.
 */
function EditPostingScreen({
  posting,
  onClose,
}: {
  posting: OpenTask;
  onClose: () => void;
}) {
  const viewerId = useViewerUserId();
  const update = useUpdateOpenTask();
  const paid = usePaidWriteHold();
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

  const submit = (sent: TaskFormDraft = draft) => {
    const saved = postingFormSave(stored, sent, new Date());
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
 * The one task form (#7976), for every job it does (`mode`): New task,
 * a conversation's New task, Edit and Change before creating. Which rows
 * show is `taskFormRows`, which web's form reads too, so no job quietly
 * loses a row on one app. Every row is a pick row that opens its picker
 * under itself, or a type row typed in place (`../calendar/form-rows`).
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
  restored,
  onDiscard,
  failure,
  changed,
  fromName = null,
  repeatEditable = true,
  question,
}: {
  mode: TaskFormMode;
  heading: string;
  actionLabel: string;
  draft: TaskFormDraft;
  update: (next: TaskFormDraft) => void;
  problem: Problem;
  hold: string | null;
  pending: boolean;
  /**
   * The header's action, given the form as sent when the press itself
   * changed it (a step still being typed is kept, not dropped).
   */
  onAction: (sent?: TaskFormDraft) => void;
  onClose: () => void;
  restored: boolean;
  onDiscard: () => void;
  failure: string | null;
  changed: boolean;
  /** A one-off task starts no series on an edit. */
  repeatEditable?: boolean;
  /** Edit's series question, drawn over the form. */
  question?: ReactNode;
  /** The task's From by its read's name, when the viewer isn't in it. */
  fromName?: string | null;
}) {
  const words = usePointWords();
  const guard = useUnsavedGuard({ changed });
  const permissions = useMyPermissions().data?.permissions;
  const followers = useWhoDirectory().followers;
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
  const rows = taskFormRows(mode, draft, {
    managesTasks: can("tasks:manage", permissions),
    repeatEditable,
  });
  // People's finder: the chapter, its tiers, roles and classes, then its
  // people, where the task can go to a set (2026-12-17), as on web.
  const people = useTaskWhoChoices({
    sets: rows.peopleSets,
    keep: taskFormKeep(draft),
  });
  const set = taskFormSet(draft);
  const invited = draft.audience === "invited";
  const names = draft.assigneeIds.map(people.personName);
  const who = invited
    ? TASK_FORM_LABELS.everyoneInvited
    : set
      ? taskWhoSetLabel(set, people.directory, rows.grabs)
      : names.length > 0
        ? names.join(", ")
        : null;
  // The cursor starts in the name only on a blank new task: a form opened
  // on something already written is opened to change one thing in it.
  const blank = (mode === "new" || mode === "chat") && !draft.title.trim();
  // A step being typed is the form's own: pressing the header's action
  // without Return keeps it rather than dropping it (#7976 review).
  const [stepTyped, setStepTyped] = useState("");
  const act = () => {
    const step = stepTyped.trim();
    if (!rows.steps || !step || draft.steps.length >= TASK_SUBTASKS_MAX) {
      onAction();
      return;
    }
    const sent = { ...draft, steps: [...draft.steps, step] };
    update(sent);
    setStepTyped("");
    onAction(sent);
  };

  return (
    <Screen
      header={
        <Header
          lead="cancel"
          title={heading}
          onLead={() => guard.attempt(onClose)}
          action={
            <Button
              track="task-form-screen: action label"
              variant="main"
              size="base"
              label={actionLabel}
              unmet={unmet}
              pending={pending}
              onPress={act}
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
            autoFocus={blank}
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
          {rows.people ? (
            <PickRow
              title={TASK_FORM_LABELS.people}
              value={who}
              placeholder={TASK_FORM_LABELS.addPeople}
            >
              <WhoFinder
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
                choices={people.choices}
                loading={people.loading}
                // A suggested task's meeting invitees (#7533) are a line of
                // their own, kept until a pick replaces them.
                everyone={
                  mode === "suggestion"
                    ? {
                        label: TASK_FORM_LABELS.everyoneInvited,
                        on: invited,
                        onToggle: (on) =>
                          update(
                            on
                              ? withTaskFormAudience(draft)
                              : withoutTaskFormAudience(draft),
                          ),
                      }
                    : undefined
                }
                picked={(choice) => taskFormWhoPicked(draft, choice)}
                onToggle={(choice, on) =>
                  update(toggleTaskFormWho(draft, choice, on, mode === "edit"))
                }
              />
            </PickRow>
          ) : null}
          <WhenRow
            title={TASK_FORM_LABELS.due}
            placeholder={TASK_FORM_LABELS.addDue}
            day={draft.due}
            time={rows.dueTime ? draft.dueTime : undefined}
            onDay={(due) => update(withTaskFormDue(draft, due))}
            onTime={
              rows.dueTime
                ? (dueTime) => update({ ...draft, dueTime })
                : undefined
            }
            clearTime={
              rows.dueTime
                ? {
                    label: TASK_FORM_LABELS.clearTime,
                    onPress: () => update({ ...draft, dueTime: null }),
                  }
                : undefined
            }
            clear={
              draft.due && rows.clearDue
                ? {
                    label: TASK_FORM_LABELS.clearDue,
                    onPress: () => update(withTaskFormDue(draft, null)),
                  }
                : undefined
            }
          />
          {rows.repeat ? (
            <RepeatRow
              owner="task"
              label={TASK_FORM_LABELS.repeats}
              draft={draft.repeat}
              start={first}
              onChange={(repeat) => update({ ...draft, repeat })}
            />
          ) : null}
        </Group>
        <ProblemLine problem={problemOf("people", "due", "repeat")} />
        {rows.proof || rows.points || rows.details ? (
          <Group>
            {rows.proof ? (
              <ChoiceRow<TaskProofKind>
                title={TASK_FORM_LABELS.proof}
                value={draft.proof}
                options={TASK_FORM_PROOF_CHOICES}
                onChange={(proof) => update({ ...draft, proof })}
              />
            ) : null}
            {rows.points ? (
              <TypeRow
                numeric
                title={TASK_FORM_LABELS.points(words)}
                placeholder="0"
                value={draft.pointsInput}
                onChange={(pointsInput) => update({ ...draft, pointsInput })}
              />
            ) : null}
            {rows.details ? (
              <TypeRow
                long
                title={TASK_FORM_LABELS.details}
                placeholder={TASK_FORM_LABELS.detailsPlaceholder}
                value={draft.description}
                onChange={(description) => update({ ...draft, description })}
              />
            ) : null}
          </Group>
        ) : null}
        <ProblemLine problem={problemOf("points")} />
        {rows.steps || rows.from || rows.fixedDeadline || rows.upForGrabs ? (
          <Group>
            {rows.steps ? (
              <StepsRows
                steps={draft.steps}
                typed={stepTyped}
                onType={setStepTyped}
                onChange={(steps) => update({ ...draft, steps })}
              />
            ) : null}
            {rows.from ? (
              <ChoiceRow
                title={TASK_FORM_LABELS.from}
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
            ) : null}
            {rows.fixedDeadline ? (
              <SwitchRow
                title={TASK_FORM_LABELS.fixedDeadline}
                checked={draft.fixedDeadline}
                onChange={(fixedDeadline) =>
                  update({ ...draft, fixedDeadline })
                }
              />
            ) : null}
            {rows.upForGrabs ? (
              <SwitchRow
                title={TASK_FORM_LABELS.upForGrabs}
                checked={draft.upForGrabs}
                onChange={(upForGrabs) => update({ ...draft, upForGrabs })}
              />
            ) : null}
          </Group>
        ) : null}
        {rows.grabs || set ? (
          // Who may claim it, or how many copies go out for a set.
          <Text style={styles.hint}>
            {set
              ? taskWhoSetHint(set, people.directory, rows.grabs)
              : TASK_FORM_LABELS.upForGrabsHint(draft.assigneeIds.length)}
          </Text>
        ) : null}
        <ProblemLine problem={problemOf("steps")} />
      </View>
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
  // As a type row's name (`calendar/form-rows.tsx`): it never gives way.
  stepName: {
    flexShrink: 0,
    ...text("bodyLarge", "semibold"),
    color: color.text,
  },
  step: {
    ...entryText("label"),
    color: color.text,
    padding: 0,
    flex: 1,
    textAlign: "right",
  },
  stepRow: {
    minHeight: size.row,
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingHorizontal: size.controlInset,
    paddingVertical: space[1.5],
  },
});

/**
 * A new task's steps (#4003), web's `StepsField`, in place (#7976): each
 * step a row with its ×, and a last row to type the next one, where Return
 * adds it and keeps the keyboard up. No sheet.
 */
function StepsRows({
  steps,
  typed,
  onType: setTyped,
  onChange,
}: {
  steps: string[];
  /** The step being typed, held by the form so its action keeps it. */
  typed: string;
  onType: (typed: string) => void;
  onChange: (next: string[]) => void;
}) {
  const accent = useAccent();
  const full = steps.length >= TASK_SUBTASKS_MAX;
  const commit = () => {
    const step = typed.trim();
    if (!step || full) return;
    onChange([...steps, step]);
    setTyped("");
  };
  return (
    <>
      {steps.map((step, index) => (
        <Row
          key={`${index}-${step}`}
          size="base"
          title={step}
          trailing={
            <IconButton
              track="task-form-screen: remove step"
              symbol="close"
              size="base"
              label={TASK_FORM_LABELS.removeStep(step)}
              onPress={() => onChange(steps.filter((_, at) => at !== index))}
            />
          }
        />
      ))}
      {full ? null : (
        <View style={styles.stepRow}>
          <Text style={styles.stepName}>{TASK_FORM_LABELS.steps}</Text>
          <TextInput
            accessibilityLabel={TASK_FORM_LABELS.addStep}
            placeholder={
              steps.length > 0
                ? TASK_FORM_LABELS.stepPlaceholder
                : TASK_FORM_LABELS.addStep
            }
            placeholderTextColor={color.textFaint}
            selectionColor={accent.text}
            keyboardAppearance="dark"
            maxLength={TASK_SUBTASK_TITLE_MAX_LENGTH}
            value={typed}
            onChangeText={setTyped}
            onBlur={commit}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={commit}
            style={styles.step}
          />
        </View>
      )}
    </>
  );
}

/**
 * A task's Duplicate (#7897), `/task-new?duplicate=<id>`, web's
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
