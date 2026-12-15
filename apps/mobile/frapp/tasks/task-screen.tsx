import { useRouter } from "expo-router";
import { useState } from "react";
import {
  Image,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  taskProofRefusal,
  useApproveTaskExtension,
  useConfirmTask,
  useDeleteTask,
  useNow,
  useReleaseTask,
  useRemoveFromTaskGroup,
  useRequestTaskPhotoUploadUrl,
  useAddSubtask,
  useRemoveStepWithUndo,
  useSetSubtaskDone,
  useTaskPhotoUrl,
  type LiveTaskPhoto,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { loneMenuRow } from "@repo/hooks/event-menu";
import {
  markDoneProblem,
  TASK_PAGE_WORDS,
  useTaskPage,
  useTaskStatusMoves,
  type TaskPage as TaskPageData,
  type TaskPageFact,
  type TaskPageHandedIn,
  type TaskPagePerson,
  type TaskPageSteps,
} from "@repo/hooks/use-task-page";
import {
  LINK_NOT_WORKING_CAPTION,
  TASK_SUBTASK_TITLE_MAX_LENGTH,
  taskMarkDoneCheck,
  recordMentionAddress,
} from "@repo/validation";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import {
  photoRoom,
  pickTaskPhotos,
  TASK_PHOTO_GATE_COPY,
  uploadTaskPhotos,
  type PendingTaskPhoto,
} from "@/lib/tasks/task-photos";
import {
  taskDeleteTarget,
  taskPageMenuEntries,
  taskPageMenuKeys,
  taskPersonMenuKeys,
  type TaskPageMenuKey,
  type TaskPersonMenuKey,
} from "@repo/hooks/task-page";
import { asRoute } from "@/lib/href";
import { usePaidWriteHold } from "../chat/chapter-modules";
import {
  CALENDAR_TASKS_PATH,
  duplicateTaskPath,
  taskEditPath,
  taskPath,
} from "../shell/places";
import { color, radius, size, space, text } from "../theme";
import { ActionBar } from "../ui/action-bar";
import { Button, IconButton } from "../ui/button";
import { copyText } from "../ui/copy";
import { Checkbox } from "../ui/checkbox";
import { Face } from "../ui/face";
import { FactSymbol } from "../ui/fact-symbol";
import { TextArea, TextField } from "../ui/field";
import { AddLine } from "../ui/sortable";
import { Header } from "../ui/header";
import type { MenuEntry } from "../ui/menu";
import { useAskAboutRow } from "../ask/ask-from";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton, SectionHeader } from "../ui/section-header";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonLine,
  SkeletonRow,
} from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import type { SymbolName } from "../ui/symbol";
import { toast } from "../ui/toast";
import {
  AskMoreTimeSheet,
  ConfirmStep,
  DeclineSheet,
  SendBackSheet,
} from "./task-sheets";
import { TaskPhotoViewer } from "./task-photo-viewer";

type Ready = Extract<TaskPageData, { status: "ready" }>;

type Open =
  | { kind: "sendBack"; taskId: string; name: string }
  | { kind: "decline"; taskId: string; requestId: string; name: string }
  | { kind: "takeOff"; taskId: string; userId: string; name: string }
  | { kind: "delete"; everyone: boolean }
  | { kind: "askMore" }
  | null;

/** What the assignee has put together for Mark done. */
interface ProofDraft {
  link: string;
  note: string;
  photos: PendingTaskPhoto[];
}

const EMPTY_PROOF: ProofDraft = { link: "", note: "", photos: [] };

/**
 * A task's screen on the phone (cutover 3A8, #7007; R3Phones' last three
 * phones, R15Calendar's "off a task"), web's `TaskPage`
 * (`apps/web/frapp/tasks/task-page.tsx`) with its words in its order: the
 * head, why it came back, what was handed in, the proof, the people and the
 * history. The one choice in front of the viewer is in the floating bar, as
 * R3Phones draws it: More time and Mark done (greyed until its proof is
 * there), or Send back and Confirm, or Decline and Approve. Another
 * person's row opens their part, where their choice is. Take off this task
 * is last in a person's menu, in red. What it says, and for whom, is
 * `useTaskPage` (`@repo/hooks/use-task-page`), which web reads too.
 *
 * Pushed at `/x/task?id=<id>` (`taskPath`). Edit, for whoever may change
 * it, pushes its form (`taskEditPath`, 3A9, #7008), as web's.
 */
export function TaskScreen({ taskId }: { taskId: string }) {
  const router = useRouter();
  const page = useTaskPage(taskId);
  const nowMs = useNow();
  const [open, setOpen] = useState<Open>(null);
  const [draft, setDraft] = useState<ProofDraft>(EMPTY_PROOF);
  const release = useReleaseTask();
  const remove = useRemoveFromTaskGroup();
  const del = useDeleteTask();
  const moves = useTaskStatusMoves();
  const hold = usePaidWriteHold();
  const close = () => setOpen(null);
  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace(asRoute(CALENDAR_TASKS_PATH));
  };
  const failed = (error: unknown) =>
    toast({ line: `${TASK_PAGE_WORDS.failed} ${errorCopy(error)}` });

  const ready = page.status === "ready" ? page : null;
  // The ⋯ (#7897), web's: `taskPageMenuKeys`' rows, in its order and words.
  const entryFor = (key: TaskPageMenuKey, task: Ready["task"]): MenuEntry => {
    switch (key) {
      // An officer's, on someone else's task that owes no proof.
      case "markDoneForThem":
        return {
          label: TASK_PAGE_WORDS.markDoneForThem,
          icon: MENU_SYMBOLS.markDoneForThem,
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
                failed,
              ),
        };
      case "start":
        return {
          label: TASK_PAGE_WORDS.start,
          icon: MENU_SYMBOLS.start,
          onSelect: () => void moves.start(task).catch(failed),
        };
      case "release":
        return {
          label: TASK_PAGE_WORDS.giveBack,
          icon: MENU_SYMBOLS.release,
          onSelect: () =>
            release.mutate(task.id, {
              onSuccess: () => {
                toast({ line: TASK_PAGE_WORDS.givenBack });
                leave();
              },
              onError: failed,
            }),
        };
      case "duplicate":
        return {
          label: TASK_PAGE_WORDS.duplicate,
          icon: MENU_SYMBOLS.duplicate,
          disabled: hold.hold !== null,
          onSelect: () => router.push(asRoute(duplicateTaskPath(task.id))),
        };
      case "copyLink":
        return {
          label: TASK_PAGE_WORDS.copyLink,
          icon: MENU_SYMBOLS.copyLink,
          onSelect: () =>
            copyText(
              // The task mention's address, which chat turns into its chip and the
              // new look sends on to the task's page.
              recordMentionAddress("task", task.id, webAppOrigin()),
              TASK_PAGE_WORDS.linkCopied,
              TASK_PAGE_WORDS.copyFailed,
            ),
        };
      case "delete":
        return {
          label: TASK_PAGE_WORDS.delete,
          icon: MENU_SYMBOLS.delete,
          danger: true,
          onSelect: () => setOpen({ kind: "delete", everyone: false }),
        };
      // Every copy of a task given to many, last (`taskDeleteTarget`).
      case "deleteForEveryone":
        return {
          label: TASK_PAGE_WORDS.deleteForEveryone,
          icon: MENU_SYMBOLS.deleteForEveryone,
          danger: true,
          onSelect: () => setOpen({ kind: "delete", everyone: true }),
        };
    }
  };
  // Ask with this task attached (#7997): last before the line and the
  // deletes, as the event's ⋯ has it.
  const askRow = useAskAboutRow("task", ready ? ready.task.id : null);
  const more: MenuEntry[] = ready
    ? beforeTheLine(
        taskPageMenuEntries(taskPageMenuKeys(ready.controls), (key) =>
          entryFor(key, ready.task),
        ),
        askRow,
      )
    : [];
  // A ⋯ of one row (a member's Copy link) is that row's own icon button.
  const lone = loneMenuRow(more);
  const everyone = open?.kind === "delete" && open.everyone;

  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={TASK_PAGE_WORDS.back}
          thing={ready ? ready.task.title : undefined}
          action={
            lone || ready?.controls.edit ? (
              <View style={styles.actions}>
                {lone ? (
                  <IconButton
                    size="base"
                    symbol={lone.icon}
                    label={lone.label}
                    onPress={lone.onSelect}
                  />
                ) : null}
                {ready?.controls.edit ? (
                  <Button
                    size="base"
                    label={TASK_PAGE_WORDS.edit}
                    unmet={hold.hold}
                    onPress={() => router.push(taskEditPath(ready.task.id))}
                  />
                ) : null}
              </View>
            ) : undefined
          }
          more={lone ? undefined : more}
        />
      }
      bar={
        ready ? (
          <TaskBar
            page={ready}
            draft={draft}
            onDone={() => setDraft(EMPTY_PROOF)}
            onOpen={setOpen}
          />
        ) : undefined
      }
    >
      <View style={styles.body}>
        <TaskScreenBody
          page={page}
          draft={draft}
          onDraft={setDraft}
          onOpen={setOpen}
          onPerson={(person) => router.push(asRoute(taskPath(person.taskId)))}
        />
      </View>
      {ready ? (
        <>
          {open?.kind === "sendBack" ? (
            <SendBackSheet
              taskId={open.taskId}
              name={open.name}
              open
              onClose={close}
            />
          ) : null}
          {open?.kind === "decline" ? (
            <DeclineSheet
              taskId={open.taskId}
              requestId={open.requestId}
              name={open.name}
              open
              onClose={close}
            />
          ) : null}
          {open?.kind === "askMore" ? (
            <AskMoreTimeSheet
              task={ready.task}
              now={new Date(nowMs)}
              open
              onClose={close}
            />
          ) : null}
          <ConfirmStep
            open={open?.kind === "takeOff"}
            onClose={close}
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
                    close();
                    toast({ line: TASK_PAGE_WORDS.takenOff(name) });
                    if (copyId === taskId) leave();
                  },
                  onError: failed,
                },
              );
            }}
          />
          <ConfirmStep
            open={open?.kind === "delete"}
            onClose={close}
            title={
              everyone
                ? TASK_PAGE_WORDS.deleteForEveryoneTitle
                : TASK_PAGE_WORDS.deleteTitle
            }
            line={
              everyone
                ? TASK_PAGE_WORDS.deleteForEveryoneBody
                : ready.task.groupId
                  ? TASK_PAGE_WORDS.deleteOneBody
                  : TASK_PAGE_WORDS.deleteBody
            }
            commit={
              everyone
                ? TASK_PAGE_WORDS.deleteForEveryone
                : TASK_PAGE_WORDS.delete
            }
            pending={del.isPending}
            onConfirm={() =>
              del.mutate(
                taskDeleteTarget(
                  ready.task.id,
                  everyone ? "group" : "instance",
                ),
                {
                  onSuccess: () => {
                    close();
                    toast({ line: TASK_PAGE_WORDS.deleted });
                    leave();
                  },
                  onError: failed,
                },
              )
            }
          />
        </>
      ) : null}
    </Screen>
  );
}

function TaskScreenBody({
  page,
  draft,
  onDraft,
  onOpen,
  onPerson,
}: {
  page: TaskPageData;
  draft: ProofDraft;
  onDraft: (draft: ProofDraft) => void;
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
      return <EmptyLine line={TASK_PAGE_WORDS.gone} />;
    case "error":
      return (
        <View style={styles.inset}>
          <ErrorCard
            title={TASK_PAGE_WORDS.cantLoad}
            error={page.error}
            retrying={page.retrying}
            onRetry={page.retry}
          />
        </View>
      );
    default:
      return (
        <>
          <TaskHead page={page} />
          {page.sentBack ? (
            <View
              accessibilityLabel={TASK_PAGE_WORDS.sentBackToYou}
              style={styles.card}
            >
              <Text style={styles.cardTitle}>
                {TASK_PAGE_WORDS.sentBackToYou}
              </Text>
              {page.sentBack.reason ? (
                <Text style={styles.quote}>“{page.sentBack.reason}”</Text>
              ) : null}
              {page.sentBack.meta ? (
                <Text style={styles.meta}>{page.sentBack.meta}</Text>
              ) : null}
            </View>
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
          {page.controls.markDoneHere ? (
            <ProofFields page={page} draft={draft} onChange={onDraft} />
          ) : null}
          {page.people ? (
            <People page={page} onOpen={onOpen} onPerson={onPerson} />
          ) : null}
          {page.history.length > 0 ? (
            <View>
              <SectionHeader title={TASK_PAGE_WORDS.history} />
              <View style={[styles.inset, styles.history]}>
                {page.history.map((line) => (
                  <Text key={line.key} style={styles.historyLine}>
                    {line.title} · {line.meta}
                  </Text>
                ))}
              </View>
            </View>
          ) : null}
        </>
      );
  }
}

/** Each fact's symbol (#7897), web's `FACT_ICONS` kinds. */
const FACT_SYMBOLS: Record<TaskPageFact["kind"], SymbolName> = {
  repeats: "restart",
  photo: "camera",
  link: "link",
  points: "points",
  fixedDeadline: "lock",
};

/** The ⋯'s symbols, web's in its order. */
const MENU_SYMBOLS: Record<TaskPageMenuKey, SymbolName> = {
  start: "task",
  release: "reply",
  duplicate: "copy",
  copyLink: "link",
  markDoneForThem: "check",
  delete: "delete",
  deleteForEveryone: "delete",
};

/** A person row's ⋯ symbols, web's `PERSON_ICONS`. */
const PERSON_SYMBOLS: Record<TaskPersonMenuKey, SymbolName> = {
  sendBack: "reply",
  decline: "close",
  takeOff: "leave",
};

/** "Task", the name, when it is due, and the quiet line (R3Phones). */
function TaskHead({ page }: { page: Ready }) {
  return (
    <View style={[styles.inset, styles.head]}>
      <View style={styles.eyebrowLine}>
        <Text style={styles.eyebrow}>{TASK_PAGE_WORDS.eyebrow}</Text>
        {page.facts.map((fact) => (
          <FactSymbol
            key={fact.kind}
            icon={FACT_SYMBOLS[fact.kind]}
            word={fact.word}
            label={fact.label}
          />
        ))}
      </View>
      <Text accessibilityRole="header" style={styles.name}>
        {page.task.title}
      </Text>
      <Text style={[styles.due, page.dueUrgent && styles.urgent]}>
        {page.due}
      </Text>
      {page.meta ? <Text style={styles.meta}>{page.meta}</Text> : null}
      {page.task.description ? (
        <Text style={styles.description}>{page.task.description}</Text>
      ) : null}
      {page.moreTimeLines.map((line) => (
        <Text
          key={line.text}
          style={[styles.meta, line.tone === "danger" && styles.urgent]}
        >
          {line.text}
        </Text>
      ))}
    </View>
  );
}

/** A handed-in photo, small; a tap opens it full size (#6770). */
function StoredPhoto({
  taskId,
  photo,
  label,
  onOpen,
}: {
  taskId: string;
  photo: LiveTaskPhoto;
  label: string;
  onOpen: () => void;
}) {
  const url = useTaskPhotoUrl(taskId, photo);
  return (
    <Pressable
      testID="task-photo"
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={!url.data}
      onPress={onOpen}
    >
      {url.data ? (
        <Image
          source={{ uri: url.data }}
          accessibilityIgnoresInvertColors
          style={styles.photo}
        />
      ) : (
        <View style={styles.photo} />
      )}
    </Pressable>
  );
}

/**
 * Steps (#7914): the task's checklist, web's `TaskSteps`. The assignee or
 * an officer ticks a step; an officer (tasks:manage) adds one in the last
 * row and removes one with its x. Once points are given the steps are fixed.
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
  return (
    <View accessibilityLabel={TASK_PAGE_WORDS.steps}>
      <SectionHeader
        title={TASK_PAGE_WORDS.steps}
        count={steps.count ?? undefined}
      />
      <Group>
        {steps.rows.map((step) => (
          <View key={step.id} style={styles.stepRow}>
            <View style={styles.stepBox}>
              <Checkbox
                checked={step.done}
                struck={step.done}
                disabled={!steps.canTick || !writable}
                onCheckedChange={(done) =>
                  tick.mutate(
                    { taskId, subtaskId: step.id, done },
                    { onError: failed },
                  )
                }
              >
                {step.title}
              </Checkbox>
            </View>
            {steps.canEdit && writable ? (
              <IconButton
                size="base"
                symbol="close"
                label={TASK_PAGE_WORDS.removeStep(step.title)}
                onPress={() =>
                  remove.remove(taskId, step, {
                    failed,
                    removed: (undo) =>
                      toast({
                        line: TASK_PAGE_WORDS.stepRemoved,
                        action: { label: TASK_PAGE_WORDS.undo, onAction: undo },
                      }),
                  })
                }
              />
            ) : null}
          </View>
        ))}
        {steps.canEdit && writable && !steps.full ? (
          // The agenda's add line: Return adds and keeps the keyboard up.
          <AddLine
            key="add"
            label={TASK_PAGE_WORDS.addStep}
            placeholder={
              steps.rows.length > 0
                ? TASK_PAGE_WORDS.stepPlaceholder
                : TASK_PAGE_WORDS.addStep
            }
            maxLength={TASK_SUBTASK_TITLE_MAX_LENGTH}
            ruled={steps.rows.length > 0}
            onAdd={(text) => {
              const title = text.trim();
              if (!title) return false;
              add.mutate({ taskId, title }, { onError: failed });
              return true;
            }}
          />
        ) : null}
      </Group>
    </View>
  );
}

/** What was handed in (R3Phones' "Jordan Ellis marked this done"). */
function HandedIn({
  taskId,
  title,
  handedIn,
}: {
  taskId: string;
  title: string;
  handedIn: TaskPageHandedIn;
}) {
  const [viewing, setViewing] = useState<string | null>(null);
  const total = handedIn.photos.length;
  return (
    <View accessibilityLabel={handedIn.line} style={styles.card}>
      <Text style={styles.cardTitle}>{handedIn.line}</Text>
      {handedIn.note ? (
        <Text style={styles.quote}>“{handedIn.note}”</Text>
      ) : null}
      {handedIn.link?.opens ? (
        <View style={styles.linkLine}>
          <LinkButton
            label={handedIn.link.text}
            onPress={() => {
              const opens = handedIn.link?.opens;
              if (opens) Linking.openURL(opens).catch(() => undefined);
            }}
          />
        </View>
      ) : handedIn.link ? (
        <Text style={styles.meta}>
          {handedIn.link.text} · {LINK_NOT_WORKING_CAPTION}
        </Text>
      ) : null}
      {handedIn.photos.length > 0 ? (
        <View style={styles.photos}>
          {handedIn.photos.map((photo, at) => (
            <StoredPhoto
              key={photo.id}
              taskId={taskId}
              photo={photo}
              label={TASK_PAGE_WORDS.proofPhoto(at + 1, total)}
              onOpen={() => setViewing(photo.id)}
            />
          ))}
        </View>
      ) : null}
      <TaskPhotoViewer
        taskId={taskId}
        title={title}
        photos={handedIn.photos}
        openId={viewing}
        onShow={setViewing}
        onClose={() => setViewing(null)}
      />
    </View>
  );
}

/**
 * The proof Mark done waits for (R3Phones' "Proof · A link is needed"):
 * only what the task asks for, and a reply on a task sent back.
 */
function ProofFields({
  page,
  draft,
  onChange,
}: {
  page: Ready;
  draft: ProofDraft;
  onChange: (draft: ProofDraft) => void;
}) {
  const [picking, setPicking] = useState(false);
  const [pickProblem, setPickProblem] = useState<string | null>(null);
  const sentBack = page.sentBack !== null;
  const asksLink = page.task.proofKind === "link" || sentBack;
  const asksPhotos = page.task.proofKind === "photo" || sentBack;
  if (!asksLink && !asksPhotos) return null;
  const room = photoRoom(draft.photos.length);
  const pick = async () => {
    setPicking(true);
    try {
      const result = await pickTaskPhotos(room);
      if (result.status === "picked") {
        onChange({
          ...draft,
          photos: [
            ...draft.photos,
            ...result.images.slice(0, room).map((image) => ({ image })),
          ],
        });
        setPickProblem(result.refused);
      } else if (result.status === "refused") {
        setPickProblem(result.reason);
      }
    } finally {
      setPicking(false);
    }
  };
  return (
    <View>
      <SectionHeader
        title={TASK_PAGE_WORDS.proof}
        count={
          page.task.proofKind === "photo" || page.task.proofKind === "link"
            ? TASK_PAGE_WORDS.needs[page.task.proofKind]
            : undefined
        }
      />
      <View style={[styles.inset, styles.proof]}>
        {asksLink ? (
          <TextField
            value={draft.link}
            placeholder={TASK_PAGE_WORDS.linkPlaceholder}
            accessibilityLabel={TASK_PAGE_WORDS.linkLabel}
            keyboardType="url"
            autoCapitalize="none"
            onChangeText={(link) => onChange({ ...draft, link })}
          />
        ) : null}
        {asksPhotos ? (
          <View style={styles.photos}>
            {draft.photos.map((photo, index) => (
              <Image
                key={`${photo.image.uri}-${index}`}
                source={{ uri: photo.image.uri }}
                accessibilityLabel={photo.image.filename}
                style={styles.photo}
              />
            ))}
            {room > 0 ? (
              <Button
                label={TASK_PAGE_WORDS.addPhotos}
                symbol="photo"
                pending={picking}
                onPress={() => void pick()}
              />
            ) : null}
          </View>
        ) : null}
        {pickProblem ? (
          <Text accessibilityLiveRegion="polite" style={styles.problem}>
            {pickProblem}
          </Text>
        ) : null}
        {sentBack ? (
          <TextArea
            value={draft.note}
            placeholder={TASK_PAGE_WORDS.replyPlaceholder}
            accessibilityLabel={TASK_PAGE_WORDS.replyLabel}
            onChangeText={(note) => onChange({ ...draft, note })}
          />
        ) : null}
      </View>
    </View>
  );
}

/**
 * The floating bar's one choice (R3Phones): More time and Mark done, Mark
 * done greyed until its proof is there; Mark not done; Send back and
 * Confirm; or Decline and Approve. Nothing when there is nothing to choose.
 */
function TaskBar({
  page,
  draft,
  onDone,
  onOpen,
}: {
  page: Ready;
  draft: ProofDraft;
  onDone: () => void;
  onOpen: (open: Open) => void;
}) {
  const { task, controls } = page;
  const moves = useTaskStatusMoves();
  // A chapter on hold greys the bar with the reason, as web's does, rather
  // than sending and failing.
  const hold = usePaidWriteHold();
  const confirm = useConfirmTask();
  const approve = useApproveTaskExtension();
  const requestUrl = useRequestTaskPhotoUploadUrl();
  const [sending, setSending] = useState(false);
  const failed = (error: unknown) =>
    toast({
      line:
        taskProofRefusal(error) ??
        `${TASK_PAGE_WORDS.failed} ${errorCopy(error)}`,
    });
  const sentBack = page.sentBack !== null;
  const proofDraft = {
    link: draft.link,
    note: draft.note,
    photoCount: draft.photos.length,
  };

  async function markDone() {
    const check = taskMarkDoneCheck(
      { proofKind: task.proofKind, sentBack },
      proofDraft,
    );
    if (!check.ok || sending) return;
    setSending(true);
    try {
      let photoPaths: string[] = [];
      if (draft.photos.length > 0) {
        const up = await uploadTaskPhotos(
          draft.photos,
          (body) => requestUrl.mutateAsync(body),
          TASK_PHOTO_GATE_COPY.proof,
        );
        if (up.status !== "uploaded") {
          toast({ line: up.reason });
          return;
        }
        photoPaths = up.paths;
      }
      await moves.markDone(task, {
        photoPaths,
        link: check.proof.proofLink,
        note: check.proof.completionNote,
      });
      onDone();
    } catch (error) {
      failed(error);
    } finally {
      setSending(false);
    }
  }

  const name = task.assigneeId
    ? (page.people?.rows.find((row) => row.taskId === task.id)?.name ?? "")
    : "";
  // Only on their own task: an officer looking in has Mark done for them
  // in the ⋯ instead (`markDoneForThem`).
  if (controls.markDoneHere) {
    return (
      <ActionBar
        options={
          controls.askForMoreTime ? (
            <Button
              variant="quiet"
              label={TASK_PAGE_WORDS.moreTime}
              onPress={() => onOpen({ kind: "askMore" })}
            />
          ) : undefined
        }
        main={{
          label: TASK_PAGE_WORDS.markDone,
          unmet:
            hold.hold ??
            markDoneProblem(
              { proofKind: task.proofKind, sentBack },
              proofDraft,
            ),
          pending: sending,
          onPress: () => void markDone(),
        }}
      />
    );
  }
  if (page.mine && controls.reopen) {
    return (
      <ActionBar
        main={{
          label: TASK_PAGE_WORDS.reopen,
          pending: moves.pending,
          onPress: () => void moves.reopen(task).catch(failed),
        }}
      />
    );
  }
  if (!page.mine && controls.confirm && controls.sendBack) {
    return (
      <ActionBar
        options={
          <Button
            variant="quiet"
            label={TASK_PAGE_WORDS.sendBack}
            onPress={() => onOpen({ kind: "sendBack", taskId: task.id, name })}
          />
        }
        main={{
          label: TASK_PAGE_WORDS.confirm,
          unmet: hold.hold,
          pending: confirm.isPending,
          onPress: () => confirm.mutate(task.id, { onError: failed }),
        }}
      />
    );
  }
  if (page.extensionToDecide) {
    const requestId = page.extensionToDecide.id;
    return (
      <ActionBar
        options={
          <Button
            variant="quiet"
            label={TASK_PAGE_WORDS.decline}
            onPress={() =>
              onOpen({ kind: "decline", taskId: task.id, requestId, name })
            }
          />
        }
        main={{
          label: TASK_PAGE_WORDS.approve,
          unmet: hold.hold,
          pending: approve.isPending,
          onPress: () =>
            approve.mutate({ taskId: task.id, requestId }, { onError: failed }),
        }}
      />
    );
  }
  if (page.mine && controls.askForMoreTime) {
    return (
      <ActionBar
        main={{
          label: TASK_PAGE_WORDS.moreTime,
          onPress: () => onOpen({ kind: "askMore" }),
        }}
      />
    );
  }
  return null;
}

/**
 * People (R3Phones' "A task shared by four"): everyone the task went to,
 * where each part stands. A row opens that person's part, where their
 * choice is; Take off this task is in its menu, last and in red.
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
  const confirm = useConfirmTask();
  const approve = useApproveTaskExtension();
  const hold = usePaidWriteHold();
  const [acting, setActing] = useState<string | null>(null);
  const failed = (error: unknown) =>
    toast({ line: `${TASK_PAGE_WORDS.failed} ${errorCopy(error)}` });
  return (
    <View>
      <SectionHeader title={TASK_PAGE_WORDS.people} count={people.count} />
      <Group>
        {people.rows.map((person) => (
          <Row
            key={person.taskId}
            size="base"
            lead={<Face name={person.name} />}
            title={person.name}
            meta={person.line || undefined}
            current={person.taskId === page.task.id && people.rows.length > 1}
            onOpen={
              person.taskId === page.task.id
                ? undefined
                : () => onPerson(person)
            }
            trailing={
              <View style={styles.actions}>
                {person.mark ? (
                  <StatusSymbol
                    status={person.mark.status}
                    word={person.mark.word}
                  />
                ) : null}
                {/* The main answer is the row's button, as web's (#7897). */}
                {person.review ? (
                  <Button
                    size="base"
                    variant="main"
                    label={TASK_PAGE_WORDS.confirm}
                    unmet={hold.hold}
                    pending={acting === `confirm:${person.taskId}`}
                    onPress={() => {
                      if (acting !== null) return;
                      setActing(`confirm:${person.taskId}`);
                      confirm.mutate(person.taskId, {
                        onError: failed,
                        onSettled: () => setActing(null),
                      });
                    }}
                  />
                ) : null}
                {person.extensionId ? (
                  <Button
                    size="base"
                    label={TASK_PAGE_WORDS.approve}
                    pending={acting === `approve:${person.taskId}`}
                    onPress={() => {
                      if (acting !== null) return;
                      setActing(`approve:${person.taskId}`);
                      approve.mutate(
                        {
                          taskId: person.taskId,
                          requestId: person.extensionId!,
                        },
                        { onError: failed, onSettled: () => setActing(null) },
                      );
                    }}
                  />
                ) : null}
              </View>
            }
            menu={personMenu(person, onOpen, hold.hold)}
          />
        ))}
      </Group>
    </View>
  );
}

/**
 * A person row's menu (#7897), web's `PersonMenu`: the rare answers
 * (`taskPersonMenuKeys`), then after a line Take off this task, in red. The
 * main answer is in the floating bar of their part.
 */
function personMenu(
  person: TaskPagePerson,
  onOpen: (open: Open) => void,
  hold: string | null,
): MenuEntry[] | undefined {
  const keys = taskPersonMenuKeys(person);
  if (keys.length === 0) return undefined;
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
      icon: PERSON_SYMBOLS[key],
      danger: key === "takeOff",
      // Send back is a paid write, held as web holds it.
      disabled: key === "sendBack" && hold !== null,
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
  return entries;
}

const styles = StyleSheet.create({
  body: { gap: space[5] },
  inset: { paddingHorizontal: size.screenInset },
  head: { gap: space[1] },
  eyebrow: { ...text("label"), color: color.textMuted },
  eyebrowLine: { flexDirection: "row", alignItems: "center", gap: space[2] },
  actions: { flexDirection: "row", alignItems: "center", gap: space[2] },
  name: { ...text("display"), color: color.text },
  due: { ...text("body", "semibold"), color: color.text },
  urgent: { color: color.bad },
  meta: { ...text("meta"), color: color.textMuted },
  description: { ...text("body"), color: color.text, marginTop: space[2] },
  card: {
    marginHorizontal: size.screenInset,
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
    padding: space[3],
    gap: space[1],
  },
  cardTitle: { ...text("body", "semibold"), color: color.text },
  quote: { ...text("label"), color: color.text },
  linkLine: { alignItems: "flex-start" },
  photos: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  photo: {
    width: size.photo,
    height: size.photo,
    borderRadius: radius.tile,
    backgroundColor: color.fillActive,
  },
  proof: { gap: space[3] },
  problem: { ...text("meta"), color: color.bad },
  history: { gap: space[1] },
  stepRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: size.row,
    paddingLeft: size.controlInset,
    paddingRight: space[2],
  },
  stepBox: { flex: 1 },
  historyLine: { ...text("label"), color: color.textMuted },
});

/** A row put last before the ⋯'s first line, or last when it has none. */
function beforeTheLine(
  entries: MenuEntry[],
  row: MenuEntry | null,
): MenuEntry[] {
  if (!row) return entries;
  const line = entries.indexOf("separator");
  return line < 0
    ? [...entries, row]
    : [...entries.slice(0, line), row, ...entries.slice(line)];
}
