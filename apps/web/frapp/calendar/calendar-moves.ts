"use client";

import { ONE_SHOT_ADDRESS_PARAMS, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { backToAddress, pushAddressHref } from "@/lib/address/address";
import { PLACE_PATHS } from "../shell/pages";
import { useReplaceAddress } from "../shell/use-replace-address";
import {
  CALENDAR_POSTING_PARAM,
  CALENDAR_TASKS_VIEW,
} from "../tasks/task-paths";

const P = WEB_ADDRESS_PARAMS.events;

/** What is open beside a list, or in its place. */
const RECORDS = [P.event, P.task, P.council, CALENDAR_POSTING_PARAM] as const;

/** How deep either list is at most: the days are 0, Tasks 1. */
const LIST_DEPTH = 1;

/**
 * How far into Calendar an address is: its days, its Tasks, what is open
 * beside either or on its own page, then a form. A close goes to a lower one.
 */
function depthOf(address: string): number {
  const { pathname, searchParams } = new URL(address, window.location.href);
  if (pathname !== window.location.pathname) return -1;
  const has = (...names: readonly string[]) =>
    names.some((name) => searchParams.has(name));
  if (has(ONE_SHOT_ADDRESS_PARAMS.new, P.edit)) return 3;
  if (has(...RECORDS)) return 2;
  return has(P.view) ? LIST_DEPTH : 0;
}

/** What an address says of the list a record is open beside. */
const LIST_PARAMS = [P.view, P.day] as const;

/**
 * An address of a record names only the record, so opened from Tasks, or from
 * another day, it says that too: the list beside it stays the one it was.
 */
export function besideTheList(address: string): string {
  const { pathname, search, searchParams } = new URL(
    address,
    window.location.href,
  );
  if (!RECORDS.some((name) => searchParams.has(name))) return address;
  const now = new URLSearchParams(window.location.search);
  for (const name of LIST_PARAMS) {
    const value = now.get(name);
    if (value !== null && !searchParams.has(name)) {
      searchParams.set(name, value);
    }
  }
  return searchParams.toString() === search.slice(1)
    ? address
    : `${pathname}?${searchParams}`;
}

/** `address`'s record beside the Tasks page. */
export function besideTasks(address: string): string {
  return `${address}&${P.view}=${CALENDAR_TASKS_VIEW}`;
}

/**
 * How Calendar's screens open, step and close what they show
 * (`spec/ui/web-dashboard/README.md` § History rules). On Calendar's own
 * page each move is made in place and marked, so a close can go Back; from
 * any other page it is the router's.
 */
export type CalendarMoves = {
  /** Opens `href` over what is showing. */
  open: (href: string) => void;
  /** Shows `href` in place of what is showing. */
  step: (href: string) => void;
  /**
   * Closes to what this was opened over in this tab, so Forward opens it
   * again (#8673): the record or the list `href` says, whichever list that
   * was, past any record between. `href` itself is shown in this one's place
   * when a link opened it, so Back leaves as it would have.
   */
  close: (href: string) => void;
  /** Leaves Tasks, and what is open beside it, for Calendar's days. */
  leaveTasks: () => void;
};

export function useCalendarMoves(): CalendarMoves {
  const router = useRouter();
  const step = useReplaceAddress();
  return useMemo(() => {
    /** Back past every entry deeper than `out`, or `href` in its place. */
    const backOr = (href: string, out: number) => {
      const from = depthOf(window.location.href);
      const wentBack = backToAddress((under) => {
        const depth = depthOf(under);
        return depth !== -1 && depth < from && depth <= out;
      });
      if (!wentBack) step(href);
    };
    return {
      open: (href) => {
        const { pathname } = new URL(href, window.location.href);
        if (pathname === window.location.pathname)
          pushAddressHref(besideTheList(href));
        else router.push(href);
      },
      step,
      close: (href) => {
        const out = depthOf(href);
        if (out === -1) step(href);
        else backOr(href, Math.max(out, LIST_DEPTH));
      },
      leaveTasks: () => backOr(PLACE_PATHS.calendar, 0),
    };
  }, [router, step]);
}
