"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  taskProofRefusal,
  useApproveTaskExtension,
  useConfirmTask,
  useMemberDisplayNames,
  useNow,
  useRemoveFromTaskGroup,
  useAddSubtask,
  useRemoveStepWithUndo,
  useSetSubtaskDone,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import { loneMenuRow } from "@repo/hooks/event-menu";
import {
  TASK_ADD_PEOPLE_WORDS,
  useTaskAddPeople,
} from "@repo/hooks/task-add-people";
import { useUploadTaskPhotos } from "@repo/hooks/task-photo-upload";
import {
  markDoneProblem,
  TASK_PAGE_WORDS,
  useTaskPage,
  useTaskStatusMoves,
  type TaskPage as TaskPageData,
  type TaskPageFact,
  type TaskPagePerson,
  type TaskPageSteps,
} from "@repo/hooks/use-task-page";
import {
  taskPageMenuEntries,
  taskPageMenuKeys,
  taskPersonMenuKeys,
  type TaskPersonMenuKey,
  type TaskRowModel,
} from "@repo/hooks/task-page";
import {
  taskNudgeWaits,
  useNudgePress,
  useNudgeTask,
} from "@repo/hooks/use-task-nudges";
import {
  memberLabel,
  moreLabel,
  taskMarkDoneCheck,
  TASK_NUDGE_WORDS,
  TASK_SUBTASK_TITLE_MAX_LENGTH,
} from "@repo/validation";
import { WhoFinder } from "../calendar/who-finder";
import { beforeTheLine, useAskAboutRow } from "../ask/ask-from";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { useCalendarHome } from "../shell/place-address";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Face } from "../ui/face";
import { IconButton } from "../ui/icon-button";
import { FactSymbol } from "../ui/fact-symbol";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody, usePaneWidth } from "../ui/pane";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { AddLine, Sortable, type SortableRow } from "../ui/sortable";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonLine,
  SkeletonRow,
} from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { S } from "../ui/symbol";
import { actionFailure, useFailureToast } from "../ui/failure-toast";
import { errorToast, toast } from "../ui/toast";
import {
  AskMoreTimeDialog,
  ConfirmDialog,
  DeclineDialog,
  SendBackDialog,
} from "./task-dialogs";
import { useTaskMenu } from "./task-menu";
import {
  EMPTY_PROOF,
  HandedIn,
  OpenableTaskPhoto,
  ProofFields,
  type ProofDraft,
} from "./task-proof";
import {
  CALENDAR_TASKS_PATH,
  taskEditPath,
  taskFullEditPath,
  taskFullPagePath,
  taskPagePath,
} from "./task-paths";
import {
  PANEL_MARK,
  usePanelBack,
  usePanelDayBack,
} from "../calendar/calendar-panel";

type Ready = Extract<TaskPageData, { status: "ready" }>;

/** What a dialog on the page is open for. */
type Open =
  | { kind: "sendBack"; taskId: string; name: string }
  | { kind: "decline"; taskId: string; requestId: string; name: string }
  | { kind: "takeOff"; taskId: string; userId: string; name: string }
  | { kind: "askMore" }
  | null;

/**
 * A task's page in the new look (cutover 3A8, #7007; R3Task, R3Phones,
 * R15Calendar's "off a task"), at `/events?task=<id>` with the preview on:
 * Calendar holds tasks, as it holds events. Everything about the task is
 * here, for whoever may do it: its head, the proof Mark done waits for,
 * what was handed in, More time, the people with Send back and Confirm or
 * Decline and Approve side by side, Take off this task in a person's menu,
 * and the history. What it says, and for whom, is `useTaskPage`
 * (`@repo/hooks/use-task-page`), which the phone's screen reads too.
 *
 * Edit, for whoever may change it, opens the task's form (`&edit=1`, 3A9,
 * #7008).
 */
export function TaskPage({
  taskId,
  side = false,
  narrow = false,
}: {
  taskId: string;
  /**
   * Beside Calendar's list (#8003): the side pane, with X and an expand to
   * its own page; in a narrow window it takes the list's place, with a back
   * arrow to it. Without it, the task's own page (`&full=1`).
   */
  side?: boolean;
  narrow?: boolean;
}) {
  const router = useRouter();
  const page = useTaskPage(taskId, { fromList: true });
  // Drawn from the list's row and its own read failed: the page stays, and
  // the toast says it isn't up to date.
  const unread = page.status === "ready" ? page.unread : null;
  useFailureToast(
    unread ? actionFailure(unread.error, TASK_PAGE_WORDS.cantLoad) : null,
    { track: "task-page: read failed", retry: unread?.retry },
  );
  const nowMs = useNow();
  const calendar = shellPage(PLACE_PATHS.calendar);
  const [open, setOpen] = useState<Open>(null);
  const remove = useRemoveFromTaskGroup();
  const docked = side && !narrow;
  // Beside the list, leaving closes the panel over the list as it was;
  // the task's own page goes back to Calendar as it was left, or its Tasks.
  // Opened from another page, either goes back there.
  const calendarHome = useCalendarHome();
  const panelBack = usePanelBack(
    side ? undefined : () => calendarHome(CALENDAR_TASKS_PATH),
  );
  const back = panelBack.onBack;
  const dayBack = usePanelDayBack();
  const pathOf = side ? taskPagePath : taskFullPagePath;
  const editOf = side ? taskEditPath : taskFullEditPath;
  const hold = usePaidWriteHold();

  const ready = page.status === "ready" ? page : null;
  // The ⋯ (#7897): `taskPageMenuKeys`' rows, in its order and words, which
  // the phone's task screen draws too. What each row does is the task's one
  // menu (#8003), the same a Calendar row's right click runs.
  const menu = useTaskMenu({ onGone: back });
  const askRow = useAskAboutRow(ready !== null);
  const more: MenuEntry[] = ready
    ? beforeTheLine(
        taskPageMenuEntries(taskPageMenuKeys(ready.controls), (key) =>
          menu.entryFor(key, ready.task),
        ),
        askRow,
      )
    : [];
  // A ⋯ of one row (a member's Copy link) is that row's own icon button.
  const lone = loneMenuRow(more);

  return (
    <Pane
      width={docked ? "side" : "fill"}
      aria-label={
        side ? (ready?.task.title ?? TASK_PAGE_WORDS.eyebrow) : undefined
      }
      {...(side ? { [PANEL_MARK]: "" } : {})}
    >
      <PaneHeader
        compact={docked}
        // Docked, the head under it says the title large (the side pane's
        // own way, as a member's pane in Directory); its X names it.
        titleHidden={docked}
        title={
          ready
            ? ready.task.title
            : side
              ? TASK_PAGE_WORDS.eyebrow
              : calendar.title
        }
        back={docked ? dayBack : (dayBack ?? panelBack)}
        action={
          lone || ready?.controls.edit || docked ? (
            <>
              {docked ? (
                <IconButton
                  label={TASK_PAGE_WORDS.fullPage}
                  onClick={() => router.push(taskFullPagePath(taskId))}
                >
                  <S.expandPane />
                </IconButton>
              ) : null}
              {lone ? (
                <IconButton
                  track="task-page: lone label"
                  label={lone.label}
                  disabled={lone.disabled}
                  onClick={lone.onSelect}
                >
                  {lone.icon}
                </IconButton>
              ) : null}
              {ready?.controls.edit ? (
                <Button
                  unmet={hold.hold}
                  onClick={() => router.push(editOf(ready.task.id))}
                >
                  {TASK_PAGE_WORDS.edit}
                </Button>
              ) : null}
            </>
          ) : undefined
        }
        more={lone ? undefined : more}
        onClose={
          docked
            ? back
            : !side && calendar.closes
              ? () => router.push(CHAT_PATH)
              : undefined
        }
      />
      <PaneBody>
        <TaskPageBody
          page={page}
          onOpen={setOpen}
          onPerson={(person) => router.push(pathOf(person.taskId))}
        />
      </PaneBody>
      {menu.dialogs}
      {ready ? (
        <>
          {open?.kind === "sendBack" ? (
            <SendBackDialog
              taskId={open.taskId}
              name={open.name}
              open
              onOpenChange={(next) => (next ? null : setOpen(null))}
            />
          ) : null}
          {open?.kind === "decline" ? (
            <DeclineDialog
              taskId={open.taskId}
              requestId={open.requestId}
              name={open.name}
              open
              onOpenChange={(next) => (next ? null : setOpen(null))}
            />
          ) : null}
          {open?.kind === "askMore" ? (
            <AskMoreTimeDialog
              task={ready.task}
              now={new Date(nowMs)}
              open
              onOpenChange={(next) => (next ? null : setOpen(null))}
            />
          ) : null}
          <ConfirmDialog
            open={open?.kind === "takeOff"}
            onOpenChange={(next) => (next ? null : setOpen(null))}
            title={TASK_PAGE_WORDS.takeOffTitle(
              open?.kind === "takeOff" ? open.name : "",
            )}
            line={TASK_PAGE_WORDS.takeOffBody}
            commit={TASK_PAGE_WORDS.takeOff}
            pending={remove.isPending}
            onConfirm={() => {
              if (open?.kind !== "takeOff") return;
              const { taskId: copyId, userId, name } = open;
              remove.mutate(
                { id: copyId, assigneeIds: [userId] },
                {
                  onSuccess: () => {
                    setOpen(null);
                    toast({
                      line: TASK_PAGE_WORDS.takenOff(name),
                      track: "task-page: taken off",
                    });
                    // The copy on the page was theirs: nothing is left here.
                    if (copyId === taskId) back();
                  },
                  onError: (error) =>
                    errorToast({
                      line: failureLine(error, TASK_PAGE_WORDS.failed),
                    }),
                },
              );
            }}
          />
        </>
      ) : null}
    </Pane>
  );
}

function TaskPageBody({
  page,
  onOpen,
  onPerson,
}: {
  page: TaskPageData;
  onOpen: (open: Open) => void;
  onPerson: (person: TaskPagePerson) => void;
}) {
  switch (page.status) {
    case "loading":
      return (
        <Skeleton label={TASK_PAGE_WORDS.loading}>
          <SkeletonLine />
          <SkeletonLine />
          <SkeletonRow />
          <SkeletonRow />
        </Skeleton>
      );
    case "gone":
      return <EmptyLine>{TASK_PAGE_WORDS.gone}</EmptyLine>;
    case "error":
      return (
        <ErrorCard
          title={TASK_PAGE_WORDS.cantLoad}
          error={page.error}
          retrying={page.retrying}
          onRetry={page.retry}
        />
      );
    default:
      return (
        <>
          <TaskHead page={page} />
          {page.sentBack ? (
            <section
              aria-label={TASK_PAGE_WORDS.sentBackToYou}
              className="fr:flex fr:flex-col fr:gap-1 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-3"
            >
              <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">
                {TASK_PAGE_WORDS.sentBackToYou}
              </p>
              {page.sentBack.reason ? (
                <p className="fr:m-0 fr:text-label fr:text-text">
                  “{page.sentBack.reason}”
                </p>
              ) : null}
              {page.sentBack.meta ? (
                <p className="fr:m-0 fr:text-meta fr:text-text-muted">
                  {page.sentBack.meta}
                </p>
              ) : null}
            </section>
          ) : null}
          {page.steps ? (
            <TaskSteps taskId={page.task.id} steps={page.steps} />
          ) : null}
          {page.handedIn ? (
            <HandedIn
              taskId={page.task.id}
              title={page.task.title}
              handedIn={page.handedIn}
            />
          ) : null}
          {page.mine || page.controls.markDoneHere ? (
            <MyMoves
              page={page}
              onAskMore={() => onOpen({ kind: "askMore" })}
            />
          ) : null}
          {page.controls.nudge && page.task.groupId === null ? (
            <NudgeMove task={page.task} />
          ) : null}
          {page.people ? (
            <People page={page} onOpen={onOpen} onPerson={onPerson} />
          ) : null}
          {page.history.length > 0 ? (
            <section className="fr:flex fr:flex-col fr:gap-1">
              <SectionHeader title={TASK_PAGE_WORDS.history} />
              {page.history.map((line) => (
                <p
                  key={line.key}
                  className="fr:m-0 fr:text-label fr:text-text-muted"
                >
                  {line.title} · {line.meta}
                </p>
              ))}
            </section>
          ) : null}
        </>
      );
  }
}

/**
 * The task's steps (#7914), as today's task screen has them: each a box to
 * tick, for the assignee or an officer; an officer's × takes one off and the
 * last row adds one, where Enter adds and keeps the caret for the next, as
 * the agenda's add line does. Rows wrap, since a step is read whole. A paid
 * write on hold leaves the boxes read only.
 */
function TaskSteps({
  taskId,
  steps,
}: {
  taskId: string;
  steps: TaskPageSteps;
}) {
  const tick = useSetSubtaskDone();
  const add = useAddSubtask();
  const remove = useRemoveStepWithUndo();
  const hold = usePaidWriteHold();
  const writable = !hold.hold;
  const failed = (error: unknown) =>
    errorToast({ line: failureLine(error, TASK_PAGE_WORDS.stepFailed) });
  const rows: SortableRow[] = steps.rows.map((step) => ({
    key: step.id,
    label: step.title,
    quiet: step.done,
    struck: step.done,
    title: (
      <Checkbox
        track="task-page: step title"
        checked={step.done}
        disabled={!steps.canTick || !writable}
        onCheckedChange={(done) =>
          tick.mutate({ taskId, subtaskId: step.id, done }, { onError: failed })
        }
      >
        {step.title}
      </Checkbox>
    ),
    trailing:
      steps.canEdit && writable ? (
        <IconButton
          size="small"
          label={TASK_PAGE_WORDS.removeStep(step.title)}
          word={TASK_PAGE_WORDS.removeStepWord}
          onClick={() =>
            remove.remove(taskId, step, {
              failed,
              removed: (undo) =>
                toast({
                  line: TASK_PAGE_WORDS.stepRemoved,
                  action: { label: TASK_PAGE_WORDS.undo, onAction: undo },
                }),
            })
          }
        >
          <S.close aria-hidden="true" />
        </IconButton>
      ) : undefined,
  }));
  return (
    <section
      aria-label={TASK_PAGE_WORDS.steps}
      className="fr:flex fr:flex-col fr:gap-2"
    >
      <SectionHeader
        title={TASK_PAGE_WORDS.steps}
        count={steps.count ?? undefined}
      />
      <Sortable
        label={TASK_PAGE_WORDS.steps}
        rows={rows}
        movable={false}
        gripSpace={false}
        onMove={() => {}}
      >
        {steps.canEdit && writable && !steps.full ? (
          <AddLine
            label={TASK_PAGE_WORDS.addStep}
            placeholder={
              steps.rows.length > 0
                ? TASK_PAGE_WORDS.stepPlaceholder
                : TASK_PAGE_WORDS.addStep
            }
            maxLength={TASK_SUBTASK_TITLE_MAX_LENGTH}
            onAdd={(text) => {
              const title = text.trim();
              if (!title) return false;
              add.mutate({ taskId, title }, { onError: failed });
              return true;
            }}
          />
        ) : null}
      </Sortable>
    </section>
  );
}

/**
 * "Task", the name, when it is due, and the quiet line (R3Task). The name
 * is the header's `h1` too, read aloud there, so here it is drawn only.
 */
function TaskHead({ page }: { page: Ready }) {
  return (
    <TaskHeadView
      eyebrow={TASK_PAGE_WORDS.eyebrow}
      facts={page.facts}
      title={page.task.title}
      due={page.due}
      dueUrgent={page.dueUrgent}
      meta={page.meta}
      description={page.task.description}
    >
      {page.moreTimeLines.map((line) => (
        <p
          key={line.text}
          className={
            line.tone === "danger"
              ? "fr:m-0 fr:text-meta fr:text-bad"
              : "fr:m-0 fr:text-meta fr:text-text-muted"
          }
        >
          {line.text}
        </p>
      ))}
    </TaskHeadView>
  );
}

/**
 * A task's head, and a posting's (#7840): the eyebrow with the facts'
 * symbols, the name large, the due, a quiet line and the details.
 */
export function TaskHeadView({
  eyebrow,
  facts,
  title,
  due,
  dueUrgent,
  meta,
  description,
  children,
}: {
  eyebrow: string;
  facts: readonly TaskPageFact[];
  title: string;
  due: string;
  dueUrgent: boolean;
  meta: string | null;
  description: string | null | undefined;
  children?: ReactNode;
}) {
  return (
    <div className="fr:flex fr:flex-col fr:gap-1">
      <div className="fr:flex fr:items-center fr:gap-2 fr:text-label fr:text-text-muted">
        {eyebrow}
        {facts.length > 0 ? (
          <span className="fr:flex fr:items-center">
            {facts.map((fact) => (
              <FactSymbol
                key={fact.kind}
                icon={FACT_ICONS[fact.kind]}
                word={fact.word}
                label={fact.label}
              />
            ))}
          </span>
        ) : null}
      </div>
      <p aria-hidden="true" className="fr:m-0 fr:text-display fr:text-text">
        {title}
      </p>
      <p
        className={
          dueUrgent
            ? "fr:m-0 fr:text-body fr:font-semibold fr:text-bad"
            : "fr:m-0 fr:text-body fr:font-semibold fr:text-text"
        }
      >
        {due}
      </p>
      {meta ? (
        <p className="fr:m-0 fr:text-label fr:text-text-muted">{meta}</p>
      ) : null}
      {description ? (
        <p className="fr:m-0 fr:mt-2 fr:text-body fr:whitespace-pre-wrap fr:text-text">
          {description}
        </p>
      ) : null}
      {children}
    </div>
  );
}

/** Each fact's symbol (#7897); the phone draws the same kinds. */
const FACT_ICONS: Record<TaskPageFact["kind"], ReactNode> = {
  repeats: <S.repeat />,
  photo: <S.camera />,
  link: <S.link />,
  points: <S.points />,
  fixedDeadline: <S.lock />,
};

/**
 * The assignee's own moves (R3Phones' member pages): the proof, then More
 * time and Mark done, Mark done greyed until its proof is there; or Mark
 * not done on their own completion an officer hasn't confirmed. An officer
 * marking a member's task done for them gets the same proof and Mark done.
 */
function MyMoves({ page, onAskMore }: { page: Ready; onAskMore: () => void }) {
  const { task, controls } = page;
  const moves = useTaskStatusMoves();
  const upload = useUploadTaskPhotos();
  const hold = usePaidWriteHold();
  const [draft, setDraft] = useState<ProofDraft>(EMPTY_PROOF);
  const [sending, setSending] = useState(false);
  const sentBack = page.sentBack !== null;
  const proofDraft = {
    link: draft.link,
    note: draft.note,
    photoCount: draft.photos.length,
  };
  const missing = markDoneProblem(
    { proofKind: task.proofKind, sentBack },
    proofDraft,
  );

  async function markDone() {
    const check = taskMarkDoneCheck(
      { proofKind: task.proofKind, sentBack },
      proofDraft,
    );
    if (!check.ok || sending) return;
    setSending(true);
    try {
      const photoPaths =
        draft.photos.length > 0 ? await upload(draft.photos) : [];
      await moves.markDone(task, {
        photoPaths,
        link: check.proof.proofLink,
        note: check.proof.completionNote,
      });
      setDraft(EMPTY_PROOF);
    } catch (error) {
      errorToast({
        line:
          taskProofRefusal(error) ?? failureLine(error, TASK_PAGE_WORDS.failed),
        track: "task-page: task proof refusal",
      });
    } finally {
      setSending(false);
    }
  }

  // Mark done is the assignee's: an officer looking in has Mark done for
  // them in the ⋯ instead (`markDoneForThem`).
  if (!controls.markDoneHere && !controls.reopen && !controls.askForMoreTime) {
    return null;
  }
  return (
    <section className="fr:flex fr:flex-col fr:gap-3">
      {controls.markDoneHere ? (
        <ProofFields
          proofKind={task.proofKind}
          sentBack={sentBack}
          draft={draft}
          onChange={setDraft}
        />
      ) : null}
      <div className="fr:flex fr:flex-wrap fr:gap-2">
        {controls.askForMoreTime ? (
          <Button unmet={hold.hold} onClick={onAskMore}>
            {TASK_PAGE_WORDS.moreTime}
          </Button>
        ) : null}
        {controls.markDoneHere ? (
          <Button
            variant="main"
            pending={sending}
            unmet={hold.hold ?? missing}
            onClick={() => void markDone()}
          >
            {TASK_PAGE_WORDS.markDone}
          </Button>
        ) : null}
        {controls.reopen ? (
          <Button
            pending={moves.pending}
            unmet={hold.hold}
            onClick={() =>
              void moves.reopen(task).catch((error: unknown) =>
                errorToast({
                  line: failureLine(error, TASK_PAGE_WORDS.failed),
                }),
              )
            }
          >
            <S.retry aria-hidden="true" />
            {TASK_PAGE_WORDS.reopen}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

/**
 * Nudge (#8003), the main press for whoever gave someone else's open task
 * or an officer looking in, where its member has Mark done: one push to
 * them, once a day per task, so inside the day it reads Nudged and waits.
 * A task given to many is nudged from the Overdue heading's Nudge all.
 */
function NudgeMove({ task }: { task: TaskRowModel }) {
  const nowMs = useNow();
  const send = useNudgeTask();
  const { nameFor } = useMemberDisplayNames();
  const nudge = useNudgePress(send, toast, (userId) =>
    memberLabel(nameFor(userId) ?? null, userId),
  );
  const hold = usePaidWriteHold();
  const waits = taskNudgeWaits(task, nowMs);
  return (
    <div className="fr:flex fr:flex-wrap fr:gap-2">
      <Button
        variant="main"
        pending={send.isPending}
        unmet={hold.hold ?? (waits ? TASK_NUDGE_WORDS.already : null)}
        onClick={() => nudge(task)}
      >
        <S.nudge aria-hidden="true" />
        {waits ? TASK_NUDGE_WORDS.nudged : TASK_NUDGE_WORDS.nudge}
      </Button>
    </div>
  );
}

/**
 * People (R3Task): everyone the task went to, each with where their part
 * stands, and the one choice waiting on the viewer beside it: Send back and
 * Confirm, or Decline and Approve, both answers together. Take off this
 * task is last in a person's menu, in red (R15Calendar). A row opens that
 * person's part. On a group task Add people opens the finder beside the
 * heading (#8303).
 */
function People({
  page,
  onOpen,
  onPerson,
}: {
  page: Ready;
  onOpen: (open: Open) => void;
  onPerson: (person: TaskPagePerson) => void;
}) {
  const people = page.people!;
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  const confirm = useConfirmTask();
  const approve = useApproveTaskExtension();
  const hold = usePaidWriteHold();
  const [acting, setActing] = useState<string | null>(null);
  const failed = (error: unknown) =>
    errorToast({ line: failureLine(error, TASK_PAGE_WORDS.failed) });
  // Beside Calendar's list (#8003) a row keeps its name readable: the one
  // button waiting on the officer stands for the status, and the proof's
  // thumbnail is a tap away on that person's own part.
  const tight = usePaneWidth() === "side";
  // Nudge a person about their part (#8003), from their row's ⋯.
  const nudge = useNudgePress(useNudgeTask(), toast, (userId) =>
    memberLabel(nameFor(userId) ?? null, userId),
  );
  const add = useTaskAddPeople(page, {
    hold: hold.hold,
    say: (line) => toast({ line, track: "task-page: add people" }),
  });
  useFailureToast(add.failure, {
    track: "task-page: add people failed",
    retry: add.tryAgain,
  });

  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader
        title={TASK_PAGE_WORDS.people}
        count={people.count}
        action={
          add.offered ? (
            <WhoFinder
              peopleOnly
              label={TASK_ADD_PEOPLE_WORDS.open}
              choices={add.choices}
              loading={add.loading}
              picked={add.picked}
              held={add.held}
              onToggle={add.toggle}
              submit={add.submit}
              onDismiss={add.dismiss}
              trigger={<LinkButton>{TASK_ADD_PEOPLE_WORDS.open}</LinkButton>}
            />
          ) : undefined
        }
      />
      <Group>
        {people.rows.map((person) => (
          <Row
            key={person.taskId}
            lead={
              <Face
                name={person.name}
                src={avatarFor(person.userId)}
                tint={avatarTintFor(person.userId)}
              />
            }
            title={person.name}
            meta={person.line || undefined}
            current={person.taskId === page.task.id && people.rows.length > 1}
            onOpen={
              person.taskId === page.task.id
                ? undefined
                : () => onPerson(person)
            }
            trailing={
              <>
                {person.review && person.photo && !tight ? (
                  <OpenableTaskPhoto
                    taskId={person.taskId}
                    title={page.task.title}
                    photo={person.photo}
                    size="thumb"
                  />
                ) : null}
                {person.mark &&
                !(tight && (person.review || person.extensionId)) ? (
                  <StatusSymbol
                    status={person.mark.status}
                    word={person.mark.word}
                  />
                ) : null}
                {person.review ? (
                  <Button
                    size="small"
                    variant="main"
                    unmet={hold.hold}
                    pending={acting === `confirm:${person.taskId}`}
                    disabled={acting !== null}
                    onClick={() => {
                      setActing(`confirm:${person.taskId}`);
                      confirm.mutate(person.taskId, {
                        onError: failed,
                        onSettled: () => setActing(null),
                      });
                    }}
                  >
                    {TASK_PAGE_WORDS.confirm}
                  </Button>
                ) : null}
                {person.extensionId ? (
                  <Button
                    size="small"
                    pending={acting === `approve:${person.taskId}`}
                    disabled={acting !== null}
                    onClick={() => {
                      setActing(`approve:${person.taskId}`);
                      approve.mutate(
                        {
                          taskId: person.taskId,
                          requestId: person.extensionId!,
                        },
                        { onError: failed, onSettled: () => setActing(null) },
                      );
                    }}
                  >
                    {TASK_PAGE_WORDS.approve}
                  </Button>
                ) : null}
                <PersonMenu
                  person={person}
                  disabled={acting !== null}
                  hold={hold.hold}
                  onOpen={onOpen}
                  onNudge={(them) =>
                    nudge({ id: them.taskId, assigneeId: them.userId })
                  }
                />
              </>
            }
          />
        ))}
      </Group>
    </section>
  );
}

const PERSON_ICONS: Record<TaskPersonMenuKey, ReactNode> = {
  nudge: <S.nudge />,
  sendBack: <S.undo />,
  decline: <S.close />,
  takeOff: <S.removeMember />,
};

/**
 * A person row's ⋯ (#7897): the rare answers (`taskPersonMenuKeys`), Send
 * back beside a Confirm, Decline beside an Approve, then after a line Take
 * off this task, in red. The main answer is the row's own button.
 */
function PersonMenu({
  person,
  disabled,
  hold,
  onOpen,
  onNudge,
}: {
  person: TaskPagePerson;
  disabled: boolean;
  hold: string | null;
  onOpen: (open: Open) => void;
  onNudge: (person: TaskPagePerson) => void;
}) {
  const keys = taskPersonMenuKeys(person);
  if (keys.length === 0) return null;
  const entries: MenuEntry[] = [];
  for (const key of keys) {
    if (key === "takeOff" && entries.length > 0) entries.push("separator");
    if (key === "nudge") {
      entries.push({
        label: person.nudgeWaits
          ? TASK_NUDGE_WORDS.nudged
          : TASK_NUDGE_WORDS.nudge,
        icon: PERSON_ICONS.nudge,
        disabled: disabled || person.nudgeWaits || hold !== null,
        onSelect: () => onNudge(person),
      });
      continue;
    }
    entries.push({
      label:
        key === "sendBack"
          ? TASK_PAGE_WORDS.sendBack
          : key === "decline"
            ? TASK_PAGE_WORDS.decline
            : TASK_PAGE_WORDS.takeOff,
      icon: PERSON_ICONS[key],
      danger: key === "takeOff",
      disabled: disabled || (key === "sendBack" && hold !== null),
      onSelect: () =>
        onOpen(
          key === "sendBack"
            ? { kind: "sendBack", taskId: person.taskId, name: person.name }
            : key === "decline"
              ? {
                  kind: "decline",
                  taskId: person.taskId,
                  requestId: person.extensionId!,
                  name: person.name,
                }
              : {
                  kind: "takeOff",
                  taskId: person.taskId,
                  userId: person.userId,
                  name: person.name,
                },
        ),
    });
  }
  return (
    <MoreMenu size="small" label={moreLabel(person.name)} entries={entries} />
  );
}
