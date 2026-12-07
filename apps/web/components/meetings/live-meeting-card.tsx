"use client";

import { useEffect, useMemo, useState } from "react";
import {
  useEvents,
  useMeetings,
  useMyPermissions,
  useViewerUserId,
} from "@repo/hooks";
import { useMeetingsOn } from "@repo/hooks/chapter-gates";
import { formatDueTimeLabel, localClock } from "@repo/formatting";
import { can, liveMeetingFor, type LiveMeetingEvent } from "@repo/validation";
import { Button } from "@/components/ui/button";
import { useStartMinutesFor } from "@/components/meetings/use-start-minutes-for";
import { asArray } from "@/lib/utils";

const DISMISSED_KEY = "frapp.live-minutes-dismissed";

function readDismissed(): string[] {
  try {
    const raw = window.localStorage.getItem(DISMISSED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

function writeDismissed(ids: string[]) {
  try {
    // The last few are enough: a dismissed event ends within hours.
    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(ids.slice(-20)));
  } catch {
    // Private mode or blocked storage: the card just comes back next load.
  }
}

/**
 * A nudge in the empty foot of the left nav (#5219, Paul: "if I am the one
 * running an event, I should see an in app notification card ... that
 * suggests I start recording minutes for an active event"). Shown only to the
 * event's creator, who may start minutes (Paul's pick, 2026-11-16), while the
 * event's check-in window is open and it has no minutes. Start minutes starts
 * them in one tap, as the event sheet's Write minutes does; Not now hides it
 * for that event in this browser. The way Granola and Otter offer "your
 * meeting started, take notes?" when a calendar event begins.
 */
export function LiveMeetingCard() {
  const on = useMeetingsOn();
  const permissions = useMyPermissions().data?.permissions ?? [];
  const canRecord = on && can("meetings:record", permissions);
  const viewerId = useViewerUserId({ enabled: canRecord });
  const eventsQuery = useEvents({ enabled: canRecord });
  const meetingsQuery = useMeetings({ enabled: canRecord });

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!canRecord) return;
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [canRecord]);
  // Read once on the client; the card waits on queries, so it never renders
  // on the server to disagree with this.
  const [dismissed, setDismissed] = useState<string[]>(() =>
    typeof window === "undefined" ? [] : readDismissed(),
  );

  const live = useMemo(() => {
    if (!canRecord || !viewerId || meetingsQuery.isPending) return null;
    const withMinutes = new Set(
      (meetingsQuery.data ?? []).flatMap((m) =>
        m.event_id ? [m.event_id] : [],
      ),
    );
    return liveMeetingFor(
      asArray<LiveMeetingEvent>(eventsQuery.data),
      viewerId,
      withMinutes,
      new Set(dismissed),
      now,
    );
  }, [
    canRecord,
    viewerId,
    eventsQuery.data,
    meetingsQuery.data,
    meetingsQuery.isPending,
    dismissed,
    now,
  ]);

  function dismiss() {
    if (!live) return;
    const next = [...dismissed, live.id];
    setDismissed(next);
    writeDismissed(next);
  }

  // The same start the event's Minutes row makes. Minutes someone else
  // started meanwhile take the card away for this event.
  const { startFor, isPending: starting } = useStartMinutesFor(() => {
    void meetingsQuery.refetch();
    dismiss();
  });

  if (!live) return null;

  const startsAt = new Date(live.start_time);
  const when =
    startsAt.getTime() > now
      ? `Starts at ${formatDueTimeLabel(localClock(startsAt))}.`
      : `Started at ${formatDueTimeLabel(localClock(startsAt))}.`;

  return (
    <section
      aria-label="Your meeting is on"
      className="mt-3 grid shrink-0 gap-1.5 rounded-lg border border-accent-border bg-accent-subtle p-3"
    >
      <p className="truncate text-sm font-semibold text-accent-text">
        {live.name} is on
      </p>
      <p className="text-caption text-muted-foreground">
        {when} No minutes yet.
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="tinted"
          disabled={starting}
          onClick={() => void startFor(live)}
        >
          Start minutes
        </Button>
        <Button size="sm" variant="ghost" onClick={dismiss}>
          Not now
        </Button>
      </div>
    </section>
  );
}
