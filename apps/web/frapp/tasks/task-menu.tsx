"use client";

import { useRouter } from "next/navigation";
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
import { useCalendarMoves } from "../calendar/calendar-moves";
import { SendInChatPicker } from "../chat/send-in-chat-picker";
import { copyText } from "../ui/copy";
import { type MenuEntry } from "../ui/menu";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast, tellNoticeAs, toast } from "../ui/toast";
import { AskMoreTimeDialog, ConfirmDialog } from "./task-dialogs";
import {
  duplicateTaskPath,
  taskEditPath,
  taskPagePath,
  taskReassignPath,
} from "./task-paths";

const TELL_DONE = tellNoticeAs("task-menu: mark done");
const TELL_MOVED = tellNoticeAs("task-menu: due moved");

const COPY = { text: copyText, origin: () => window.location.origin };

/** Each row's symbol; the phone's are in its own `task-menu.tsx`. */
const ICONS: Record<TaskActionKey, ReactNode> = {
  markDone: <Symbol name="check" />,
  markDoneForThem: <Symbol name="check" />,
  confirm: <Symbol name="done" />,
  start: <Symbol name="start" />,
  askForMoreTime: <Symbol name="time" />,
  nudge: <Symbol name="nudge" />,
  dueDate: <Symbol name="calendar" />,
  reassign: <Symbol name="profile" />,
  edit: <Symbol name="edit" />,
  release: <Symbol name="undo" />,
  duplicate: <Symbol name="duplicate" />,
  copyLink: <Symbol name="link" />,
  sendInChat: <Symbol name="message" />,
  delete: <Symbol name="delete" />,
  deleteForEveryone: <Symbol name="delete" />,
};

/**
 * A task's actions as menu rows (#8003), for every place that draws a
 * task's menu on web: a Calendar task row's right click and its page's ⋯.
 * What each row says and does is `useTaskMenuRows`, the phone's too. Render
 * `dialogs` once beside them.
 *
 * `onGone` runs once the task leaves the viewer (deleted, given back): the
 * page goes back to Calendar, a row has nothing to do.
 */
export function useTaskMenu({ onGone }: { onGone?: () => void } = {}): {
  entryFor: (
    key: TaskActionKey,
    task: TaskRowModel,
    own?: TaskMenuRowOwn,
  ) => MenuEntry;
  dialogs: ReactNode;
} {
  const router = useRouter();
  const { open } = useCalendarMoves();
  const menu = useTaskMenuRows({
    hold: usePaidWriteHold().hold,
    toast,
    failed: (error) =>
      errorToast({ line: failureLine(error, TASK_PAGE_WORDS.failed) }),
    tellDone: TELL_DONE,
    tellMoved: TELL_MOVED,
    copy: COPY,
    go: {
      task: (id) => open(taskPagePath(id)),
      edit: (id) => open(taskEditPath(id)),
      // Edit, opened on who it's for.
      reassign: (id) => open(taskReassignPath(id)),
      duplicate: (id) => router.push(duplicateTaskPath(id)),
    },
    onGone,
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
        ...days.map((day) => ({ ...day, icon: <Symbol name="calendar" /> })),
        "separator",
        { ...pick, icon: <Symbol name="calendar" /> },
      ],
    };
  };

  const dialogs = (
    <>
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
