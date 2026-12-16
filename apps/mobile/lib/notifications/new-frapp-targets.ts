import type { MeetingMinutes } from "@repo/hooks";
import {
  CHAT_LINK_CHANNEL_PARAM,
  CHAT_LINK_MESSAGE_PARAM,
} from "@repo/validation";
import {
  OLD_PHONE_SETTINGS_ROUTES,
  type OldPhoneSettingsRoute,
} from "@repo/hooks/settings-old-links";
import { isNewFrappPath } from "@/components/new-frapp-row";
import { PHONE_FLIP_MAP } from "@/frapp/flip-map";
import {
  albumPath,
  channelPath,
  isTabPath,
  memberPath,
  prospectPath,
  threadPath,
} from "@/frapp/shell/places";
import {
  activityHandoff,
  calendarDayHandoff,
  documentsHandoff,
  eventHandoff,
  eventsHandoff,
  postingHandoff,
  taskHandoff,
} from "@/lib/links/link-arrival";
import { minutesHandoff } from "@/lib/links/link-handoff";
import {
  notificationsHandoff,
  settingsHandoff,
} from "@/lib/links/settings-handoff";
import { asRoute } from "../href";
import type { NotificationTarget } from "./targets";

/**
 * Where a tapped push or a link from outside opens in the new Frapp (#8023,
 * #8046), for an account on the new look: the new screen's path, and for a
 * thread its channel under it.
 */
export interface NewFrappTarget {
  path: string;
  under?: string;
}

const param = (target: NotificationTarget, name: string): string | null =>
  target.params?.[name] || null;

/**
 * Today's screens that take no parameter the new one needs open where the
 * flip will send today's route (`PHONE_FLIP_MAP`, whose spec holds each
 * target to a screen of the new tree), so the two can't drift apart. A
 * parameter the new screen has no use for is dropped (Directory's `sort`:
 * the new Directory has no sort); one it needs gets its own case below.
 */
const FLIPPED_ROUTES: readonly string[] = [
  "/points",
  "/service-hours",
  "/study",
  "/you",
  "/directory",
  "/invite",
  "/messages",
  "/photos",
  "/rush",
  "/search",
  "/whats-new",
  "/suggested-tasks",
];

function flippedPath(pathname: string): string | null {
  if (!FLIPPED_ROUTES.includes(pathname)) return null;
  const entry = PHONE_FLIP_MAP[pathname];
  return entry?.kind === "opens" ? entry.to : null;
}

/** Today's list of suggested tasks, which the suggestions push opens. */
const SUGGESTED_TASKS = "/suggested-tasks";

/** Today's two minutes screens, and which part each opens. */
const MINUTES_SCREENS: Readonly<Record<string, "minutes" | "transcript">> = {
  "/minutes-details": "minutes",
  "/minutes-transcript": "transcript",
};

/**
 * The minutes a target names, when it opens one of today's minutes screens
 * or the suggestions push names the minutes its tasks came from (#7811):
 * where they open in the new Frapp follows the minutes themselves (a draft
 * in the editor, posted minutes on their meeting), so they are read first
 * (`usePushRuntime`). The recorder's own `record=1` stays on today's screen,
 * which draws the recorder.
 */
export function minutesIdOf(target: NotificationTarget): string | null {
  // The suggestions push names the minutes its tasks came from (#7811).
  if (target.pathname === SUGGESTED_TASKS) return param(target, "meetingId");
  if (!MINUTES_SCREENS[target.pathname]) return null;
  if (param(target, "record") === "1") return null;
  return param(target, "id");
}

const one = (path: string | null | undefined): NewFrappTarget | null =>
  path ? { path } : null;

/**
 * Today's screen a push or a link resolved to (`resolveNotificationTarget`,
 * `systemPathForWebLink`), as the new Frapp's screen that does the same job,
 * or `null` to keep today's.
 *
 * Every push the API sends has a new screen, opened straight, with no stop
 * on today's screen first (#8046: a "Minutes drafted" tap landed on today's
 * minutes screen and stayed there): a channel at its message, a thread over
 * its channel, an event, a task, its review or its request for more time,
 * Activity's jobs on Calendar's Tasks, minutes where `minutesHandoff` opens
 * them (`minutes`, read first: without them this answers `null`), a new
 * report's queue in Settings, points and service hours on Profile, You's
 * billing notice on the Profile tab, the Directory, a prospect, and the
 * officer's suggested tasks on their minutes, or on Calendar's Tasks for
 * last year's (#7811). The rules are the
 * hand-offs' own (`link-arrival.ts`, `link-handoff.ts`,
 * `settings-handoff.tsx`), so a route's push and its link open alike.
 *
 * `null` is left for a target missing what its screen needs, the bare
 * notification list (the runtime never opens it from a tap), and today's
 * check-in screens, whose codes keep their own hand-off.
 */
export function newFrappTargetOf(
  target: NotificationTarget,
  minutes?: Pick<MeetingMinutes, "event_id" | "status">,
): NewFrappTarget | null {
  const params = target.params ?? {};
  const minutesScreen = MINUTES_SCREENS[target.pathname];
  if (minutesScreen) {
    const meetingId = minutesIdOf(target);
    if (!meetingId || !minutes) return null;
    return one(minutesHandoff(meetingId, minutesScreen, minutes)?.path);
  }
  // The suggestions push (#7811): suggested tasks from minutes open those
  // minutes where `minutesHandoff` places them (their event's card, or
  // their own screen with no event); any other, last year's among them,
  // Calendar's Tasks, where Suggested and This time last year are listed.
  if (target.pathname === SUGGESTED_TASKS) {
    const meetingId = minutesIdOf(target);
    const onMinutes =
      meetingId && minutes
        ? minutesHandoff(meetingId, "minutes", minutes)?.path
        : null;
    return one(onMinutes ?? flippedPath(target.pathname));
  }
  if (
    (OLD_PHONE_SETTINGS_ROUTES as readonly string[]).includes(target.pathname)
  ) {
    return one(
      settingsHandoff(target.pathname as OldPhoneSettingsRoute, params)?.path,
    );
  }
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
    // The app's own chat link (`frapp://chat?channel=…&message=…`).
    case "/chat": {
      const channelId = param(target, CHAT_LINK_CHANNEL_PARAM);
      if (!channelId) return null;
      return {
        path: channelPath(
          channelId,
          param(target, CHAT_LINK_MESSAGE_PARAM) ?? undefined,
        ),
      };
    }
    case "/event-details":
      return one(
        eventHandoff(param(target, "id"), {
          excuse: param(target, "excuse") === "1",
        })?.path,
      );
    case "/task-details":
      return one(
        (
          postingHandoff(param(target, "posting")) ??
          taskHandoff(param(target, "id"))
        )?.path,
      );
    // Today's `/tasks` passes its link on to Activity (`?task=` among it).
    case "/activity":
    case "/tasks":
      return one(activityHandoff(params).path);
    case "/events":
      return one(eventsHandoff(param(target, "view")).path);
    case "/calendar-day":
      return one(calendarDayHandoff(param(target, "day")).path);
    case "/documents":
      return one(documentsHandoff(param(target, "type")).path);
    case "/notifications":
      return one(notificationsHandoff(params)?.path);
    case "/rush-prospect": {
      const candidateId = param(target, "candidateId");
      return candidateId ? { path: prospectPath(candidateId) } : null;
    }
    case "/member": {
      const userId = param(target, "userId");
      return userId ? { path: memberPath(userId) } : null;
    }
    case "/photo-album": {
      const albumId = param(target, "id");
      return albumId ? { path: albumPath(albumId) } : null;
    }
    default:
      return one(flippedPath(target.pathname));
  }
}

const CHANNEL_PATHNAME = "/x/channel";

/** The slice of expo-router's router `openNewFrappTarget` calls. */
type NewFrappRouter = {
  push: (href: ReturnType<typeof asRoute>) => void;
  replace: (href: ReturnType<typeof asRoute>) => void;
  dismissTo: (href: ReturnType<typeof asRoute>) => void;
};

/**
 * Opens a new Frapp target the way the shell opens a path (`useShellNav`):
 * from inside the new Frapp, a tab is gone down to and a channel in front
 * swapped for the tapped one (a record's screen, a task over a task, is
 * pushed, so Back returns to the one the member was on); from today's app
 * everything is pushed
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
    else if (
      inside &&
      currentPathname === CHANNEL_PATHNAME &&
      path.split("?")[0] === CHANNEL_PATHNAME
    )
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
