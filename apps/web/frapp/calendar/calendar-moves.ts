"use client";

import { ONE_SHOT_ADDRESS_PARAMS, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { backToAddress, pushAddressHref } from "@/lib/address/address";
import { useReplaceAddress } from "../shell/use-replace-address";
import { CALENDAR_POSTING_PARAM } from "../tasks/task-paths";

const P = WEB_ADDRESS_PARAMS.events;

/**
 * How far into Calendar an address is: its list, a day beside it, what is
 * open there or on its own page, then a form. A close goes to a lower one.
 */
function depthOf(address: string): number {
  const { pathname, searchParams } = new URL(address, window.location.href);
  if (pathname !== window.location.pathname) return -1;
  const has = (...names: string[]) =>
    names.some((name) => searchParams.has(name));
  if (has(ONE_SHOT_ADDRESS_PARAMS.new, P.edit)) return 3;
  if (has(P.event, P.task, P.council, CALENDAR_POSTING_PARAM)) return 2;
  return has(P.day) ? 1 : 0;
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
   * again (#8673): the day or the list, past any record between, however it
   * was being looked at. `href` says how far out to go, and is shown in this
   * one's place when a link opened it, so Back leaves as it would have.
   */
  close: (href: string) => void;
};

export function useCalendarMoves(): CalendarMoves {
  const router = useRouter();
  const step = useReplaceAddress();
  return useMemo(
    () => ({
      open: (href) => {
        const { pathname } = new URL(href, window.location.href);
        if (pathname === window.location.pathname) pushAddressHref(href);
        else router.push(href);
      },
      step,
      close: (href) => {
        const from = depthOf(window.location.href);
        const out = depthOf(href);
        const wentBack =
          out !== -1 &&
          backToAddress((under) => {
            const depth = depthOf(under);
            // A day is as good as the list it is beside.
            return depth !== -1 && depth < from && depth <= Math.max(out, 1);
          });
        if (!wentBack) step(href);
      },
    }),
    [router, step],
  );
}
