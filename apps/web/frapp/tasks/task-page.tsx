"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  taskProofRefusal,
  useApproveTaskExtension,
  useConfirmTask,
  useDeleteTask,
  useMemberDisplayNames,
  useNow,
  useReleaseTask,
  useRemoveFromTaskGroup,
  useAddSubtask,
  useRemoveStepWithUndo,
  useSetSubtaskDone,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { loneMenuRow } from "@repo/hooks/event-menu";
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
  taskDeleteTarget,
  taskPageMenuEntries,
  taskPageMenuKeys,
  taskPersonMenuKeys,
  type TaskPageMenuKey,
  type TaskPersonMenuKey,
} from "@repo/hooks/task-page";
import {
  moreLabel,
  taskMarkDoneCheck,
  recordMentionAddress,
  TASK_SUBTASK_TITLE_MAX_LENGTH,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { copyText } from "../ui/copy";
import { Face } from "../ui/face";
import { IconButton } from "../ui/icon-button";
import { FactSymbol } from "../ui/fact-symbol";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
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
import { toast } from "../ui/toast";
import {
  AskMoreTimeDialog,
  ConfirmDialog,
  DeclineDialog,
  SendBackDialog,
} from "./task-dialogs";
import {
  EMPTY_PROOF,
  HandedIn,
  OpenableTaskPhoto,
  ProofFields,
  type ProofDraft,
} from "./task-proof";
import {
  CALENDAR_TASKS_PATH,
  duplicateTaskPath,
  taskEditPath,
  taskPagePath,
} from "./task-paths";

type Ready = Extract<TaskPageData, { status: "ready" }>;

/** What a dialog on the page is open for. */
type Open =
  | { kind: "sendBack"; taskId: string; name: string }
  | { kind: "decline"; taskId: string; requestId: string; name: string }
  | { kind: "takeOff"; taskId: string; userId: string; name: string }
  | { kind: "delete"; everyone: boolean }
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
export function TaskPage({ taskId }: { taskId: string }) {
  const router = useRouter();
  const page = useTaskPage(taskId);
  const nowMs = useNow();
  const calendar = shellPage(PLACE_PATHS.calendar);
  const [open, setOpen] = useState<Open>(null);
  const release = useReleaseTask();
  const remove = useRemoveFromTaskGroup();
  const del = useDeleteTask();
  const moves = useTaskStatusMoves();
  const back = () => router.push(CALENDAR_TASKS_PATH);
  const hold = usePaidWriteHold();

  const ready = page.status === "ready" ? page : null;
  // The ⋯ (#7897): `taskPageMenuKeys`' rows, in its order and words, which
  // the phone's task screen draws too.
  const entryFor = (key: TaskPageMenuKey, task: Ready["task"]): MenuEntry => {
    switch (key) {
      // An officer's, on someone else's task that owes no proof.
      case "markDoneForThem":
        return {
          label: TASK_PAGE_WORDS.markDoneForThem,
          icon: <S.check />,
          disabled: hold.hold !== null,
          onSelect: () =>
            void moves
              .markDone(task, {
                photoPaths: [],
                link: undefined,
                note: undefined,
              })
              .then(
                () => toast({ line: TASK_PAGE_WORDS.markedDoneForThem }),
              )
              .catch((error: unknown) =>
                toast({
                  line: `${TASK_PAGE_WORDS.failed} ${errorCopy(error)}`,
                }),
              ),
        };
      case "start":
        return {
          label: TASK_PAGE_WORDS.start,
          icon: <S.start />,
          onSelect: () =>
            void moves.start(task).catch((error: unknown) =>
              toast({
                line: `${TASK_PAGE_WORDS.failed} ${errorCopy(error)}`,
              }),
            ),
        };
      case "release":
        return {
          label: TASK_PAGE_WORDS.giveBack,
          icon: <S.undo />,
          onSelect: () =>
            release.mutate(task.id, {
              onSuccess: () => {
                toast({ line: TASK_PAGE_WORDS.givenBack });
                back();
              },
              onError: (error) =>
                toast({
                  line: `${TASK_PAGE_WORDS.failed} ${errorCopy(error)}`,
                }),
            }),
        };
      case "duplicate":
        return {
          label: TASK_PAGE_WORDS.duplicate,
          icon: <S.duplicate />,
          disabled: hold.hold !== null,
          onSelect: () => router.push(duplicateTaskPath(task.id)),
        };
      case "copyLink":
        return {
          label: TASK_PAGE_WORDS.copyLink,
          icon: <S.link />,
          onSelect: () =>
            copyText(
              // The task mention's address, which chat turns into its chip and the
              // new look sends on to the task's page.
              recordMentionAddress("task", task.id, window.location.origin),
              TASK_PAGE_WORDS.linkCopied,
              TASK_PAGE_WORDS.copyFailed,
            ),
        };
      case "delete":
        return {
          label: TASK_PAGE_WORDS.delete,
          icon: <S.delete />,
          danger: true,
          onSelect: () => setOpen({ kind: "delete", everyone: false }),
        };
      // Every copy of a task given to many, last (`taskDeleteTarget`).
      case "deleteForEveryone":
        return {
          label: TASK_PAGE_WORDS.deleteForEveryone,
          icon: <S.delete />,
          danger: true,
          onSelect: () => setOpen({ kind: "delete", everyone: true }),
        };
    }
  };
  const more: MenuEntry[] = ready
    ? taskPageMenuEntries(taskPageMenuKeys(ready.controls), (key) =>
        entryFor(key, ready.task),
      )
    : [];
  // A ⋯ of one row (a member's Copy link) is that row's own icon button.
  const lone = loneMenuRow(more);

  return (
    <Pane>
      <PaneHeader
        title={ready ? ready.task.title : calendar.title}
        back={{ to: TASK_PAGE_WORDS.back, onBack: back }}
        action={
          lone || ready?.controls.edit ? (
            <>
              {lone ? (
                <IconButton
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
                  onClick={() => router.push(taskEditPath(ready.task.id))}
                >
                  {TASK_PAGE_WORDS.edit}
                </Button>
              ) : null}
            </>
          ) : undefined
        }
        more={lone ? undefined : more}
        onClose={calendar.closes ? () => router.push(CHAT_PATH) : undefined}
      />
      <PaneBody>
        <TaskPageBody
          page={page}
          onOpen={setOpen}
          onPerson={(person) => router.push(taskPagePath(person.taskId))}
        />
      </PaneBody>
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
                    toast({ line: TASK_PAGE_WORDS.takenOff(name) });
                    // The copy on the page was theirs: nothing is left here.
                    if (copyId === taskId) back();
                  },
                  onError: (error) =>
                    toast({
                      line: `${TASK_PAGE_WORDS.failed} ${errorCopy(error)}`,
                    }),
                },
              );
            }}
          />
          <ConfirmDialog
            open={open?.kind === "delete"}
            onOpenChange={(next) => (next ? null : setOpen(null))}
            title={
              open?.kind === "delete" && open.everyone
                ? TASK_PAGE_WORDS.deleteForEveryoneTitle
                : TASK_PAGE_WORDS.deleteTitle
            }
            line={
              open?.kind === "delete" && open.everyone
                ? TASK_PAGE_WORDS.deleteForEveryoneBody
                : ready.task.groupId
                  ? TASK_PAGE_WORDS.deleteOneBody
                  : TASK_PAGE_WORDS.deleteBody
            }
            commit={
              open?.kind === "delete" && open.everyone
                ? TASK_PAGE_WORDS.deleteForEveryone
                : TASK_PAGE_WORDS.delete
            }
            pending={del.isPending}
            onConfirm={() =>
              del.mutate(
                taskDeleteTarget(
                  ready.task.id,
                  open?.kind === "delete" && open.everyone
                    ? "group"
                    : "instance",
                ),
                {
                  onSuccess: () => {
                    setOpen(null);
                    toast({ line: TASK_PAGE_WORDS.deleted });
                    back();
                  },
                  onError: (error) =>
                    toast({
                      line: `${TASK_PAGE_WORDS.failed} ${errorCopy(error)}`,
                    }),
                },
              )
            }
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
    toast({ line: `${TASK_PAGE_WORDS.stepFailed} ${errorCopy(error)}` });
  const rows: SortableRow[] = steps.rows.map((step) => ({
    key: step.id,
    label: step.title,
    quiet: step.done,
    struck: step.done,
    title: (
      <Checkbox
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
    <div className="fr:flex fr:flex-col fr:gap-1">
      <div className="fr:flex fr:items-center fr:gap-2 fr:text-label fr:text-text-muted">
        {TASK_PAGE_WORDS.eyebrow}
        {page.facts.length > 0 ? (
          <span className="fr:flex fr:items-center">
            {page.facts.map((fact) => (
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
        {page.task.title}
      </p>
      <p
        className={
          page.dueUrgent
            ? "fr:m-0 fr:text-body fr:font-semibold fr:text-bad"
            : "fr:m-0 fr:text-body fr:font-semibold fr:text-text"
        }
      >
        {page.due}
      </p>
      {page.meta ? (
        <p className="fr:m-0 fr:text-label fr:text-text-muted">{page.meta}</p>
      ) : null}
      {page.task.description ? (
        <p className="fr:m-0 fr:mt-2 fr:text-body fr:whitespace-pre-wrap fr:text-text">
          {page.task.description}
        </p>
      ) : null}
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
      toast({
        line:
          taskProofRefusal(error) ??
          `${TASK_PAGE_WORDS.failed} ${errorCopy(error)}`,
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
                toast({
                  line: `${TASK_PAGE_WORDS.failed} ${errorCopy(error)}`,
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
 * People (R3Task): everyone the task went to, each with where their part
 * stands, and the one choice waiting on the viewer beside it: Send back and
 * Confirm, or Decline and Approve, both answers together. Take off this
 * task is last in a person's menu, in red (R15Calendar). A row opens that
 * person's part.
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
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  const confirm = useConfirmTask();
  const approve = useApproveTaskExtension();
  const hold = usePaidWriteHold();
  const [acting, setActing] = useState<string | null>(null);
  const failed = (error: unknown) =>
    toast({ line: `${TASK_PAGE_WORDS.failed} ${errorCopy(error)}` });

  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader title={TASK_PAGE_WORDS.people} count={people.count} />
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
                {person.review && person.photo ? (
                  <OpenableTaskPhoto
                    taskId={person.taskId}
                    title={page.task.title}
                    photo={person.photo}
                    size="thumb"
                  />
                ) : null}
                {person.mark ? (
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
}: {
  person: TaskPagePerson;
  disabled: boolean;
  hold: string | null;
  onOpen: (open: Open) => void;
}) {
  const keys = taskPersonMenuKeys(person);
  if (keys.length === 0) return null;
  const entries: MenuEntry[] = [];
  for (const key of keys) {
    if (key === "takeOff" && entries.length > 0) entries.push("separator");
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
