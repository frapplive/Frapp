import { isNewFrappPath } from "@/components/new-frapp-row";
import { PHONE_FLIP_MAP } from "@/frapp/flip-map";
import {
  channelPath,
  isTabPath,
  prospectPath,
  threadPath,
} from "@/frapp/shell/places";
import { asRoute } from "../href";
import type { NotificationTarget } from "./targets";

/**
 * Where a tapped push opens in the new Frapp (#8023), for an account on the
 * new look: the new screen's path, and for a thread its channel under it.
 */
export interface NewFrappTarget {
  path: string;
  under?: string;
}

const param = (target: NotificationTarget, name: string): string | null =>
  target.params?.[name] || null;

/**
 * The pushes whose screen takes no parameter open where the flip will send
 * today's route (`PHONE_FLIP_MAP`, whose spec holds each target to a screen
 * of the new tree), so the two can't drift apart.
 */
const FLIPPED_PUSH_ROUTES: readonly string[] = [
  "/points",
  "/service-hours",
  "/you",
  "/directory",
  "/suggested-tasks",
];

function flippedPath(pathname: string): string | null {
  if (!FLIPPED_PUSH_ROUTES.includes(pathname)) return null;
  const entry = PHONE_FLIP_MAP[pathname];
  return entry?.kind === "opens" ? entry.to : null;
}

/**
 * Today's screen a push resolved to (`resolveNotificationTarget`), as the
 * new Frapp's screen that does the same job, or `null` to keep today's.
 *
 * `null` is kept for two kinds of target:
 * - the routes that already hand an arrival to the new Frapp themselves
 *   (`HANDED_OFF_PATHNAMES` in `lib/links/link-arrival.ts`: an event, a task
 *   and its review, minutes, Activity, settings, a new report's list), which
 *   the push runtime marks (`markTargetArrival`) so they hand off as before;
 * - the bare notification list, which the runtime never opens from a tap.
 *
 * Every other push the API sends has a new screen: a channel at its message,
 * a thread over its channel, points and service hours on Profile, You's
 * billing notice on the Profile tab, the Directory, a prospect, and the
 * officer's suggested tasks on Calendar's Tasks (the new Frapp has no list of
 * suggested tasks of its own yet, #7811); those without a parameter where
 * the flip map sends them. A target missing what its screen needs keeps
 * today's, which says so.
 */
export function newFrappTargetOf(
  target: NotificationTarget,
): NewFrappTarget | null {
  switch (target.pathname) {
    case "/chat-thread": {
      const channelId = param(target, "channelId");
      if (!channelId) return null;
      const rootId = param(target, "threadRootId");
      if (rootId) {
        return {
          path: threadPath(channelId, rootId),
          under: channelPath(channelId),
        };
      }
      return {
        path: channelPath(
          channelId,
          param(target, "focusMessageId") ?? undefined,
        ),
      };
    }
    case "/rush-prospect": {
      const candidateId = param(target, "candidateId");
      return candidateId ? { path: prospectPath(candidateId) } : null;
    }
    default: {
      const path = flippedPath(target.pathname);
      return path ? { path } : null;
    }
  }
}

/** The slice of expo-router's router `openNewFrappTarget` calls. */
type NewFrappRouter = {
  push: (href: ReturnType<typeof asRoute>) => void;
  replace: (href: ReturnType<typeof asRoute>) => void;
  dismissTo: (href: ReturnType<typeof asRoute>) => void;
};

/**
 * Opens a new Frapp target the way the shell opens a path (`useShellNav`):
 * from inside the new Frapp, a tab is gone down to and the screen in front
 * replaced when it is the same one; from today's app everything is pushed
 * over today's tabs, as You's row opens the new Frapp, and the new stack
 * keeps its own tabs under it (`unstable_settings` in its layout), so back
 * lands on the new Chat. A thread's channel opens first, then the thread
 * is pushed over it, both in one tick (`openNotificationTarget`).
 */
export function openNewFrappTarget(
  router: NewFrappRouter,
  target: NewFrappTarget,
  currentPathname?: string,
): void {
  const inside =
    currentPathname !== undefined && isNewFrappPath(currentPathname);
  const open = (path: string) => {
    const href = asRoute(path);
    if (inside && isTabPath(path)) router.dismissTo(href);
    else if (inside && path.split("?")[0] === currentPathname)
      router.replace(href);
    else router.push(href);
  };
  if (!target.under) {
    open(target.path);
    return;
  }
  open(target.under);
  router.push(asRoute(target.path));
}
