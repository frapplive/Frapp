import { useEffect } from "react";
import { useRouter } from "expo-router";
import {
  newFrappHandoff,
  useEvent,
  useNewFrappPreview,
  useTask,
} from "@repo/hooks";
import { asRoute } from "@/lib/href";
import { useLaunchHold } from "@/lib/launch/launch-gate";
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
