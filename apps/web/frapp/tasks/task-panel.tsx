"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { PLACE_PATHS } from "../shell/pages";
import { isTextEntry } from "../ui/text-entry";
import { taskPagePath } from "./task-paths";

/**
 * A task open beside Calendar's list (#8003; Paul, 2026-12-15: "if I click
 * on a task, it should open in a bar to the right instead of taking up a
 * whole page"), as Linear, Asana and Todoist keep their list beside the
 * task. The list holds the open row grey (`Row`'s `current`); Up and Down
 * step to the task above or below it in the list, and Escape closes it.
 */
interface TaskPanel {
  /** The task open beside the list, or `null`. */
  openTaskId: string | null;
  /** The list's tasks, in the order drawn, for Up and Down. */
  setOrder: (ids: readonly string[]) => void;
}

const TaskPanelContext = createContext<TaskPanel>({
  openTaskId: null,
  setOrder: () => undefined,
});

/** Where closing the panel goes: Calendar, whose list stays as it was. */
export const TASK_PANEL_CLOSED_PATH = PLACE_PATHS.calendar;

/** The task Up or Down opens from `current`, or `null` at an end. */
export function taskPanelStep(
  order: readonly string[],
  current: string,
  step: 1 | -1,
): string | null {
  const at = order.indexOf(current);
  if (at < 0) return null;
  return order[at + step] ?? null;
}

/** Whether a menu or a dialog is open over the page, which keeps its keys. */
function somethingOver(): boolean {
  return (
    document.querySelector('[role="menu"], [role="dialog"], [role="alertdialog"]') !==
    null
  );
}

/**
 * Hosts Calendar with a task open beside it. Up and Down move only while
 * the press lands outside a field, with no menu or dialog open and no key
 * held with it; Escape the same.
 */
export function TaskPanelHost({
  openTaskId,
  keys = true,
  children,
}: {
  openTaskId: string | null;
  /** Up, Down and Escape; off while the task's Edit is open beside it. */
  keys?: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const order = useRef<readonly string[]>([]);
  const setOrder = useCallback((ids: readonly string[]) => {
    order.current = ids;
  }, []);

  useEffect(() => {
    if (!openTaskId || !keys) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
        return;
      }
      if (isTextEntry(event.target) || somethingOver()) return;
      if (event.key === "Escape") {
        event.preventDefault();
        router.push(TASK_PANEL_CLOSED_PATH);
        return;
      }
      const step =
        event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : null;
      if (step === null) return;
      const next = taskPanelStep(order.current, openTaskId, step);
      if (!next) return;
      event.preventDefault();
      router.push(taskPagePath(next));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openTaskId, keys, router]);

  const value = useMemo(
    () => ({ openTaskId, setOrder }),
    [openTaskId, setOrder],
  );
  return (
    <TaskPanelContext.Provider value={value}>
      {children}
    </TaskPanelContext.Provider>
  );
}

/**
 * The task open beside the list, and the list's own order of tasks for Up
 * and Down: a view passes the task ids it draws, top to bottom.
 */
export function useTaskPanel(order?: readonly string[]): string | null {
  const { openTaskId, setOrder } = useContext(TaskPanelContext);
  const key = order?.join("\u0000");
  useEffect(() => {
    if (order) setOrder(order);
    // The ids' content, not the array's identity, says when it changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, setOrder]);
  return openTaskId;
}
