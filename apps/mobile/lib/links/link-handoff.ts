import { useEffect } from "react";
import { useRouter } from "expo-router";
import {
  minutesOpening,
  newFrappHandoff,
  useEvent,
  useMeeting,
  useNewFrappPreview,
  useTask,
  type MeetingMinutes,
} from "@repo/hooks";
import { asRoute } from "@/lib/href";
import { useLaunchHold } from "@/lib/launch/launch-gate";
import {
  eventPath,
  meetingMinutesPartPath,
  meetingMinutesPath,
  minutesPartPath,
  minutesPath,
} from "@/frapp/shell/places";
import type { Handoff } from "./link-arrival";

type SwitchRead = Parameters<typeof newFrappHandoff>[0];
type SubjectRead = Parameters<typeof newFrappHandoff>[1];

/**
 * Hands an arrival from outside to `handoff.path` (a `/x/...` route) once
 * the switch has answered on. `true` while the legacy screen must draw
 * nothing and act on nothing: while the switch is unread (the launch logo
 * stays up on a cold start), and while it hands off. The switch isn't
 * persisted, so on a cold start it is always unread at first: a check-in
 * code must never go before it answers ("no codes" in the new Frapp, Paul
 * 2026-12-06).
 *
 * `handoff` null (a link naming nothing the new tree opens) keeps today's
 * screen. The rule is `newFrappHandoff`'s, which web's `/check-in` reads
 * too: a read paused offline, or failed, shows today's screen rather than
 * hold it.
 *
 * The event a hand-off names is read in the active chapter as the new page
 * will read it: one in another of the member's chapters (or gone) stays on
 * today's screen, which offers the switch to that chapter (#4767). A
 * hand-off naming nothing (a day, Calendar) needs no read. A task's is
 * `useTaskLinkHandoff`.
 */
export function useLinkHandoff(
  handoff: Handoff | null,
  byLink: boolean,
): boolean {
  const { active, preview, on } = useHandoffSwitch(handoff, byLink);
  const subject = handoff?.subject ?? null;
  const eventId = on && subject && "event" in subject ? subject.event : "";
  const event = useEvent(eventId);
  return useHandOff(handoff, active, preview, eventId ? event : undefined);
}

/**
 * `useLinkHandoff` for a route that names a task (`task-details`, Activity):
 * the task is read in the active chapter before the hand-off, as an event is.
 */
export function useTaskLinkHandoff(
  handoff: Handoff | null,
  byLink: boolean,
): boolean {
  const { active, preview, on } = useHandoffSwitch(handoff, byLink);
  const subject = handoff?.subject ?? null;
  const taskId = on && subject && "task" in subject ? subject.task : "";
  const task = useTask(taskId);
  return useHandOff(handoff, active, preview, taskId ? task : undefined);
}

/** Today's two minutes screens an arrival hands off (3B12, #7290). */
export type MinutesArrivalScreen = "minutes" | "transcript";

/**
 * Where minutes an arrival names open in the new tree, once read (3B12,
 * #7290), by the rule every press on minutes reads (`minutesOpening`):
 * posted minutes on their meeting's screen, the transcript on its own
 * screen over it (`/x/minutes-part`, 3B4), a draft in the one-page editor
 * (3B6), whose recording's transcript is there too, and posted minutes
 * with no event on their own screen (#7809). Minutes not read answer
 * `null` and keep today's screen.
 */
export function minutesHandoff(
  meetingId: string,
  screen: MinutesArrivalScreen,
  meeting: Pick<MeetingMinutes, "event_id" | "status">,
): Handoff | null {
  const opening = minutesOpening(meetingId, meeting);
  switch (opening.kind) {
    case "editor":
      return { path: minutesPath(meetingId), subject: null };
    case "event":
      return {
        path:
          screen === "transcript"
            ? minutesPartPath(opening.eventId, "transcript")
            : eventPath(opening.eventId),
        subject: { event: opening.eventId },
      };
    case "meeting":
      return {
        path:
          screen === "transcript"
            ? meetingMinutesPartPath(meetingId, "transcript")
            : meetingMinutesPath(meetingId),
        subject: null,
      };
    case "today":
      return null;
  }
}

/**
 * `useLinkHandoff` for today's minutes screens (`minutes-details`,
 * `minutes-transcript`): a push ("Minutes posted", the minutes' reminders)
 * or a link names the minutes, not their meeting, so the minutes are read
 * in the active chapter first, and where they open is worked out from them
 * (`minutesHandoff`). Minutes that are gone or in another chapter keep
 * today's screen, as an event's link does.
 */
export function useMinutesLinkHandoff(
  meetingId: string | null,
  screen: MinutesArrivalScreen,
  byLink: boolean,
): boolean {
  // The path is known once the minutes are read; until then the hand-off
  // waits on them as an event's waits on the event.
  const waiting: Handoff | null = meetingId
    ? { path: "", subject: null }
    : null;
  const { active, preview, on } = useHandoffSwitch(waiting, byLink);
  const meeting = useMeeting(on ? meetingId : null);
  const read = meeting.data;
  const handoff =
    read && meetingId ? minutesHandoff(meetingId, screen, read) : waiting;
  return useHandOff(
    handoff,
    active && (read === undefined || handoff !== null),
    preview,
    on ? meeting : undefined,
  );
}

/** The switch, read only for an arrival that has somewhere to go. */
function useHandoffSwitch(handoff: Handoff | null, byLink: boolean) {
  const active = byLink && handoff !== null;
  const preview = useNewFrappPreview({ enabled: active });
  return { active, preview, on: active && preview.data?.on === true };
}

/** Holds, shows or hands off, by the switch and the subject's read. */
function useHandOff(
  handoff: Handoff | null,
  active: boolean,
  preview: SwitchRead,
  read: SubjectRead,
): boolean {
  const router = useRouter();
  const path = handoff?.path ?? null;
  const state = active ? newFrappHandoff(preview, read) : "show";
  useLaunchHold(state === "hold");
  useEffect(() => {
    if (state === "handoff" && path) router.replace(asRoute(path));
  }, [state, path, router]);
  return state !== "show";
}
