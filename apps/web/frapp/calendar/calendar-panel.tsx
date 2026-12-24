"use client";

import { localIsoDate, parseBareDateLocalNoon } from "@repo/formatting";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { useSearchParams } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { pushAddressHref } from "@/lib/address/address";
import { PLACE_PATHS, shellPage } from "../shell/pages";
import { useRecordBack, useSettleHere } from "../shell/place-address";
import { CALENDAR_POSTING_PARAM } from "../tasks/task-paths";
import { scrollWithin } from "../ui/scroll-within";
import { isTextEntry } from "../ui/text-entry";
import { useCalendarMoves } from "./calendar-moves";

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
  kind: "task" | "event" | "posting" | "council" | "day";
  id: string;
  /** A posting's Edit beside the list (#7840). */
  edit?: boolean;
};

const PanelContext = createContext<PanelItem | null>(null);
const DayOrderContext = createContext<
  ((items: readonly PanelItem[] | null) => void) | null
>(null);

const P = WEB_ADDRESS_PARAMS.events;

/** The address parameter each kind opens by. */
const PARAM_OF = {
  task: P.task,
  event: P.event,
  posting: CALENDAR_POSTING_PARAM,
  council: P.council,
  day: P.day,
} as const;

/** A day named in the address: `?day=2026-12-14`, or nothing. */
export function validDayParam(value: string | null): string | undefined {
  // Round-tripped, so a day the calendar has no such date for (February 31)
  // is no day at all, not March 3 drawn twice.
  const at = value ? parseBareDateLocalNoon(value) : null;
  return at && localIsoDate(at) === value ? value : undefined;
}

/** `/events?day=2026-12-14`: Month with that day open in the side pane. */
export function dayPanelAddress(day: string): string {
  return `${PLACE_PATHS.calendar}?${P.day}=${day}`;
}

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
 * Calendar's address with `item` open beside the list, or stepped back one
 * level when `item` is `null`: closing an event, task or posting whose
 * address has `day` returns to that day; closing the day itself drops `day`.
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
  if (item === null) {
    const hasInner =
      params.get(P.task) !== null ||
      params.get(P.event) !== null ||
      params.get(P.council) !== null ||
      params.get(CALENDAR_POSTING_PARAM) !== null;
    if (!hasInner) next.delete(P.day);
  } else {
    next.set(PARAM_OF[item.kind], item.id);
    if (item.kind === "posting" && item.edit) next.set(P.edit, "1");
  }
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
  const council = params.get(P.council);
  if (council) return { kind: "council", id: council };
  const posting = params.get(CALENDAR_POSTING_PARAM);
  return posting ? { kind: "posting", id: posting } : null;
}

/**
 * Opens what a pressed link in Calendar's list, or in a day's pane, names:
 * in place, marked as opened over what is showing, so closing it goes Back
 * and the browser's Back doesn't open it again (#8673). For the list's
 * `onClickCapture`: a link the member opens in a new tab, or one that leads
 * out of Calendar, is left to itself.
 */
export function openFromList(event: ReactMouseEvent<HTMLElement>): void {
  if (event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link =
    event.target instanceof Element
      ? event.target.closest<HTMLAnchorElement>("a[href]")
      : null;
  if (!link || window.location.pathname !== PLACE_PATHS.calendar) return;
  const to = new URL(link.href, window.location.href);
  if (to.origin !== window.location.origin) return;
  if (to.pathname !== PLACE_PATHS.calendar) return;
  if (!itemOfLink(link) && !validDayParam(to.searchParams.get(P.day))) return;
  // The link's own handler leaves a prevented press alone.
  event.preventDefault();
  pushAddressHref(to.pathname + to.search);
}

/** The list's row links, top to bottom as drawn. */
function listLinks(): HTMLElement[] {
  const kinds = [P.task, P.event, P.council, CALENDAR_POSTING_PARAM];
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
  const go = useCalendarMoves();
  const params = useSearchParams();
  // Read as the key is pressed: where the panel closes to changes while it
  // is open, with the same address, once the list beside it is used.
  const closePanel = useEffectEvent(usePanelBack().onBack);
  const settle = useEffectEvent(useSettleHere());
  const openKey = open ? keyOf(open) : null;
  const dayOrderRef = useRef<readonly PanelItem[] | null>(null);
  const registerDayOrder = useCallback((items: readonly PanelItem[] | null) => {
    dayOrderRef.current = items;
  }, []);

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
        closePanel();
        return;
      }
      if (open.kind === "day") return;
      const step =
        event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : null;
      if (step === null) return;
      if (
        event.target instanceof Element &&
        event.target.closest(`[${PANEL_MARK}]`)
      ) {
        return;
      }
      const dayOrder = validDayParam(params.get(P.day))
        ? dayOrderRef.current
        : null;
      const order = dayOrder?.some((item) => keyOf(item) === openKey)
        ? dayOrder
        : drawnItems();
      const next = panelStep(order, open, step);
      if (!next) return;
      event.preventDefault();
      settle();
      // A step replaces the address, so Back leaves the panel in one press.
      go.step(panelAddress(params, next));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // `openKey` stands for `open`, which is a new object each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey, keys, go, params]);

  // The open row stays in sight as Up and Down move through the list; on
  // close, focus goes to the row last open when it fell off, ahead of what
  // opened the panel (`useFocusBack`).
  const lastOpen = useRef<PanelItem | null>(null);
  useLayoutEffect(() => {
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
    <DayOrderContext.Provider value={registerDayOrder}>
      <PanelContext.Provider value={open}>{children}</PanelContext.Provider>
    </DayOrderContext.Provider>
  );
}

/**
 * Registers the open day's task and event order (`calendarDay`'s rows) so
 * Up and Down from an item opened from that day step through that day.
 */
export function useRegisterDayItems(items: readonly PanelItem[] | null): void {
  const register = useContext(DayOrderContext);
  useEffect(() => {
    if (!register) return;
    register(items);
    return () => register(null);
  }, [register, items]);
}

/** The day open beside Month, which Month holds grey, or `null`. */
export function useDayPanel(): string | null {
  const open = useContext(PanelContext);
  return open?.kind === "day" ? open.id : null;
}

/** Where a day cell opens its day pane: beside Month. */
export function useDayPanelHref(): (day: string) => string {
  const params = useSearchParams();
  return useCallback(
    (day) => panelAddress(params, { kind: "day", id: day }),
    [params],
  );
}

/**
 * The weekday back crumb ("Tuesday") when an event, task or posting is open
 * from a day (`?day=`), whose press steps back to that day.
 */
export function usePanelDayBack():
  { to: string; onBack: () => void } | undefined {
  const { close } = useCalendarMoves();
  const params = useSearchParams();
  const day = validDayParam(params.get(P.day));
  if (!day) return undefined;
  const weekday =
    parseBareDateLocalNoon(day)?.toLocaleDateString(undefined, {
      weekday: "long",
    }) ?? day;
  return {
    to: weekday,
    onBack: () => close(panelAddress(params, null)),
  };
}

/** The task open beside the list, which the list holds grey, or `null`. */
export function useTaskPanel(): string | null {
  const open = useContext(PanelContext);
  return open?.kind === "task" ? open.id : null;
}

/** The event open beside the list, the chapter's or its council's, or `null`. */
export function useEventPanel(): string | null {
  const open = useContext(PanelContext);
  return open?.kind === "event" || open?.kind === "council" ? open.id : null;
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
export function useEventPanelHref(): (event: {
  id: string;
  council?: unknown;
}) => string {
  const params = useSearchParams();
  return useCallback(
    ({ id, council }) =>
      panelAddress(params, { kind: council ? "council" : "event", id }),
    [params],
  );
}

/**
 * The way out of an event, a task, a posting or a day, for its X or its back
 * arrow: Calendar's list, as it was, or the page that opened it (a chat's
 * card, the bell). `home` is where its own page (`&full=1`) goes instead of
 * closing over the list.
 */
export function usePanelBack(home?: () => string): {
  to: string;
  onBack: () => void;
} {
  const { close } = useCalendarMoves();
  const params = useSearchParams();
  return useRecordBack({
    to: shellPage(PLACE_PATHS.calendar).title,
    onBack: () => close(home ? home() : panelAddress(params, null)),
  });
}
