import { useEffect } from "react";
import { useRouter } from "expo-router";
import { newFrappHandoff, useEvent, useNewFrappPreview } from "@repo/hooks";
import { asRoute } from "@/lib/href";
import { useLaunchHold } from "@/lib/launch/launch-gate";

/**
 * Hands an arrival from outside to `path` (a `/x/...` route) once the
 * switch has answered on. `true` while the legacy screen must draw nothing
 * and act on nothing: while the switch is unread (the launch logo stays up
 * on a cold start), and while it hands off. The switch isn't persisted, so
 * on a cold start it is always unread at first: a check-in code must never
 * go before it answers ("no codes" in the new Frapp, Paul 2026-12-06).
 *
 * `path` null (a link naming no event) keeps today's screen. The rule is
 * `newFrappHandoff`'s, which web's `/check-in` reads too: a read paused
 * offline, or failed, shows today's screen rather than hold it.
 */
export function useLinkHandoff(
  path: string | null,
  eventId: string | null,
  byLink: boolean,
): boolean {
  const router = useRouter();
  const active = byLink && path !== null;
  const preview = useNewFrappPreview({ enabled: active });
  // The event, read in the active chapter as the new page will read it: one
  // in another of the member's chapters (or gone) stays on today's screen,
  // which offers the switch to that chapter (#4767).
  const event = useEvent(active && preview.data?.on === true ? (eventId ?? "") : "");
  const state = active ? newFrappHandoff(preview, event) : "show";
  useLaunchHold(state === "hold");
  useEffect(() => {
    if (state === "handoff" && path) router.replace(asRoute(path));
  }, [state, path, router]);
  return state !== "show";
}
