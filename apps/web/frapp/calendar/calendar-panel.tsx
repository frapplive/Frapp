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
import { CALENDAR_POSTING_PARAM } from "../tasks/task-paths";
import { scrollWithin } from "../ui/scroll-within";
import { isTextEntry } from "../ui/text-entry";

/**
 * A task or an event open beside Calendar's list, one at a time, as Linear,
 * Asana and Todoist keep their list beside the task and Calendly and
 * Superhuman keep the calendar beside the meeting. A task first (#8003;
 * Paul, 2026-12-15: "if I click on a task, it should open in a bar to the
 * right instead of taking up a whole page"), then an event (#8138; Paul,
 * 2026-12-16: "I'd like to be able to open events in the sidebar next to
 * the main calendar page"), and a posting up for grabs (#7840). The list
 * holds the open row grey (`Row`'s `current`); Up and Down step to the row
 * above or below it in the list as drawn, task or event (a posting's row is
 * stepped past), and Escape closes it.
 */
export type PanelItem = {
  kind: "task" | "event" | "posting";
  id: string;
  /** A posting's Edit beside the list (#7840). */
  edit?: boolean;
};

const PanelContext = createContext<PanelItem | null>(null);

const P = WEB_ADDRESS_PARAMS.events;

/** The address parameter each kind opens by. */
const PARAM_OF = {
  task: P.task,
  event: P.event,
  posting: CALENDAR_POSTING_PARAM,
} as const;

/** What the list keeps of Calendar's address while a row opens and closes. */
const KEPT = [P.day, P.view, P.whose] as const;

/**
 * Marks the list a row opens from: Up and Down read its task and event
 * links in the order drawn, so they follow sorting, sections and Show all
 * as the member sees them.
 */
export const PANEL_LIST_MARK = "data-panel-list";

/** Marks the panel, whose own arrows (a menu, a list) stay its own. */
export const PANEL_MARK = "data-calendar-panel";

/**
 * Calendar's address with `item` open beside the list, or with none open:
 * the day, view and scope it had are kept, so the list stays as it was.
 */
export function panelAddress(
  params: Pick<URLSearchParams, "get">,
  item: PanelItem | null,
): string {
  const next = new URLSearchParams();
  for (const key of KEPT) {
    const value = params.get(key);
    if (value !== null) next.set(key, value);
  }
  if (item) next.set(PARAM_OF[item.kind], item.id);
  if (item?.kind === "posting" && item.edit) next.set(P.edit, "1");
  const query = next.toString();
  return query ? `${PLACE_PATHS.calendar}?${query}` : PLACE_PATHS.calendar;
}

/** One row's key in the list's order: its kind and id. */
function keyOf(item: PanelItem): string {
  return `${item.kind}:${item.id}`;
}

/** The row Up or Down opens from `current`, or `null` at an end. */
export function panelStep(
  order: readonly PanelItem[],
  current: PanelItem,
  step: 1 | -1,
): PanelItem | null {
  const at = order.findIndex((item) => keyOf(item) === keyOf(current));
  if (at < 0) return null;
  return order[at + step] ?? null;
}

/** The task or event a link in the list opens, from its address. */
function itemOfLink(link: Element): PanelItem | null {
  const href = link.getAttribute("href");
  if (!href) return null;
  const query = href.indexOf("?");
  if (query < 0) return null;
  const params = new URLSearchParams(href.slice(query + 1));
  const task = params.get(P.task);
  if (task) return { kind: "task", id: task };
  const event = params.get(P.event);
  if (event) return { kind: "event", id: event };
  const posting = params.get(CALENDAR_POSTING_PARAM);
  return posting ? { kind: "posting", id: posting } : null;
}

/** The list's row links, top to bottom as drawn. */
function listLinks(): HTMLElement[] {
  const kinds = [P.task, P.event, CALENDAR_POSTING_PARAM];
  return Array.from(
    document.querySelectorAll<HTMLElement>(
      kinds.map((key) => `[${PANEL_LIST_MARK}] a[href*="${key}="]`).join(", "),
    ),
  );
}

/**
 * The list's tasks and events, top to bottom as drawn, each once: what Up
 * and Down step through. A posting's row is stepped past (#7840).
 */
function drawnItems(): PanelItem[] {
  const items: PanelItem[] = [];
  const seen = new Set<string>();
  for (const link of listLinks()) {
    const item = itemOfLink(link);
    if (!item || item.kind === "posting" || seen.has(keyOf(item))) continue;
    seen.add(keyOf(item));
    items.push(item);
  }
  return items;
}

/** The open row's link in the list, if it is drawn. */
function rowOf(item: PanelItem): HTMLElement | null {
  return (
    listLinks().find((link) => {
      const its = itemOfLink(link);
      return its !== null && keyOf(its) === keyOf(item);
    }) ?? null
  );
}

/**
 * Whether a menu, a dialog or a toast is open over the page: it keeps its
 * keys, so Escape closes it and not the panel.
 */
function somethingOver(): boolean {
  return (
    document.querySelector(
      '[role="menu"], [role="dialog"], [role="alertdialog"], [role="status"][data-state="open"]',
    ) !== null
  );
}

/**
 * Hosts Calendar with a task or an event open beside it. Up and Down move
 * only while the press lands outside a field and outside the panel, with
 * no menu, dialog or toast open and no key held with it; Escape the same,
 * from anywhere but a field.
 */
export function CalendarPanelHost({
  open,
  keys = true,
  children,
}: {
  open: PanelItem | null;
  /** Up, Down and Escape; off while a task's Edit is open beside it. */
  keys?: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const openKey = open ? keyOf(open) : null;

  useEffect(() => {
    if (!open || !keys) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
        return;
      }
      if (isTextEntry(event.target) || somethingOver()) return;
      if (event.key === "Escape") {
        event.preventDefault();
        router.push(panelAddress(params, null));
        return;
      }
      const step =
        event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : null;
      if (step === null) return;
      if (
        event.target instanceof Element &&
        event.target.closest(`[${PANEL_MARK}]`)
      ) {
        return;
      }
      const next = panelStep(drawnItems(), open, step);
      if (!next) return;
      event.preventDefault();
      // A step replaces the address, so Back leaves the panel in one press.
      router.replace(panelAddress(params, next));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // `openKey` stands for `open`, which is a new object each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey, keys, router, params]);

  // The open row stays in sight as Up and Down move through the list; on
  // close, focus goes back to the row it was opened from when it fell off.
  const lastOpen = useRef<PanelItem | null>(null);
  useEffect(() => {
    if (open) {
      scrollWithin(rowOf(open));
    } else if (lastOpen.current) {
      const row = rowOf(lastOpen.current);
      const active = document.activeElement;
      if (row && (active === null || active === document.body)) row.focus();
    }
    lastOpen.current = open;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey]);

  return (
    <PanelContext.Provider value={open}>{children}</PanelContext.Provider>
  );
}

/** The task open beside the list, which the list holds grey, or `null`. */
export function useTaskPanel(): string | null {
  const open = useContext(PanelContext);
  return open?.kind === "task" ? open.id : null;
}

/** The event open beside the list, which the list holds grey, or `null`. */
export function useEventPanel(): string | null {
  const open = useContext(PanelContext);
  return open?.kind === "event" ? open.id : null;
}

/**
 * Where a row in the list opens its task: beside the list, keeping the
 * day, view and scope Calendar's address has.
 */
export function useTaskPanelHref(): (taskId: string) => string {
  const params = useSearchParams();
  return useCallback(
    (taskId) => panelAddress(params, { kind: "task", id: taskId }),
    [params],
  );
}

/**
 * Calendar's address with a posting up for grabs open beside the list
 * (#7840), and its Edit with `edit`.
 */
export function postingPanelAddress(
  params: Pick<URLSearchParams, "get">,
  postingId: string,
  options: { edit?: boolean } = {},
): string {
  return panelAddress(params, {
    kind: "posting",
    id: postingId,
    edit: options.edit,
  });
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

/** Where a row in the list opens its event: beside the list, as a task. */
export function useEventPanelHref(): (eventId: string) => string {
  const params = useSearchParams();
  return useCallback(
    (eventId) => panelAddress(params, { kind: "event", id: eventId }),
    [params],
  );
}

/** The panel's close: Calendar's list, as it was. */
export function useClosePanel(): () => void {
  const router = useRouter();
  const params = useSearchParams();
  return useCallback(
    () => router.push(panelAddress(params, null)),
    [router, params],
  );
}
