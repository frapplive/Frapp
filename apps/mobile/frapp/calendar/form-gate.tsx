import { useEffect, type ReactNode } from "react";
import { useRouter } from "expo-router";
import { useMyPermissions } from "@repo/hooks";
import { asRoute } from "@/lib/href";

/**
 * New event, New task and an event's Edit open only for who may save them,
 * as their buttons are drawn and as web's `/events` opens them (3A9,
 * #7008): a link or a stale push from anyone else goes to `fallback` (the
 * event's screen, or Calendar) instead of a form whose save is refused.
 * Nothing is drawn while the grants, or what else `allowed` waits on, load.
 */
export function FormGate({
  allowed,
  fallback,
  children,
}: {
  /**
   * Whether the viewer may save it; `undefined` while that still waits on
   * a read (an event's Edit asks who made the event).
   */
  allowed: (permissions: readonly string[]) => boolean | undefined;
  fallback: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const answer = permissions === undefined ? undefined : allowed(permissions);
  const verdict = answer === undefined ? "loading" : answer ? "yes" : "no";
  useEffect(() => {
    if (verdict === "no") router.replace(asRoute(fallback));
  }, [verdict, fallback, router]);
  return verdict === "yes" ? <>{children}</> : null;
}
