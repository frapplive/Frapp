"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { taskProofRefusal, useMemberDisplayNames, useNow } from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import { loneMenuRow } from "@repo/hooks/event-menu";
import {
  TASK_ADD_PEOPLE_WORDS,
  useTaskAddPeople,
} from "@repo/hooks/task-add-people";
import { useUploadTaskPhotos } from "@repo/hooks/task-photo-upload";
import { beforeTheLine } from "@repo/hooks/task-row-menu";
import {
  TASK_PAGE_WORDS,
  useTaskPage,
  type TaskPage as TaskPageData,
  type TaskPagePerson,
  type TaskPageSteps,
} from "@repo/hooks/use-task-page";
import {
  EMPTY_TASK_PROOF,
  taskNoteBox,
  taskPersonMenuEntries,
  useMarkDoneWithProof,
  useTakeOffTask,
  useTaskNudge,
  useTaskPeopleAnswers,
  useTaskStepMoves,
  type TaskPageOpen,
  type TaskProofDraft,
} from "@repo/hooks/use-task-page-moves";
import {
  taskPageMenuEntries,
  taskPageMenuKeys,
  type TaskPersonMenuKey,
  type TaskRowModel,
} from "@repo/hooks/task-page";
import type { PaperBox } from "@repo/hooks/paper-box";
import { taskNudgeWaits } from "@repo/hooks/use-task-nudges";
import { TaskNote } from "@repo/ui/web/task-note";
import { moreLabel, TASK_NUDGE_WORDS } from "@repo/validation";
import { useAskAboutRow } from "../ask/ask-from";
import { useCalendarMoves } from "../calendar/calendar-moves";
import { WhoFinder } from "../calendar/who-finder";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { IconButton } from "../ui/icon-button";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { RecordBars } from "../ui/record-bars";
import { PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody, usePaneWidth } from "../ui/pane";
import { BoxPress } from "../ui/paper";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard } from "../ui/states";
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
import { NoteSteps } from "./note-steps";
import { useTaskMenu } from "./task-menu";
import { HandedIn, OpenableTaskPhoto, ProofFields } from "./task-proof";
import {
  CALENDAR_TASKS_PATH,
  taskEditPath,
  taskFullEditPath,
  taskFullPagePath,
  taskPagePath,
} from "./task-paths";
import { PANEL_MARK, usePanelBack } from "../calendar/calendar-panel";

type Ready = Extract<TaskPageData, { status: "ready" }>;

const failed = (error: unknown) =>
  errorToast({ line: failureLine(error, TASK_PAGE_WORDS.failed) });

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
  const go = useCalendarMoves();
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
  const [open, setOpen] = useState<TaskPageOpen>(null);
  const docked = side && !narrow;
  // Beside the list, leaving closes the panel over the list as it was;
  // the task's own page goes back to the list it was opened over, or Tasks.
  // Opened from another page, either goes back there.
  const panelBack = usePanelBack(side ? undefined : CALENDAR_TASKS_PATH);
  const back = panelBack.onBack;
  const pathOf = side ? taskPagePath : taskFullPagePath;
  const editOf = side ? taskEditPath : taskFullEditPath;
  const hold = usePaidWriteHold();
  const takeOff = useTakeOffTask({
    taskId,
    open,
    say: (line) => toast({ line, track: "task-page: taken off" }),
    failed,
    onOff: (wasThisPart) => {
      setOpen(null);
      if (wasThisPart) back();
    },
  });

  const ready = page.status === "ready" ? page : null;
  // The ⋯ (#7897): `taskPageMenuKeys`' rows, in its order and words, which
  // the phone's task screen draws too. What each row does is the task's one
  // menu (#8003), the same a Calendar row's right click runs.
  const menu = useTaskMenu({ onGone: back });
  // Ask with this task attached (#8548) ends the first part.
  const askRow = useAskAboutRow("task", ready?.task.id ?? null);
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
        side ? (ready?.task.title ?? TASK_PAGE_WORDS.title) : undefined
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
              ? TASK_PAGE_WORDS.title
              : calendar.title
        }
        back={docked ? undefined : panelBack}
        action={
          lone || ready?.controls.edit || docked ? (
            <>
              {docked ? (
                <IconButton
                  label={TASK_PAGE_WORDS.fullPage}
                  onClick={() => go.open(taskFullPagePath(taskId))}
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
                  onClick={() => go.open(editOf(ready.task.id))}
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
          onPerson={(person) => go.open(pathOf(person.taskId))}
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
            {...takeOff}
            onOpenChange={(next) => (next ? null : setOpen(null))}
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
  onOpen: (open: TaskPageOpen) => void;
  onPerson: (person: TaskPagePerson) => void;
}) {
  switch (page.status) {
    case "loading":
      return <RecordBars label={TASK_PAGE_WORDS.loading} />;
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
        <ReadyBody
          // Proof put together for one task never goes in with another.
          key={page.task.id}
          page={page}
          onOpen={onOpen}
          onPerson={onPerson}
        />
      );
  }
}

function ReadyBody({
  page,
  onOpen,
  onPerson,
}: {
  page: Ready;
  onOpen: (open: TaskPageOpen) => void;
  onPerson: (person: TaskPagePerson) => void;
}) {
  const upload = useUploadTaskPhotos();
  const hold = usePaidWriteHold();
  const [draft, setDraft] = useState<TaskProofDraft<File>>(EMPTY_TASK_PROOF);
  const proof = useMarkDoneWithProof(page, draft, {
    upload,
    onDone: () => setDraft(EMPTY_TASK_PROOF),
    failed: (error) =>
      errorToast({
        line:
          taskProofRefusal(error) ?? failureLine(error, TASK_PAGE_WORDS.failed),
        track: "task-page: task proof refusal",
      }),
    hold: hold.hold,
    say: (line) => toast({ line, track: "task-page: box waits" }),
  });
  return (
    <>
      <OpenedNote page={page} tick={proof.tick} />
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
      {page.handedIn ? (
        <HandedIn
          taskId={page.task.id}
          title={page.task.title}
          handedIn={page.handedIn}
        />
      ) : null}
      <MyMoves
        page={page}
        draft={draft}
        onDraft={setDraft}
        proof={proof}
        hold={hold.hold}
        onAskMore={() => onOpen({ kind: "askMore" })}
      />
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

/**
 * The task as its note, opened: the box that is theirs to tick, its name,
 * when it is due, who gave it, its details, and its steps. The name is the
 * header's `h1` too, read aloud there, so here it is drawn only.
 */
function OpenedNote({ page, tick }: { page: Ready; tick: PaperBox | null }) {
  const { task } = page;
  return (
    <TaskNote
      box={taskNoteBox(page)}
      over={
        tick ? <BoxPress box={tick} className="fr:top-1 fr:size-touch" /> : null
      }
      name={(at) => (
        <p aria-hidden="true" className={at}>
          {task.title}
        </p>
      )}
      due={page.due}
      urgent={page.dueUrgent}
      late={page.late}
      by={page.meta}
      about={task.description}
      labels={page.labels}
      lines={page.moreTimeLines.map(({ text, tone }) => ({
        text,
        bad: tone === "danger",
      }))}
    >
      {page.steps ? <TaskSteps taskId={task.id} steps={page.steps} /> : null}
    </TaskNote>
  );
}

/**
 * Its steps (#7914): the assignee or an officer ticks one, and an officer
 * (`tasks:manage`) adds and removes them. A paid write on hold leaves the
 * boxes read only.
 */
function TaskSteps({
  taskId,
  steps,
}: {
  taskId: string;
  steps: TaskPageSteps;
}) {
  const [typed, setTyped] = useState("");
  const moves = useTaskStepMoves(taskId, steps, {
    hold: usePaidWriteHold().hold,
    failed: (error) =>
      errorToast({ line: failureLine(error, TASK_PAGE_WORDS.stepFailed) }),
    notify: toast,
  });
  return (
    <NoteSteps
      steps={steps.rows.map((step) => ({ ...step, key: step.id }))}
      held={!moves.canTick}
      onTick={(step) => moves.tick(step.key, !step.done)}
      onRemove={
        moves.canEdit
          ? ({ key, title, done }) => moves.remove({ id: key, title, done })
          : undefined
      }
      add={
        moves.canAdd
          ? {
              typed,
              placeholder: moves.placeholder,
              onType: setTyped,
              onAdd: () => {
                if (moves.add(typed)) setTyped("");
              },
            }
          : undefined
      }
    />
  );
}

/**
 * The assignee's own moves (R3Phones' member pages): the proof, then More
 * time and Mark done, Mark done greyed until its proof is there; or Mark
 * not done on their own completion an officer hasn't confirmed. An officer
 * marking a member's task done for them gets the same proof and Mark done.
 */
function MyMoves({
  page: { task, controls, sentBack },
  draft,
  onDraft,
  proof,
  hold,
  onAskMore,
}: {
  page: Ready;
  draft: TaskProofDraft<File>;
  onDraft: (draft: TaskProofDraft<File>) => void;
  proof: ReturnType<typeof useMarkDoneWithProof>;
  hold: string | null;
  onAskMore: () => void;
}) {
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
          sentBack={sentBack !== null}
          draft={draft}
          onChange={onDraft}
        />
      ) : null}
      <div className="fr:flex fr:flex-wrap fr:gap-2">
        {controls.askForMoreTime ? (
          <Button unmet={hold} onClick={onAskMore}>
            {TASK_PAGE_WORDS.moreTime}
          </Button>
        ) : null}
        {controls.markDoneHere ? (
          <Button
            variant="main"
            pending={proof.sending}
            unmet={proof.unmet}
            onClick={() => void proof.markDone()}
          >
            {TASK_PAGE_WORDS.markDone}
          </Button>
        ) : null}
        {controls.reopen ? (
          <Button
            pending={proof.moving}
            unmet={hold}
            onClick={() => void proof.reopen()}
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
  const { nudge, pending } = useTaskNudge(toast);
  const hold = usePaidWriteHold();
  const waits = taskNudgeWaits(task, nowMs);
  return (
    <div className="fr:flex fr:flex-wrap fr:gap-2">
      <Button
        variant="main"
        pending={pending}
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
  onOpen: (open: TaskPageOpen) => void;
  onPerson: (person: TaskPagePerson) => void;
}) {
  const people = page.people!;
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  const answers = useTaskPeopleAnswers(failed);
  const { acting } = answers;
  const hold = usePaidWriteHold();
  // Beside Calendar's list (#8003) a row keeps its name readable: the one
  // button waiting on the officer stands for the status, and the proof's
  // thumbnail is a tap away on that person's own part.
  const tight = usePaneWidth() === "side";
  // Nudge a person about their part (#8003), from their row's ⋯.
  const { nudge } = useTaskNudge(toast);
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
                    onClick={() => answers.confirm(person)}
                  >
                    {TASK_PAGE_WORDS.confirm}
                  </Button>
                ) : null}
                {person.extensionId ? (
                  <Button
                    size="small"
                    unmet={hold.hold}
                    pending={acting === `approve:${person.taskId}`}
                    disabled={acting !== null}
                    onClick={() => answers.approve(person)}
                  >
                    {TASK_PAGE_WORDS.approve}
                  </Button>
                ) : null}
                <PersonMenu
                  name={person.name}
                  entries={taskPersonMenuEntries(person, {
                    icons: PERSON_ICONS,
                    hold: hold.hold,
                    disabled: acting !== null,
                    onOpen,
                    onNudge: nudge,
                  })}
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

/** A person row's ⋯, by `taskPersonMenuEntries`; nothing when it is empty. */
function PersonMenu({ name, entries }: { name: string; entries: MenuEntry[] }) {
  if (entries.length === 0) return null;
  return <MoreMenu size="small" label={moreLabel(name)} entries={entries} />;
}
