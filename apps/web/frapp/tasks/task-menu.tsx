"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  useConfirmTask,
  useDeleteTask,
  useNow,
  useReleaseTask,
  useUpdateTask,
} from "@repo/hooks";
import {
  taskFormDraftOf,
  taskFormSeriesLine,
  TASK_FORM_LABELS,
} from "@repo/chat-core/task-form";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  markDoneLabel,
  taskDeleteTarget,
  taskFormStoredOfRow,
  type TaskRowModel,
} from "@repo/hooks/task-page";
import {
  menuWithLines,
  taskQuickDues,
  taskQuickDueSave,
  TASK_MENU_WORDS,
  type TaskActionKey,
} from "@repo/hooks/task-row-menu";
import {
  useMarkDoneWithUndo,
  useTaskRowMenuModel,
} from "@repo/hooks/use-task-row-menu";
import { TASK_PAGE_WORDS, useTaskStatusMoves } from "@repo/hooks/use-task-page";
import {
  recordMentionAddress,
  taskSeriesBody,
  TASK_SERIES_SCOPE_COPY,
} from "@repo/validation";
import { SeriesQuestion } from "../calendar/series-question";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { copyText } from "../ui/copy";
import { ContextMenu, type MenuEntry } from "../ui/menu";
import { S } from "../ui/symbol";
import { toast } from "../ui/toast";
import { AskMoreTimeDialog, ConfirmDialog } from "./task-dialogs";
import {
  duplicateTaskPath,
  taskEditPath,
  taskPagePath,
  taskReassignPath,
} from "./task-paths";

/** What a dialog the menu opened is open for. */
/**
 * What a row brings to its own menu: the Tasks view's tick, which keeps the
 * row in place with Undo (`useTaskTicks`), in place of the menu's own.
 */
export interface RowOwn {
  markDone?: (task: TaskRowModel) => void;
}

type Open =
  | { kind: "delete"; task: TaskRowModel; everyone: boolean }
  | { kind: "askMore"; task: TaskRowModel }
  | { kind: "series"; task: TaskRowModel; day: string }
  | null;

/**
 * A task's actions as menu rows (#8003), for every place that draws a
 * task's menu on web: a Calendar task row's right click and its page's ⋯.
 * Which rows show is the caller's (`taskRowMenuGroups`, `taskPageMenuKeys`);
 * what each row does is here, once, so a row's right click and the page's
 * ⋯ can't do the same thing two ways. Render `dialogs` once beside them.
 *
 * `onGone` runs once the task leaves the viewer (deleted, given back): the
 * page goes back to Calendar, a row has nothing to do.
 */
export function useTaskMenu({ onGone }: { onGone?: () => void } = {}): {
  entryFor: (
    key: TaskActionKey,
    task: TaskRowModel,
    row?: RowOwn,
  ) => MenuEntry;
  dialogs: ReactNode;
} {
  const router = useRouter();
  const moves = useTaskStatusMoves();
  const markDone = useMarkDoneWithUndo(toast);
  const confirm = useConfirmTask();
  const release = useReleaseTask();
  const del = useDeleteTask();
  const update = useUpdateTask();
  const hold = usePaidWriteHold();
  const [open, setOpen] = useState<Open>(null);
  const nowMs = useNow();
  const failed = (error: unknown) =>
    toast({ line: `${TASK_PAGE_WORDS.failed} ${errorCopy(error)}` });
  const held = hold.hold !== null;

  const sendDue = (
    task: TaskRowModel,
    body: Parameters<typeof update.mutateAsync>[0]["body"],
    scope: "instance" | "series",
  ) =>
    update.mutate(
      {
        id: task.id,
        body: (scope === "series" ? taskSeriesBody(body) : body) as Parameters<
          typeof update.mutateAsync
        >[0]["body"],
      },
      {
        onSuccess: () => toast({ line: TASK_MENU_WORDS.dueMoved }),
        onError: failed,
      },
    );

  const moveDue = (task: TaskRowModel, day: string) => {
    const saved = taskQuickDueSave(task, day, new Date(nowMs));
    if (saved.kind === "unchanged") return;
    if (saved.kind === "refused") {
      toast({ line: saved.problem });
      return;
    }
    if (saved.scope === "ask") {
      setOpen({ kind: "series", task, day });
      return;
    }
    sendDue(
      task,
      saved.body as Parameters<typeof update.mutateAsync>[0]["body"],
      saved.scope,
    );
  };

  const entryFor = (
    key: TaskActionKey,
    task: TaskRowModel,
    row?: RowOwn,
  ): MenuEntry => {
    switch (key) {
      // The viewer's own: the page's Mark done, which waits for proof
      // where the task asks for some, so that one opens the task.
      case "markDone":
        return {
          label: markDoneLabel(TASK_PAGE_WORDS.markDone, task.proofKind),
          icon: <S.check />,
          disabled: held,
          onSelect: () =>
            task.proofKind === "none"
              ? (row?.markDone ?? markDone)(task)
              : router.push(taskPagePath(task.id)),
        };
      // An officer's, on someone else's task that owes no proof.
      case "markDoneForThem":
        return {
          label: TASK_PAGE_WORDS.markDoneForThem,
          icon: <S.check />,
          disabled: held,
          onSelect: () =>
            void moves
              .markDone(task, {
                photoPaths: [],
                link: undefined,
                note: undefined,
              })
              .then(() => toast({ line: TASK_PAGE_WORDS.markedDoneForThem }))
              .catch(failed),
        };
      // A completion that asked for no proof, waiting on the viewer.
      case "confirm":
        return {
          label: TASK_PAGE_WORDS.confirm,
          icon: <S.done />,
          onSelect: () => confirm.mutate(task.id, { onError: failed }),
        };
      case "start":
        return {
          label: TASK_PAGE_WORDS.start,
          icon: <S.start />,
          onSelect: () => void moves.start(task).catch(failed),
        };
      case "askForMoreTime":
        return {
          label: TASK_PAGE_WORDS.moreTime,
          icon: <S.time />,
          onSelect: () => setOpen({ kind: "askMore", task }),
        };
      // Today, Tomorrow, Next week beside it, then Edit's day field.
      case "dueDate":
        return {
          label: TASK_MENU_WORDS.dueDate,
          icon: <S.calendar />,
          disabled: held,
          onSelect: () => undefined,
          submenu: [
            ...taskQuickDues(new Date(nowMs)).map((choice): MenuEntry => ({
              label: choice.label,
              detail: choice.detail,
              icon: <S.calendar />,
              checked: task.dueDay === choice.day,
              onSelect: () => moveDue(task, choice.day),
            })),
            "separator",
            {
              label: TASK_MENU_WORDS.pickDate,
              icon: <S.edit />,
              onSelect: () => router.push(taskEditPath(task.id)),
            },
          ],
        };
      // Edit, opened on who it's for.
      case "reassign":
        return {
          label: TASK_MENU_WORDS.reassign,
          icon: <S.profile />,
          disabled: held,
          onSelect: () => router.push(taskReassignPath(task.id)),
        };
      case "edit":
        return {
          label: TASK_PAGE_WORDS.edit,
          icon: <S.edit />,
          disabled: held,
          onSelect: () => router.push(taskEditPath(task.id)),
        };
      case "release":
        return {
          label: TASK_PAGE_WORDS.giveBack,
          icon: <S.undo />,
          onSelect: () =>
            release.mutate(task.id, {
              onSuccess: () => {
                toast({ line: TASK_PAGE_WORDS.givenBack });
                onGone?.();
              },
              onError: failed,
            }),
        };
      case "duplicate":
        return {
          label: TASK_PAGE_WORDS.duplicate,
          icon: <S.duplicate />,
          disabled: held,
          onSelect: () => router.push(duplicateTaskPath(task.id)),
        };
      case "copyLink":
        return {
          label: TASK_PAGE_WORDS.copyLink,
          icon: <S.link />,
          onSelect: () =>
            copyText(
              // The task mention's address, which chat turns into its chip
              // and the new look sends on to the task's page.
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
          onSelect: () => setOpen({ kind: "delete", task, everyone: false }),
        };
      // Every copy of a task given to many, last (`taskDeleteTarget`).
      case "deleteForEveryone":
        return {
          label: TASK_PAGE_WORDS.deleteForEveryone,
          icon: <S.delete />,
          danger: true,
          onSelect: () => setOpen({ kind: "delete", task, everyone: true }),
        };
    }
  };

  const deleting = open?.kind === "delete" ? open : null;
  const dialogs = (
    <>
      {open?.kind === "askMore" ? (
        <AskMoreTimeDialog
          task={open.task}
          now={new Date(nowMs)}
          open
          onOpenChange={(next) => (next ? null : setOpen(null))}
        />
      ) : null}
      <SeriesQuestion
        open={open?.kind === "series"}
        line={
          open?.kind === "series"
            ? taskFormSeriesLine(
                taskFormDraftOf(taskFormStoredOfRow(open.task)),
              )
            : ""
        }
        thisDay={
          open?.kind === "series"
            ? (open.task.dueDate ??
              open.task.createdAt ??
              new Date().toISOString())
            : new Date().toISOString()
        }
        words={{
          title: TASK_SERIES_SCOPE_COPY.saveTitle,
          thisOne: TASK_SERIES_SCOPE_COPY.thisTask,
          upcoming: TASK_SERIES_SCOPE_COPY.allUpcoming,
          upcomingNote: TASK_FORM_LABELS.seriesUpcomingNote,
        }}
        onCancel={() => setOpen(null)}
        onPick={(scope) => {
          if (open?.kind !== "series") return;
          const saved = taskQuickDueSave(open.task, open.day, new Date(nowMs));
          setOpen(null);
          if (saved.kind === "save") {
            sendDue(
              open.task,
              saved.body as Parameters<typeof update.mutateAsync>[0]["body"],
              scope,
            );
          }
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(next) => (next ? null : setOpen(null))}
        title={
          deleting?.everyone
            ? TASK_PAGE_WORDS.deleteForEveryoneTitle
            : TASK_PAGE_WORDS.deleteTitle
        }
        line={
          deleting?.everyone
            ? TASK_PAGE_WORDS.deleteForEveryoneBody
            : deleting?.task.groupId
              ? TASK_PAGE_WORDS.deleteOneBody
              : TASK_PAGE_WORDS.deleteBody
        }
        commit={
          deleting?.everyone
            ? TASK_PAGE_WORDS.deleteForEveryone
            : TASK_PAGE_WORDS.delete
        }
        pending={del.isPending}
        onConfirm={() => {
          if (!deleting) return;
          del.mutate(
            taskDeleteTarget(
              deleting.task.id,
              deleting.everyone ? "group" : "instance",
            ),
            {
              onSuccess: () => {
                setOpen(null);
                toast({ line: TASK_PAGE_WORDS.deleted });
                onGone?.();
              },
              onError: failed,
            },
          );
        }}
      />
    </>
  );
  return { entryFor, dialogs };
}

interface TaskRowMenuContext {
  entriesFor: (taskId: string, group: boolean, row?: RowOwn) => MenuEntry[];
}

const RowMenuContext = createContext<TaskRowMenuContext | null>(null);

/**
 * Hosts the task row menus of one list (#8003): the shared actions and their
 * dialogs once, for every `TaskRowMenu` inside, so a list of fifty rows
 * holds one set of dialogs, not fifty.
 */
export function TaskMenuHost({ children }: { children: ReactNode }) {
  const menu = useTaskMenu();
  const model = useTaskRowMenuModel();
  const { entryFor } = menu;
  const value = useMemo<TaskRowMenuContext>(
    () => ({
      entriesFor: (taskId, group, row) => {
        const found = model(taskId, { group });
        return found
          ? menuWithLines(found.groups, (key) =>
              entryFor(key, found.task, row),
            )
          : [];
      },
    }),
    [model, entryFor],
  );
  return (
    <RowMenuContext.Provider value={value}>
      {children}
      {menu.dialogs}
    </RowMenuContext.Provider>
  );
}

/**
 * A task row's right click (#8003): the task's menu, worked out when it
 * opens. `group` is a row that stands for every copy of a task given to
 * many; `onMarkDone` is the row's own tick, where its list has one.
 * Outside a `TaskMenuHost` the row is drawn as it is.
 */
export function TaskRowMenu({
  taskId,
  title,
  group = false,
  onMarkDone,
  children,
}: {
  taskId: string;
  title: string;
  group?: boolean;
  onMarkDone?: (task: TaskRowModel) => void;
  children: ReactNode;
}) {
  const host = useContext(RowMenuContext);
  if (!host) return <>{children}</>;
  return (
    <ContextMenu
      entries={() =>
        host.entriesFor(taskId, group, { markDone: onMarkDone })
      }
      label={TASK_MENU_WORDS.label(title)}
    >
      <div>{children}</div>
    </ContextMenu>
  );
}
