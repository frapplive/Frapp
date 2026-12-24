"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import {
  backToAddress,
  goWithinPage,
  pushAddressHref,
} from "@/lib/address/address";

/**
 * How Calendar's screens open, step and close what they show
 * (`spec/ui/web-dashboard/README.md` § History rules). On Calendar's own
 * page each move is made in place and marked, so a close can go Back; from
 * any other page it is the router's.
 */
export type CalendarMoves = {
  /** Opens `href` over what is showing. */
  open: (href: string) => void;
  /** Shows `href` in place of what is showing, which stays one Back away. */
  step: (href: string) => void;
  /**
   * Closes to `href`: Back to it when this was opened over it in this tab,
   * so Forward opens it again; else in its place, so Back leaves as it would
   * have (#8673).
   */
  close: (href: string) => void;
};

export function useCalendarMoves(): CalendarMoves {
  const router = useRouter();
  return useMemo(() => {
    const step = (href: string) => {
      if (!goWithinPage(href, "replace")) router.replace(href);
    };
    return {
      open: (href) => {
        const { pathname } = new URL(href, window.location.href);
        if (pathname === window.location.pathname) pushAddressHref(href);
        else router.push(href);
      },
      step,
      close: (href) => {
        if (!backToAddress(href)) step(href);
      },
    };
  }, [router]);
}
