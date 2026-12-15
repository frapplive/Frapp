import { useRouter } from "expo-router";
import { createContext, useContext, useState, type ReactNode } from "react";
import {
  useConfirmTask,
  useDeleteTask,
  useNow,
  useReleaseTask,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  markDoneLabel,
  taskDeleteTarget,
  type TaskRowModel,
} from "@repo/hooks/task-page";
import { menuWithLines, type TaskActionKey } from "@repo/hooks/task-row-menu";
import {
  useMarkDoneWithUndo,
  useTaskRowMenuModel,
} from "@repo/hooks/use-task-row-menu";
import { TASK_PAGE_WORDS, useTaskStatusMoves } from "@repo/hooks/use-task-page";
import { recordMentionAddress } from "@repo/validation";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { asRoute } from "@/lib/href";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { duplicateTaskPath, taskEditPath, taskPath } from "../shell/places";
import { copyText } from "../ui/copy";
import type { MenuEntry } from "../ui/menu";
import type { SymbolName } from "../ui/symbol";
import { toast } from "../ui/toast";
import { AskMoreTimeSheet, ConfirmStep } from "./task-sheets";

/** Each row's symbol, web's in `task-menu.tsx`. */
const SYMBOLS: Record<TaskActionKey, SymbolName> = {
  markDone: "check",
  markDoneForThem: "check",
  confirm: "check",
  start: "task",
  askForMoreTime: "remind",
  dueDate: "calendar",
  reassign: "profile",
  edit: "edit",
  release: "reply",
  duplicate: "copy",
  copyLink: "link",
  delete: "delete",
  deleteForEveryone: "delete",
};

/**
 * The phone's menus hold no second list, so a task's Due date and Reassign
 * are its Edit, which has both (#8003); web opens them beside the row.
 */
export function phoneTaskMenuGroups(
  groups: readonly (readonly TaskActionKey[])[],
): TaskActionKey[][] {
  return groups
    .map((keys) =>
      keys.filter((key) => key !== "dueDate" && key !== "reassign"),
    )
    .filter((keys) => keys.length > 0);
}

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
  | null;

/**
 * A task's actions as menu rows on the phone (#8003), web's `useTaskMenu`:
 * a Calendar row's long press and the task screen's ⋯ run the same rows.
 * Render `sheets` once beside them. `onGone` runs once the task leaves the
 * viewer (deleted, given back).
 */
export function useTaskMenu({ onGone }: { onGone?: () => void } = {}): {
  entryFor: (
    key: TaskActionKey,
    task: TaskRowModel,
    row?: RowOwn,
  ) => MenuEntry;
  sheets: ReactNode;
} {
  const router = useRouter();
  const moves = useTaskStatusMoves();
  const markDone = useMarkDoneWithUndo(toast);
  const confirm = useConfirmTask();
  const release = useReleaseTask();
  const del = useDeleteTask();
  const hold = usePaidWriteHold();
  const nowMs = useNow();
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  const held = hold.hold !== null;
  const failed = (error: unknown) =>
    toast({ line: `${TASK_PAGE_WORDS.failed} ${errorCopy(error)}` });

  const entryFor = (
    key: TaskActionKey,
    task: TaskRowModel,
    row?: RowOwn,
  ): MenuEntry => {
    const icon = SYMBOLS[key];
    switch (key) {
      // The viewer's own: one that asks for proof opens the task for it.
      case "markDone":
        return {
          label: markDoneLabel(TASK_PAGE_WORDS.markDone, task.proofKind),
          icon,
          disabled: held,
          onSelect: () =>
            task.proofKind === "none"
              ? (row?.markDone ?? markDone)(task)
              : router.push(asRoute(taskPath(task.id))),
        };
      case "markDoneForThem":
        return {
          label: TASK_PAGE_WORDS.markDoneForThem,
          icon,
          disabled: held,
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
      case "confirm":
        return {
          label: TASK_PAGE_WORDS.confirm,
          icon,
          onSelect: () => confirm.mutate(task.id, { onError: failed }),
        };
      case "start":
        return {
          label: TASK_PAGE_WORDS.start,
          icon,
          onSelect: () => void moves.start(task).catch(failed),
        };
      case "askForMoreTime":
        return {
          label: TASK_PAGE_WORDS.moreTime,
          icon,
          onSelect: () => setOpen({ kind: "askMore", task }),
        };
      case "dueDate":
      case "reassign":
      case "edit":
        return {
          label: TASK_PAGE_WORDS.edit,
          icon: SYMBOLS.edit,
          disabled: held,
          onSelect: () => router.push(asRoute(taskEditPath(task.id))),
        };
      case "release":
        return {
          label: TASK_PAGE_WORDS.giveBack,
          icon,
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
          icon,
          disabled: held,
          onSelect: () => router.push(asRoute(duplicateTaskPath(task.id))),
        };
      case "copyLink":
        return {
          label: TASK_PAGE_WORDS.copyLink,
          icon,
          onSelect: () =>
            copyText(
              // The task mention's address, which chat turns into its chip
              // and the new look sends on to the task's page.
              recordMentionAddress("task", task.id, webAppOrigin()),
              TASK_PAGE_WORDS.linkCopied,
              TASK_PAGE_WORDS.copyFailed,
            ),
        };
      case "delete":
        return {
          label: TASK_PAGE_WORDS.delete,
          icon,
          danger: true,
          onSelect: () => setOpen({ kind: "delete", task, everyone: false }),
        };
      // Every copy of a task given to many, last (`taskDeleteTarget`).
      case "deleteForEveryone":
        return {
          label: TASK_PAGE_WORDS.deleteForEveryone,
          icon,
          danger: true,
          onSelect: () => setOpen({ kind: "delete", task, everyone: true }),
        };
    }
  };

  const deleting = open?.kind === "delete" ? open : null;
  const sheets = (
    <>
      {open?.kind === "askMore" ? (
        <AskMoreTimeSheet
          task={open.task}
          now={new Date(nowMs)}
          open
          onClose={close}
        />
      ) : null}
      <ConfirmStep
        open={deleting !== null}
        onClose={close}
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
                close();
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
  return { entryFor, sheets };
}

interface TaskRowMenuContext {
  entriesFor: (taskId: string, group: boolean, row?: RowOwn) => MenuEntry[];
}

const RowMenuContext = createContext<TaskRowMenuContext | null>(null);

/**
 * Hosts the task row menus of one list (#8003), web's `TaskMenuHost`: the
 * shared actions and their sheets once, for every row inside.
 */
export function TaskMenuHost({ children }: { children: ReactNode }) {
  const menu = useTaskMenu();
  const model = useTaskRowMenuModel();
  const value: TaskRowMenuContext = {
    entriesFor: (taskId, group, row) => {
      const found = model(taskId, { group });
      return found
        ? menuWithLines(phoneTaskMenuGroups(found.groups), (key) =>
            menu.entryFor(key, found.task, row),
          )
        : [];
    },
  };
  return (
    <RowMenuContext.Provider value={value}>
      {children}
      {menu.sheets}
    </RowMenuContext.Provider>
  );
}

/**
 * A task row's long press (#8003): the task's menu, for a row's `menu`.
 * `group` is a row that stands for every copy of a task given to many;
 * `onMarkDone` is the row's own tick, where its list has one. Outside a
 * `TaskMenuHost`, no menu.
 */
export function useTaskRowMenu(
  taskId: string | undefined,
  group = false,
  onMarkDone?: (task: TaskRowModel) => void,
): MenuEntry[] | undefined {
  const host = useContext(RowMenuContext);
  if (!host || !taskId) return undefined;
  const entries = host.entriesFor(taskId, group, { markDone: onMarkDone });
  return entries.length > 0 ? entries : undefined;
}
