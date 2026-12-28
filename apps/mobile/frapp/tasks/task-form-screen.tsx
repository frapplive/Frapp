import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as Sentry from "@sentry/react-native";
import {
  TASK_FORM_LABELS,
  TASK_FORM_PROOF_CHOICES,
  withoutTaskFormAudience,
  withTaskFormAudience,
  withTaskFormDue,
  withTaskFormLeftOut,
  withTaskFormUpForGrabs,
  type TaskFormSeed,
} from "@repo/chat-core/task-form";
import { type OpenTask, useMemberDisplayNames } from "@repo/hooks";
import type { MinutesTaskRow } from "@repo/hooks/event-minutes";
import { POSTING_PAGE_WORDS, usePostingPage } from "@repo/hooks/posting-page";
import {
  fromPickerOptions,
  FROM_JUST_YOU,
} from "@repo/hooks/task-follower-choices";
import { useStepsToWrite } from "@repo/hooks/task-steps";
import type { TaskRowModel } from "@repo/hooks/task-page";
import {
  TASK_WHO_FINDER_WORDS,
  taskFormWhoPicked,
  taskLeftOutLabel,
  taskWhoSetLabel,
  toggleTaskFormWho,
} from "@repo/hooks/task-who-finder";
import type { TaskSuggestionEdits } from "@repo/hooks/use-ai-suggestions";
import {
  useActionItemTaskForm,
  useEditPostingForm,
  useEditTaskForm,
  useNewTaskForm,
  useSuggestionTaskForm,
  useTaskFormFields,
  type TaskFormChat as SharedTaskFormChat,
  type TaskFormDuplicate,
  type TaskFormKit,
  type TaskFormModel,
  useTaskDuplicate,
} from "@repo/hooks/use-task-form";
import { TASK_PAGE_WORDS, useTaskPage } from "@repo/hooks/use-task-page";
import { TASK_TITLE_MAX_LENGTH, type TaskProofKind } from "@repo/validation";
import { OpenedTask } from "@repo/ui/phone/task-card";
import {
  ChoiceRow,
  PickRow,
  ProblemLine,
  SwitchRow,
} from "../calendar/form-rows";
import { TypeRow } from "@repo/ui/phone/form-row";
import { LeftOutList } from "../calendar/left-out-list";
import { RepeatRow } from "../calendar/repeat-row";
import { SeriesQuestion } from "../calendar/series-question";
import { WhenRow } from "../calendar/when-row";
import { WhoFinder } from "../calendar/who-finder";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { paper } from "@repo/theme/paper";
import { color, size, space, text } from "@repo/theme/phone";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { SpokenTitle } from "../ui/header";
import { PaperField } from "@repo/ui/phone/paper-field";
import { Group } from "@repo/ui/phone/group";
import { Screen } from "../ui/screen";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { Symbol } from "@repo/ui/phone/symbol";
import { toast } from "@repo/ui/phone/toast";
import { DraftRestored, useUnsavedGuard } from "@repo/ui/phone/unsaved-guard";
import { TaskSteps } from "./task-steps";
import { memberFace } from "@repo/hooks/member-face";
import { Face } from "@repo/ui/phone/face";

/** What the shared form (`@repo/hooks/use-task-form`) borrows from the phone. */
function useTaskFormKit(): TaskFormKit {
  return {
    toast,
    track: "task-form-screen",
    report: (error) =>
      Sentry.captureException(error, { tags: { plus_menu_form: "task" } }),
    paid: usePaidWriteHold(),
  };
}

/** Where a new task's card goes, when New task opens from a conversation. */
export type TaskFormChat = SharedTaskFormChat & {
  /** The conversation's viewer, so the plus's Draft mark finds this draft. */
  viewerId: string | null;
};

/**
 * New task on the phone (R15Calendar, "New task on the phone: a row opens
 * its own picker"; cutover 3A9, #7008), web's `NewTaskPane`
 * (`apps/web/frapp/tasks/task-form.tsx`) as a pushed screen: the task's own
 * card to fill in, its name, details and steps, then People, Due, Repeats,
 * Proof and Points, with Cancel and Give in the bar. Give stays grey until there is a name and someone
 * it's for. From Calendar's Tasks (`/task-new`) or chat's plus (`chat`).
 * What it does is `useNewTaskForm`, which web draws from too.
 */
export function NewTaskScreen({
  chat,
  duplicate,
  onClose,
}: {
  chat?: TaskFormChat;
  /** A task's Duplicate (#7897): New task filled in from it. */
  duplicate?: TaskFormDuplicate;
  onClose: () => void;
}) {
  const form = useNewTaskForm(useTaskFormKit(), {
    chat,
    duplicate,
    viewerId: chat?.viewerId,
    onClose,
  });
  return <TaskFormFrame form={form} />;
}

/** What Change before creating opens on: the suggestion as its card stands. */
export type SuggestionTaskSeed = TaskFormSeed;

/**
 * Change before creating, from a suggested task's card: a meeting's
 * (`spec/behavior/meetings.md` § Suggested tasks) or Frapp Intelligence's,
 * by `useSuggestionTaskForm`.
 */
export function SuggestionTaskScreen({
  seed,
  mode,
  openWho = false,
  onClose,
  onCreate,
}: {
  seed: SuggestionTaskSeed;
  /** Whose suggestion it is (`useSuggestionTaskForm`). */
  mode?: "ask";
  /** Opens on whom it is for: the card asked, and Pick someone was pressed. */
  openWho?: boolean;
  onClose: () => void;
  /** Accepts the suggestion with these fields; throws when refused. */
  onCreate: (task: TaskSuggestionEdits) => Promise<void>;
}) {
  const form = useSuggestionTaskForm(useTaskFormKit(), {
    seed,
    mode,
    accept: onCreate,
    onClose,
    onCreated: onClose,
  });
  return <TaskFormFrame form={form} openWho={openWho} />;
}

/** Make a task from posted minutes' Not tasks yet row (`useActionItemTaskForm`). */
export function ActionItemTaskScreen({
  meetingId,
  row,
  onClose,
}: {
  meetingId: string;
  row: Pick<MinutesTaskRow, "index" | "item">;
  onClose: () => void;
}) {
  const form = useActionItemTaskForm(useTaskFormKit(), {
    meetingId,
    row,
    onClose,
    onCreated: onClose,
  });
  return <TaskFormFrame form={form} />;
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
      bar={{ onCancel: onClose }}
      header={<SpokenTitle title={TASK_FORM_LABELS.editTitle} />}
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
 * Edit, the same form, from a task's screen (`/task-edit?id=<id>`), and its
 * This task or All upcoming tasks question (`useEditTaskForm`).
 */
export function EditTaskScreen({
  task,
  onClose,
}: {
  task: TaskRowModel;
  onClose: () => void;
}) {
  const { form, question } = useEditTaskForm(useTaskFormKit(), {
    task,
    onClose,
  });
  return (
    <TaskFormFrame form={form} question={<SeriesQuestion {...question} />} />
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
      bar={{ onCancel: onClose }}
      header={<SpokenTitle title={POSTING_PAGE_WORDS.editTitle} />}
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

/** The form in its `posting` mode, by `useEditPostingForm`. */
function EditPostingScreen({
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
 * The one task form (#7976), for every job it does (`mode`): New task,
 * a conversation's New task, Edit and Change before creating. Which rows
 * show is `taskFormRows`, which web's form reads too, so no job quietly
 * loses a row on one app. Every row is a pick row that opens its picker
 * under itself, or a type row typed in place (`../calendar/form-rows`).
 */
function TaskFormFrame({
  form,
  question,
  openWho = false,
}: {
  form: TaskFormModel;
  /** Opens with the people picker showing. */
  openWho?: boolean;
  /** Edit's series question, drawn over the form. */
  question?: ReactNode;
}) {
  const names = useMemberDisplayNames();
  const { mode, draft, update, pending } = form;
  const {
    words,
    rows,
    who: people,
    whose,
    set,
    leftOut,
    reach,
    followers,
    unmet,
    problemOf,
    firstDue,
    startsInName,
  } = useTaskFormFields(form);
  const guard = useUnsavedGuard({ changed: form.changed });
  const invited = draft.audience === "invited";
  const picked = draft.assigneeIds.map(people.personName);
  const who = invited
    ? TASK_FORM_LABELS.everyoneInvited
    : set
      ? [
          taskWhoSetLabel(set, people.directory, rows.grabs),
          ...(leftOut?.added ?? []).map(taskLeftOutLabel),
        ].join(", ")
      : picked.length > 0
        ? picked.join(", ")
        : null;
  const written = useStepsToWrite(form, rows.steps);
  useFailureToast(form.failure, {
    track: "task-form-screen: failed",
    retry: () => {
      if (!unmet && !pending) written.act();
    },
  });

  return (
    <Screen
      bar={{
        onCancel: () => guard.attempt(form.onClose),
        main: {
          track: "task-form-screen: action label",
          label: form.actionLabel,
          unmet,
          pending,
          onPress: written.act,
        },
      }}
      header={<SpokenTitle title={form.heading} />}
    >
      <View style={styles.form}>
        <View style={styles.inset}>
          {form.restored ? <DraftRestored onDiscard={form.onDiscard} /> : null}
          <OpenedTask
            box={whose.kind === "box" ? whose.box : null}
            lead={
              whose.kind === "face" ? (
                <Face size="medium" {...memberFace(names, whose.userId)} />
              ) : (
                <Symbol name="people" size="large" tint={paper.ink} />
              )
            }
            writing
            name={(at) => (
              <PaperField
                on="task"
                at={at}
                role="displaySmall"
                autoFocus={startsInName}
                value={draft.title}
                onChange={(title) => update({ ...draft, title })}
                label={TASK_FORM_LABELS.name}
                maxLength={TASK_TITLE_MAX_LENGTH}
              />
            )}
            about={
              rows.details
                ? (at) => (
                    <PaperField
                      on="task"
                      breaks
                      at={at}
                      role="body"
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
        </View>
        <ProblemLine problem={problemOf("title", "steps")} />
        <Group>
          {rows.people ? (
            <PickRow
              title={TASK_FORM_LABELS.people}
              value={who}
              placeholder={TASK_FORM_LABELS.addPeople}
              startOpen={openWho}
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
                  update(
                    toggleTaskFormWho(draft, choice, on, {
                      oneOnly: mode === "edit",
                    }),
                  )
                }
              />
            </PickRow>
          ) : null}
          {leftOut ? (
            // Drawn once everyone left out was added too: it is where they
            // are put back, as web's chips are.
            <PickRow
              title={TASK_FORM_LABELS.leftOut}
              value={leftOut.out.map((each) => each.name).join(", ") || null}
              placeholder={TASK_FORM_LABELS.none}
            >
              <LeftOutList
                lines={leftOut.listed.map((each) => ({
                  id: each.entry,
                  name: each.name,
                  count: each.memberIds.length,
                  color: each.color,
                  added: leftOut.added.includes(each),
                }))}
                words={{
                  add: TASK_FORM_LABELS.addLeftOut,
                  added: TASK_FORM_LABELS.leftOutAdded,
                  addNamed: TASK_FORM_LABELS.addLeftOutNamed,
                  removeNamed: TASK_FORM_LABELS.removePerson,
                }}
                track="task-form-screen: left out"
                onChange={(entry, added) =>
                  update(withTaskFormLeftOut(draft, entry, added))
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
              start={firstDue}
              onChange={(repeat) => update({ ...draft, repeat })}
            />
          ) : null}
        </Group>
        <ProblemLine problem={problemOf("people", "due", "repeat")} />
        {rows.proof || rows.points ? (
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
                kind="number"
                title={TASK_FORM_LABELS.points(words)}
                placeholder="0"
                value={draft.pointsInput}
                onChange={(pointsInput) => update({ ...draft, pointsInput })}
              />
            ) : null}
          </Group>
        ) : null}
        <ProblemLine problem={problemOf("points")} />
        {rows.from || rows.fixedDeadline || rows.upForGrabs ? (
          <Group>
            {rows.from ? (
              <ChoiceRow
                title={TASK_FORM_LABELS.from}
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
                onChange={(on) => update(withTaskFormUpForGrabs(draft, on))}
              />
            ) : null}
          </Group>
        ) : null}
        {reach ? (
          // Who may claim it, or how many copies go out for a set.
          <Text style={styles.hint}>{reach}</Text>
        ) : null}
      </View>
      {question}
      {guard.dialog}
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4], paddingTop: space[2], paddingBottom: space[8] },
  inset: { gap: space[3], paddingHorizontal: size.screenInset },
  hint: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: size.screenInset,
  },
});

/**
 * A task's Duplicate (#7897), `/task-new?duplicate=<id>`, web's
 * `DuplicateTaskPlace`: New task filled in from the task once its page has
 * read it (`useTaskDuplicate`); a task that can't be read says so.
 */
export function DuplicateTaskScreen({
  taskId,
  onClose,
}: {
  taskId: string;
  onClose: () => void;
}) {
  const { page, duplicate } = useTaskDuplicate(taskId);
  if (duplicate)
    return <NewTaskScreen duplicate={duplicate} onClose={onClose} />;
  return (
    <Screen
      bar={{ onCancel: onClose }}
      header={<SpokenTitle title={TASK_FORM_LABELS.newTitle} />}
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
