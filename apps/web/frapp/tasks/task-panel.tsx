"use client";

import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { useRouter, useSearchParams } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import { PLACE_PATHS } from "../shell/pages";
import { CALENDAR_POSTING_PARAM } from "./task-paths";
import { scrollWithin } from "../ui/scroll-within";
import { isTextEntry } from "../ui/text-entry";

/**
 * A task open beside Calendar's list (#8003; Paul, 2026-12-15: "if I click
 * on a task, it should open in a bar to the right instead of taking up a
 * whole page"), as Linear, Asana and Todoist keep their list beside the
 * task. The list holds the open row grey (`Row`'s `current`); Up and Down
 * step to the task above or below it in the list as drawn, and Escape
 * closes it.
 */
const TaskPanelContext = createContext<string | null>(null);

const P = WEB_ADDRESS_PARAMS.events;

/** What the list keeps of Calendar's address while a task opens and closes. */
const KEPT = [P.day, P.view, P.whose] as const;

/**
 * Marks the list a task opens from: Up and Down read its task links in the
 * order drawn, so they follow sorting, sections and Show all as the member
 * sees them.
 */
export const TASK_LIST_MARK = "data-task-list";

/** Marks the panel, whose own arrows (a menu, a list) stay its own. */
export const TASK_PANEL_MARK = "data-task-panel";

/**
 * Calendar's address with `taskId` open beside the list, or with none open:
 * the day, view and scope it had are kept, so the list stays as it was.
 */
export function taskPanelAddress(
  params: Pick<URLSearchParams, "get">,
  taskId: string | null,
): string {
  const next = new URLSearchParams();
  for (const key of KEPT) {
    const value = params.get(key);
    if (value !== null) next.set(key, value);
  }
  if (taskId) next.set(P.task, taskId);
  const query = next.toString();
  return query ? `${PLACE_PATHS.calendar}?${query}` : PLACE_PATHS.calendar;
}

/**
 * Calendar's address with a posting up for grabs open beside the list
 * (#7840), and its Edit with `edit`: the day, view and scope it had are
 * kept, as `taskPanelAddress` keeps them for a task.
 */
export function postingPanelAddress(
  params: Pick<URLSearchParams, "get">,
  postingId: string,
  options: { edit?: boolean } = {},
): string {
  const next = new URLSearchParams();
  for (const key of KEPT) {
    const value = params.get(key);
    if (value !== null) next.set(key, value);
  }
  next.set(CALENDAR_POSTING_PARAM, postingId);
  if (options.edit) next.set(P.edit, "1");
  return `${PLACE_PATHS.calendar}?${next.toString()}`;
}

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

/** The task a link in the list opens, from its `?task=` address. */
function taskOfLink(link: Element): string | null {
  const href = link.getAttribute("href");
  if (!href) return null;
  const query = href.indexOf("?");
  if (query < 0) return null;
  return new URLSearchParams(href.slice(query + 1)).get(P.task);
}

/** The list's task links, top to bottom as drawn. */
function listLinks(): HTMLElement[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>(
      `[${TASK_LIST_MARK}] a[href*="${P.task}="]`,
    ),
  );
}

/** The list's tasks, top to bottom as drawn, each once. */
function drawnTasks(): string[] {
  const ids: string[] = [];
  for (const link of listLinks()) {
    const id = taskOfLink(link);
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** The open task's row link in the list, if it is drawn. */
function rowOf(taskId: string): HTMLElement | null {
  return listLinks().find((link) => taskOfLink(link) === taskId) ?? null;
}

/**
 * Whether a menu, a dialog or a toast is open over the page: it keeps its
 * keys, so Escape closes it and not the task.
 */
function somethingOver(): boolean {
  return (
    document.querySelector(
      '[role="menu"], [role="dialog"], [role="alertdialog"], [role="status"][data-state="open"]',
    ) !== null
  );
}

/**
 * Hosts Calendar with a task open beside it. Up and Down move only while
 * the press lands outside a field and outside the panel, with no menu,
 * dialog or toast open and no key held with it; Escape the same, from
 * anywhere but a field.
 */
export function TaskPanelHost({
  openTaskId,
  postingOpen = false,
  keys = true,
  children,
}: {
  openTaskId: string | null;
  /**
   * A posting up for grabs is open beside the list (#7840): Escape closes
   * it as it closes a task. Postings aren't stepped through with Up and Down.
   */
  postingOpen?: boolean;
  /** Up, Down and Escape; off while the task's Edit is open beside it. */
  keys?: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const params = useSearchParams();

  useEffect(() => {
    if (!postingOpen || openTaskId || !keys) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== "Escape") return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
        return;
      }
      if (isTextEntry(event.target) || somethingOver()) return;
      event.preventDefault();
      router.push(taskPanelAddress(params, null));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [postingOpen, openTaskId, keys, router, params]);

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
        router.push(taskPanelAddress(params, null));
        return;
      }
      const step =
        event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : null;
      if (step === null) return;
      if (
        event.target instanceof Element &&
        event.target.closest(`[${TASK_PANEL_MARK}]`)
      ) {
        return;
      }
      const next = taskPanelStep(drawnTasks(), openTaskId, step);
      if (!next) return;
      event.preventDefault();
      // A step replaces the address, so Back leaves the panel in one press.
      router.replace(taskPanelAddress(params, next));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openTaskId, keys, router, params]);

  // The open row stays in sight as Up and Down move through the list; on
  // close, focus goes back to the row it was opened from when it fell off.
  const lastOpen = useRef<string | null>(null);
  useEffect(() => {
    if (openTaskId) {
      scrollWithin(rowOf(openTaskId));
    } else if (lastOpen.current) {
      const row = rowOf(lastOpen.current);
      const active = document.activeElement;
      if (row && (active === null || active === document.body)) row.focus();
    }
    lastOpen.current = openTaskId;
  }, [openTaskId]);

  return (
    <TaskPanelContext.Provider value={openTaskId}>
      {children}
    </TaskPanelContext.Provider>
  );
}

/** The task open beside the list, which the list holds grey, or `null`. */
export function useTaskPanel(): string | null {
  return useContext(TaskPanelContext);
}

/**
 * Where a row in the list opens its task: beside the list, keeping the
 * day, view and scope Calendar's address has.
 */
export function useTaskPanelHref(): (taskId: string) => string {
  const params = useSearchParams();
  return useCallback((taskId) => taskPanelAddress(params, taskId), [params]);
}

/**
 * Where an Up for grabs row opens its posting (#7840): beside the list,
 * keeping the day, view and scope Calendar's address has.
 */
export function usePostingPanelHref(): (postingId: string) => string {
  const params = useSearchParams();
  return useCallback(
    (postingId) => postingPanelAddress(params, postingId),
    [params],
  );
}

/** The panel's close: Calendar's list, as it was. */
export function useCloseTaskPanel(): () => void {
  const router = useRouter();
  const params = useSearchParams();
  return useCallback(
    () => router.push(taskPanelAddress(params, null)),
    [router, params],
  );
}
