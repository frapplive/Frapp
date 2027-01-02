"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { failureLine } from "@repo/hooks/error-copy";
import type { TaskRowModel } from "@repo/hooks/task-page";
import { menuWithLines, type TaskActionKey } from "@repo/hooks/task-row-menu";
import {
  useTaskMenuRows,
  type TaskMenuRowOwn,
} from "@repo/hooks/use-task-menu";
import { TASK_PAGE_WORDS } from "@repo/hooks/use-task-page";
import { useTaskRowMenuModel } from "@repo/hooks/use-task-row-menu";
import { moreLabel } from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { SendInChatPicker } from "../chat/send-in-chat-picker";
import { type MenuEntry } from "@repo/ui/web/menu";
import type { SymbolName } from "@repo/ui/web/symbol";
import { errorToast, tellNoticeAs, toast } from "@repo/ui/web/toast";
import { finishRecord } from "../shell/use-address";
import { usePickDue } from "./pick-due";
import { AskMoreTimeDialog, ConfirmDialog } from "./task-dialogs";
import {
  duplicateTaskPath,
  taskEditPath,
  taskPagePath,
  taskReassignPath,
} from "./task-paths";
import { copyText } from "@repo/ui/web/copy";
import { useRouter } from "@repo/ui/web/page-move";

const TELL_DONE = tellNoticeAs("task-menu: mark done");
const TELL_MOVED = tellNoticeAs("task-menu: due moved");

const COPY = { text: copyText, origin: () => window.location.origin };

/** Each row's symbol; the phone's are in its own `task-menu.tsx`. */
const ICONS: Record<TaskActionKey, SymbolName> = {
  markDone: "check",
  markDoneForThem: "check",
  confirm: "done",
  start: "start",
  askForMoreTime: "time",
  nudge: "nudge",
  dueDate: "calendar",
  reassign: "profile",
  edit: "edit",
  release: "undo",
  duplicate: "duplicate",
  copyLink: "link",
  sendInChat: "message",
  delete: "delete",
  deleteForEveryone: "delete",
};

/**
 * A task's actions as menu rows (#8003), for every place that draws a
 * task's menu on web: a Calendar task row's right click and its page's ⋯.
 * What each row says and does is `useTaskMenuRows`, the phone's too. Render
 * `dialogs` once beside them.
 *
 * Once the task leaves the viewer (deleted, given back), its page closes,
 * whichever of the two menus it left by.
 */
export function useTaskMenu(): {
  entryFor: (
    key: TaskActionKey,
    task: TaskRowModel,
    own?: TaskMenuRowOwn,
  ) => MenuEntry;
  dialogs: ReactNode;
} {
  const router = useRouter();
  const due = usePickDue();
  const menu = useTaskMenuRows({
    hold: usePaidWriteHold().hold,
    toast,
    failed: (error) =>
      errorToast({ line: failureLine(error, TASK_PAGE_WORDS.failed) }),
    tellDone: TELL_DONE,
    tellMoved: TELL_MOVED,
    copy: COPY,
    go: {
      task: (id) => router.push(taskPagePath(id)),
      edit: (id) => router.push(taskEditPath(id)),
      pickDate: due.ask,
      // Edit, opened on who it's for.
      reassign: (id) => router.push(taskReassignPath(id)),
      duplicate: (id) => router.push(duplicateTaskPath(id)),
    },
    onGone: (id) => finishRecord("task", id),
  });

  const entryFor = (
    key: TaskActionKey,
    task: TaskRowModel,
    own?: TaskMenuRowOwn,
  ): MenuEntry => {
    const entry = { ...menu.rowFor(key, task, own), icon: ICONS[key] };
    if (key !== "dueDate") return entry;
    const { days, pick } = menu.dueRows(task);
    return {
      ...entry,
      submenu: [
        ...days.map((day) => ({ ...day, icon: "calendar" as const })),
        "separator",
        // Its month floats from the button the menu came from.
        { ...pick, icon: "calendar" as const, movesFocus: true },
      ],
    };
  };

  const dialogs = (
    <>
      {due.picker(menu.moveDue)}
      {menu.sendCard ? (
        <SendInChatPicker card={menu.sendCard} onClose={menu.close} />
      ) : null}
      {menu.askMore ? (
        <AskMoreTimeDialog
          {...menu.askMore}
          open
          onOpenChange={(next) => (next ? null : menu.close())}
        />
      ) : null}
      <ConfirmDialog
        {...menu.deleteQuestion}
        onOpenChange={(next) => (next ? null : menu.close())}
      />
    </>
  );
  return { entryFor, dialogs };
}

interface TaskRowMenuContext {
  entriesFor: (
    taskId: string,
    group: boolean,
    own?: TaskMenuRowOwn,
  ) => MenuEntry[];
}

const RowMenuContext = createContext<TaskRowMenuContext | null>(null);

/**
 * Hosts the task row menus of one list (#8003): the shared actions and their
 * dialogs once, for every `useTaskRowMenu` row inside, so a list of fifty rows
 * holds one set of dialogs, not fifty.
 */
export function TaskMenuHost({ children }: { children: ReactNode }) {
  const menu = useTaskMenu();
  const model = useTaskRowMenuModel();
  const { entryFor } = menu;
  const value = useMemo<TaskRowMenuContext>(
    () => ({
      entriesFor: (taskId, group, own) => {
        const found = model(taskId, { group });
        return found
          ? menuWithLines(found.groups, (key) => entryFor(key, found.task, own))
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
 * A task row's right click (#8003), as `Row`'s `menu` and `menuLabel`, so
 * the row itself takes the right click (no element between it and its
 * list). The menu is worked out when it opens. `group` is a row that stands
 * for every copy of a task given to many; `onMarkDone` is the row's own
 * tick, where its list has one. Outside a `TaskMenuHost`, no menu.
 */
export function useTaskRowMenu({
  taskId,
  title,
  group = false,
  onMarkDone,
}: {
  taskId: string | undefined;
  title: string;
  group?: boolean;
  onMarkDone?: (task: TaskRowModel) => void;
}): { menu?: () => MenuEntry[]; menuLabel?: string } {
  const host = useContext(RowMenuContext);
  if (!host || !taskId) return {};
  return {
    menu: () => host.entriesFor(taskId, group, { markDone: onMarkDone }),
    menuLabel: moreLabel(title),
  };
}
