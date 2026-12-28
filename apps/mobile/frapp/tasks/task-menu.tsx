import { useRouter } from "expo-router";
import { createContext, useContext, type ReactNode } from "react";
import { failureLine } from "@repo/hooks/error-copy";
import type { TaskRowModel } from "@repo/hooks/task-page";
import { menuWithLines, type TaskActionKey } from "@repo/hooks/task-row-menu";
import {
  useTaskMenuRows,
  type TaskMenuRowOwn,
} from "@repo/hooks/use-task-menu";
import { TASK_PAGE_WORDS } from "@repo/hooks/use-task-page";
import { useTaskRowMenuModel } from "@repo/hooks/use-task-row-menu";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { asRoute } from "@/lib/href";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { SendInChatPicker } from "../chat/send-in-chat-picker";
import { duplicateTaskPath, taskEditPath, taskPath } from "../shell/places";
import type { MenuEntry } from "@repo/ui/phone/menu";
import type { SymbolName } from "@repo/ui/phone/symbol";
import { errorToast, tellNoticeAs, toast } from "@repo/ui/phone/toast";
import { AskMoreTimeSheet, ConfirmStep } from "./task-sheets";
import { copyText } from "@repo/ui/phone/copy";

const TELL_DONE = tellNoticeAs("task-menu: mark done");
const TELL_MOVED = tellNoticeAs("task-menu: due moved");

const COPY = { text: copyText, origin: webAppOrigin };

/** Each row's symbol, web's in `task-menu.tsx`. */
const SYMBOLS: Record<TaskActionKey, SymbolName> = {
  markDone: "check",
  markDoneForThem: "check",
  confirm: "check",
  start: "task",
  askForMoreTime: "remind",
  nudge: "nudge",
  dueDate: "calendar",
  reassign: "profile",
  edit: "edit",
  release: "reply",
  duplicate: "copy",
  copyLink: "link",
  sendInChat: "message",
  delete: "delete",
  deleteForEveryone: "delete",
};

/**
 * Reassign is Edit on the phone, where Edit's who row is a tap away (#8003);
 * web opens Edit on its who list.
 */
function phoneTaskMenuGroups(
  groups: readonly (readonly TaskActionKey[])[],
): TaskActionKey[][] {
  return groups
    .map((keys) => keys.filter((key) => key !== "reassign"))
    .filter((keys) => keys.length > 0);
}

/**
 * A task's actions as menu rows on the phone (#8003), web's `useTaskMenu`:
 * a Calendar row's long press and the task screen's ⋯ run the same rows,
 * `useTaskMenuRows`'. Render `sheets` once beside them. `onGone` runs once
 * the task leaves the viewer (deleted, given back).
 */
export function useTaskMenu({ onGone }: { onGone?: () => void } = {}): {
  entryFor: (
    key: TaskActionKey,
    task: TaskRowModel,
    own?: TaskMenuRowOwn,
  ) => MenuEntry;
  sheets: ReactNode;
} {
  const router = useRouter();
  const edit = (id: string) => router.push(asRoute(taskEditPath(id)));
  const menu = useTaskMenuRows({
    hold: usePaidWriteHold().hold,
    toast,
    failed: (error) =>
      errorToast({ line: failureLine(error, TASK_PAGE_WORDS.failed) }),
    tellDone: TELL_DONE,
    tellMoved: TELL_MOVED,
    copy: COPY,
    go: {
      task: (id) => router.push(asRoute(taskPath(id))),
      edit,
      reassign: edit,
      duplicate: (id) => router.push(asRoute(duplicateTaskPath(id))),
    },
    onGone,
  });

  const sheets = (
    <>
      {menu.sendCard ? (
        <SendInChatPicker card={menu.sendCard} onClose={menu.close} />
      ) : null}
      {menu.askMore ? (
        <AskMoreTimeSheet {...menu.askMore} open onClose={menu.close} />
      ) : null}
      <ConfirmStep {...menu.deleteQuestion} onClose={menu.close} />
    </>
  );
  return {
    entryFor: (key, task, own) => {
      const entry = { ...menu.rowFor(key, task, own), icon: SYMBOLS[key] };
      if (key !== "dueDate") return entry;
      const { days, pick } = menu.dueRows(task);
      return {
        ...entry,
        submenu: [
          ...days.map((day): MenuEntry => ({ ...day, icon: "calendar" })),
          "separator",
          { ...pick, icon: "calendar" },
        ],
      };
    },
    sheets,
  };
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
 * Hosts the task row menus of one list (#8003), web's `TaskMenuHost`: the
 * shared actions and their sheets once, for every row inside.
 */
export function TaskMenuHost({ children }: { children: ReactNode }) {
  const menu = useTaskMenu();
  const model = useTaskRowMenuModel();
  const value: TaskRowMenuContext = {
    entriesFor: (taskId, group, own) => {
      const found = model(taskId, { group });
      return found
        ? menuWithLines(phoneTaskMenuGroups(found.groups), (key) =>
            menu.entryFor(key, found.task, own),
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
