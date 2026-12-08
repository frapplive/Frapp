import { useEffect } from "react";
import { useRouter } from "expo-router";
import { useNewFrappPreview } from "@repo/hooks";
import { asRoute } from "@/lib/href";
import { useLaunchHold } from "@/lib/launch/launch-gate";
import { linkHandoffState } from "./link-arrival";

/**
 * Hands an arrival from outside to `path` (a `/x/...` route) once the
 * switch has answered on. `true` while the legacy screen must draw nothing
 * and act on nothing: while the switch is unread (the launch logo stays up
 * on a cold start), and while it hands off. The switch isn't persisted, so
 * on a cold start it is always unread at first: a check-in code must never
 * go before it answers ("no codes" in the new Frapp, Paul 2026-12-06).
 *
 * `path` null (a link naming no event) keeps today's screen.
 */
export function useLinkHandoff(path: string | null, byLink: boolean): boolean {
  const router = useRouter();
  const active = byLink && path !== null;
  const preview = useNewFrappPreview({ enabled: active });
  const state = linkHandoffState(active, preview);
  useLaunchHold(state === "hold");
  useEffect(() => {
    if (state === "handoff" && path) router.replace(asRoute(path));
  }, [state, path, router]);
  return state !== "show";
}
