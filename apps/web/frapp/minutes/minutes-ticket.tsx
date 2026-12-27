"use client";

import type { ReactNode } from "react";
import { useMinutesTicket } from "@repo/hooks/minutes-ticket";
import type { MeetingMinutes } from "@repo/hooks/use-meetings";
import { OpenedDay } from "@repo/ui/web/day-ticket";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * Minutes on a page of their own, under their meeting's ticket: its day on
 * the stub, or a calendar for minutes with no meeting yet. `children` is what
 * is set on it: its readers, or Link a meeting. The phone's `MinutesTicket`
 * (`apps/mobile/frapp/minutes/minutes-ticket.tsx`).
 */
export function MinutesTicket({
  meeting,
  children,
}: {
  meeting: MeetingMinutes;
  children?: ReactNode;
}) {
  const { color, name, day, when } = useMinutesTicket(meeting);
  return (
    <OpenedDay
      color={color}
      day={
        day ?? {
          mark: (
            <Symbol
              name="calendar"
              size="large"
              className="fr:text-paper-ink"
            />
          ),
        }
      }
      // The page's title already says it to a screen reader.
      name={(atClass) => (
        <p aria-hidden="true" className={atClass}>
          {name}
        </p>
      )}
      when={when}
    >
      {children}
    </OpenedDay>
  );
}
