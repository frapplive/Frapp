/**
 * `data.target` → an in-app route, for a tapped notification.
 *
 * Every push carries a `target` naming a screen and its parameters
 * (`spec/behavior/notifications.md` § Deep Linking), and `NotificationService`
 * additionally stamps `notificationId` — the id of the in-app `notifications`
 * row it just wrote — into every payload. This module reads both. It is pure
 * and holds no React: the same resolution has to run from a cold-start read and
 * from a warm listener, and neither is a render.
 *
 * ## The screen vocabulary is the server's, not the drawer's
 *
 * The keys below are the values `apps/api` actually emits, found by grepping
 * `target: {` across its services: `chat`, `events`, `tasks`, `billing`,
 * `points`, `service`, `members`, `ai_suggestions`, `activity`, `rush`,
 * `rush_settings`, `bid_vote`, `chat_reports`, `council_link`,
 * `council_chapters`, `roles`.
 * `lib/more/notifications.ts` maps a
 * deliberately *wider* set to display labels, because a label that is merely
 * absent costs a member nothing. A route does: navigating somewhere on a guess
 * is worse than landing on the notification list, so anything unrecognized
 * falls through to `/notifications`, which can always render the row.
 *
 * Four emitted screens have no screen of the old app: `chat_reports`, the
 * officer report queue (`ChatReportService`'s new-report notification), a
 * council's link on either side (#8916, `COUNCIL_NOTICE_SCREENS`), and
 * `rush_settings`, the sign-ups card's channel to pick again (#8526). Each
 * takes the fallback above rather than a guess, and carries its screen there
 * (`?screen=chat_reports`), so the tap opens Settings' report queue
 * (3F10, #7452; the flip map's `/notifications`, `frapp/flip-map.ts`).
 *
 * ## Where the paths and parameter names come from
 *
 * A screen the web addresses too (a channel, an event, a prospect, a task's
 * review or its request for more time) takes its phone pathname and parameter
 * name from `@repo/validation`'s `WEB_ADDRESSES`, the table a web link tapped
 * on the phone is opened from (#6191), so a rename there moves both doors at
 * once. `where-they-land.spec.tsx` opens every push's path with expo-router's
 * own reading of the route files, and holds each screen to reading what the
 * path carries. `lib/links/web-address-link.spec.ts` checks every one of the
 * table's phone pathnames against the route files.
 * A thread push (`threadTarget`) still spells `/chat-thread` and its
 * parameters out, as the link reader's thread does.
 *
 * The rest have no web address with a phone screen behind it (`/points`,
 * `/task-details`, …), so they stay literals here, written as
 * `pathname: "…"`: `lib/routes.spec.ts` checks route strings against the
 * file tree by matching double-quoted literals at five syntactic sites, and
 * `pathname: "…"` is one of them. Writing `points: "/points"` would compile,
 * ship, and be invisible to that guard, so the shape is load-bearing; do not
 * "simplify" it to bare values.
 */
import type { Href } from "expo-router";
import {
  COUNCIL_NOTICE_SCREENS,
  RUSH_BOUNTIES_VIEW,
  RUSH_SETTINGS_NOTIFICATION_SCREEN,
  WEB_ADDRESS_PARAMS,
  isJoinRequestNotice,
  phoneAddressFor,
} from "@repo/validation";
import { asRoute, openHref } from "../href";
import { isRecord, str } from "../more/narrow";

export interface NotificationTarget {
  pathname: string;
  params?: Record<string, string>;
  /**
   * A screen that must sit under this one on the stack, opened first. Only a
   * message thread (#3785) has one: its channel. The thread screen only
   * listens on the channel's realtime topic and never attaches it
   * (`components/chat/message-thread-screen.tsx`, `realtime-resilience`
   * rules 1 and 2), so a thread opened with nothing under it would get no live
   * replies or typing, and its back would skip the channel (#4054).
   */
  under?: NotificationTarget;
}

/**
 * The phone screen a web page's parameter opens, read from `WEB_ADDRESSES`
 * through the same resolver a tapped web link goes through: its pathname, and
 * the name that screen reads the parameter as. `alongside` names the other
 * parameters the address carries with it, which pick the screen too.
 *
 * Throws when the table has no such screen, so the drift fails this module's
 * spec at import rather than sending a member to a screen that can't load.
 */
function addressedScreen(
  webPath: string,
  webParam: string,
  ...alongside: string[]
): { pathname: string; as: string } {
  // Each value is its own web name, so the phone name it lands under is the
  // key holding it.
  const screen = phoneAddressFor(
    webPath,
    new URLSearchParams([webParam, ...alongside].map((name) => [name, name])),
  );
  const as = screen
    ? Object.keys(screen.params).find((key) => screen.params[key] === webParam)
    : undefined;
  if (!screen || !as) {
    throw new Error(
      `WEB_ADDRESSES opens no phone screen for ${webPath}?${webParam}=`,
    );
  }
  return { pathname: screen.pathname, as };
}

const WEB = WEB_ADDRESS_PARAMS;

/**
 * One row per screen the API emits.
 *
 * `param` is the key to read off the payload's `target`, in the server's
 * vocabulary; `as` is what the destination route expects, when the two
 * differ. s07 reads an `id` param (`spec/ui/mobile/screens.md`), while the
 * payload spells it `eventId`.
 */
const ROUTES: Record<
  string,
  NotificationTarget & { param?: string; as?: string }
> = {
  chat: { ...addressedScreen("/chat", WEB.chat.channel), param: "channelId" },
  events: {
    ...addressedScreen("/events", WEB.events.event),
    param: "eventId",
  },
  // The Tasks screen folded into Activity (#5948).
  tasks: { pathname: "/activity" },
  // "Points awarded" and "deducted" open the member's own points (#5950;
  // the task board until then, when the phone had no points screen).
  points: { pathname: "/points" },
  service: { pathname: "/service-hours" },
  members: { pathname: "/directory" },
  // Tasks suggested from posted minutes (#4313): the officer's list.
  ai_suggestions: { pathname: "/suggested-tasks" },
  // The weekly recap push (#4985): Activity, where the "Last week" card is.
  activity: { pathname: "/activity" },
  // A recruitment follow-up or stale alert (#5934): the prospect's screen.
  // A new interest-form submission (#5977): that prospect's screen.
  rush: {
    ...addressedScreen("/rush", WEB.rush.prospect),
    param: "candidateId",
  },
  // The chapter's vote on bids (#7674): the vote's screen.
  bid_vote: { ...addressedScreen("/rush", WEB.rush.vote), param: "voteId" },
  // Frapp answered or built a suggestion (#8869): that suggestion's screen.
  suggestions: {
    ...addressedScreen("/suggestions", WEB.suggestions.suggestion),
    param: "suggestionId",
  },
  // Word to whoever just got a role that keeps an email (#6598): its page.
  roles: { pathname: "/role", param: "roleId" },
};

/**
 * The name a channel reads the message to open at (#4977), as a web link to
 * one message in a channel hands it over.
 */
const CHAT_FOCUS = addressedScreen("/chat", WEB.chat.message, WEB.chat.channel);

/** A first message from an officer who had to ask, which is no channel yet. */
const REQUEST = addressedScreen("/messages", WEB.messages.request);

/** A task's review, and its request for more time, both in Activity. */
const TASK_REVIEW = addressedScreen("/activity", WEB.activity.review);
const TASK_EXTENSION = addressedScreen("/activity", WEB.activity.extension);

/**
 * Where a "minutes posted" push opens (#4312). It is an `events` target that
 * also names the minutes (`meetingId`), and the member tapped it to read
 * them, not to see the event.
 */
const MINUTES: NotificationTarget = { pathname: "/minutes-details" };

/**
 * Where a task push opens. "Submitted a task" (`view: "review"`) opens the
 * review: Activity (`/activity?review=`), which pushes the task's screen
 * with Confirm and Send back over it (#5513), since
 * the Tasks screen listed only the viewer's own tasks. Every other task push
 * pushes the task's own screen (#5492) over wherever the member is, so Back
 * returns them there; it went through the Tasks screen (`/tasks?task=`) until
 * that folded into Activity (#5948), and a tab would pop the member's place
 * away. The reader's own (assigned, confirmed, sent back, overdue), or one
 * they assigned (Overdue also reaches the assigner). A task the reader can't
 * read says so on its screen. "Asks for more time" (`view: "extension"`,
 * #6096) opens the request in Activity (`/activity?extension=`), where the
 * officer approves or declines it.
 */
function taskTarget(taskId: string, view: string | null): NotificationTarget {
  if (view === "review") {
    return {
      pathname: TASK_REVIEW.pathname,
      params: { [TASK_REVIEW.as]: taskId },
    };
  }
  // "Sam asks for more time" (#6096): the request, decided in Activity.
  if (view === "extension") {
    return {
      pathname: TASK_EXTENSION.pathname,
      params: { [TASK_EXTENSION.as]: taskId },
    };
  }
  return { pathname: "/task-details", params: { id: taskId } };
}

/** Settings › Plan and billing, for a plan's notice (#8877). */
const BILLING: NotificationTarget = {
  pathname: "/settings-page",
  params: { page: "billing" },
};

/** Your own Profile, which says your roles (#6598). */
const PROFILE: NotificationTarget = { pathname: "/profile" };

/** Your Hours on Study, which the flip map opens on your Profile. */
const STUDY: NotificationTarget = { pathname: "/study" };

/**
 * Hours a member logged, for whoever approves them: the flip map opens Waiting
 * for review. Without `view`, Activity's push is the weekly recap's.
 */
const HOURS_TO_REVIEW: NotificationTarget = {
  pathname: "/activity",
  params: { view: "hours" },
};

/**
 * Where an unrecognized or malformed target lands. Always renderable.
 *
 * Exported because callers legitimately need to ask "did this resolve, or did
 * it fall back?" — s14 does, to avoid pushing the notification list on top of
 * itself. Comparing against a bare `"/notifications"` literal at each call site
 * would be the same magic value written twice.
 */
export const NOTIFICATION_FALLBACK_PATHNAME = "/notifications";

const FALLBACK: NotificationTarget = {
  pathname: NOTIFICATION_FALLBACK_PATHNAME,
};

/**
 * A new report's screen (`CHAT_REPORTS_NOTIFICATION_SCREEN` in
 * `@repo/hooks`), and the param the fallback list carries it in, which the
 * flip map reads to open the report queue (`frapp/flip-map.ts`, 3F10 #7452).
 */
export const CHAT_REPORTS_SCREEN = "chat_reports";
export const FALLBACK_SCREEN_PARAM = "screen";
/**
 * The screens carried that way: the queue, a council's link (#8916), and
 * Recruitment's settings (#8526).
 */
const SCREENS_BY_NAME: ReadonlySet<string> = new Set([
  CHAT_REPORTS_SCREEN,
  COUNCIL_NOTICE_SCREENS.chapter,
  COUNCIL_NOTICE_SCREENS.council,
  RUSH_SETTINGS_NOTIFICATION_SCREEN,
]);

/**
 * The channel a chat push is about, or `null` for any other push. Reads the
 * same `target` a tap resolves (`{ screen: "chat", channelId }`).
 */
export function chatChannelIdFrom(data: unknown): string | null {
  if (!isRecord(data) || !isRecord(data.target)) return null;
  if (str(data.target, "screen") !== "chat") return null;
  return str(data.target, "channelId");
}

/**
 * Whether a chat push is about a reply inside a message thread (#3785). Its
 * target names the channel too, but the channel's read state says nothing
 * about the thread: thread replies never count toward the channel's unread.
 */
export function isThreadChatPush(data: unknown): boolean {
  return (
    isRecord(data) &&
    isRecord(data.target) &&
    str(data.target, "threadRootId") !== null
  );
}

/**
 * The focused screen's path as `openHref` may replace it, or `undefined` when
 * a tap must push instead. A message thread (#3785) is `/chat-thread` again
 * with a `threadRootId`, so by path alone a chat push tapped inside a thread
 * would replace the thread with the pushed channel, leaving the thread's own
 * channel stacked under a channel (`spec/ui/mobile/navigation.md` § Going
 * back). Over a thread the push goes on the stack, so back returns to the
 * thread, then its channel.
 */
export function replaceablePathname(
  pathname: string,
  threadRootId: string | string[] | undefined,
): string | undefined {
  const rootId = Array.isArray(threadRootId) ? threadRootId[0] : threadRootId;
  return rootId ? undefined : pathname;
}

/** The in-app `notifications` row id, so a tap can mark it read. */
export function notificationIdFrom(data: unknown): string | null {
  return isRecord(data) ? str(data, "notificationId") : null;
}

/**
 * The chapter the push's in-app row is in (#3805), or `null` for a push from a
 * server that doesn't send it. Push tokens are per user, not per chapter, so a
 * push can come from a chapter that isn't the phone's active one.
 */
export function pushChapterIdFrom(data: unknown): string | null {
  return isRecord(data) ? str(data, "chapterId") : null;
}

/**
 * The route a tap should open.
 *
 * Never returns `null`: a member who taps a notification has asked to go
 * somewhere, and the notification list is a truthful answer for a payload this
 * build does not understand. A missing required param degrades the same way —
 * `/chat-thread` with no `channelId` would render an error, so it is not
 * offered.
 */
export function resolveNotificationTarget(
  data: unknown,
  chatMessageId: string | null = null,
): NotificationTarget {
  if (!isRecord(data)) return FALLBACK;

  const target = data.target;
  if (!isRecord(target)) return FALLBACK;

  const screen = str(target, "screen");
  const meetingId = screen === "events" ? str(target, "meetingId") : null;
  if (meetingId) return { ...MINUTES, params: { id: meetingId } };
  const taskId = screen === "tasks" ? str(target, "taskId") : null;
  if (taskId) return taskTarget(taskId, str(target, "view"));
  // "Sam asked to join" (a council, #8757): the Directory's members, which who
  // asked is over (`directoryPath("actives")`).
  if (isJoinRequestNotice(target)) {
    return {
      pathname: ROUTES.members!.pathname,
      params: { list: "actives" },
    };
  }
  // Suggested tasks from one meeting's minutes (#7811): the push names
  // them (`sourceType`, `sourceId`), so the list opens on those minutes'
  // suggestions, and the new Frapp on the minutes themselves.
  if (
    screen === "ai_suggestions" &&
    str(target, "sourceType") === "meeting" &&
    str(target, "sourceId")
  ) {
    return {
      pathname: ROUTES.ai_suggestions!.pathname,
      params: { meetingId: str(target, "sourceId")! },
    };
  }
  if (screen && SCREENS_BY_NAME.has(screen)) {
    return { ...FALLBACK, params: { [FALLBACK_SCREEN_PARAM]: screen } };
  }
  if (screen === "billing") return BILLING;
  // A role they have now, sent without its page to whoever can't open that.
  if (screen === "roles" && !str(target, "roleId")) return PROFILE;
  // What study hours you owe opens your Hours on Study (#8758); the rest of
  // `service` is about hours you logged.
  if (screen === "service" && str(target, "view") === "study") return STUDY;
  if (screen === "activity" && str(target, "view") === "hours") {
    return HOURS_TO_REVIEW;
  }
  const requestId = screen === "chat" ? str(target, "requestId") : null;
  if (requestId) {
    return { pathname: REQUEST.pathname, params: { [REQUEST.as]: requestId } };
  }
  // A bounty claim confirmed or sent back (#9507): Recruitment's board.
  if (screen === "rush" && str(target, "view") === RUSH_BOUNTIES_VIEW) {
    return { pathname: "/recruitment", params: { view: RUSH_BOUNTIES_VIEW } };
  }
  const route = screen ? ROUTES[screen] : undefined;
  if (!route) return FALLBACK;

  if (!route.param) return { pathname: route.pathname };

  const value = str(target, route.param);
  if (!value) return FALLBACK;

  const resolved: NotificationTarget = {
    pathname: route.pathname,
    params: { [route.as ?? route.param]: value },
  };

  // A chat push or row that quotes one message opens chat at it, as Slack and
  // Discord open a mention or reply (#4977; a reminder since #4957). The push
  // carries the message as `messageId` (§ Deep Linking); the in-app row as its
  // `chat_message_id`, which the inbox passes in. A bundle quotes none and
  // opens the conversation at its newest messages.
  const focusMessageId =
    screen === "chat" ? (str(data, "messageId") ?? chatMessageId) : null;

  // A thread reply's push names its root too (`spec/behavior/chat/README.md`
  // § Message threads → Notifications). The thread is the channel's route
  // pushed again with the root, over the channel (#4054).
  const threadRootId = screen === "chat" ? str(target, "threadRootId") : null;
  if (!threadRootId) {
    return focusMessageId
      ? {
          ...resolved,
          params: { ...resolved.params, [CHAT_FOCUS.as]: focusMessageId },
        }
      : resolved;
  }
  return threadTarget(value, threadRootId, focusMessageId);
}

/**
 * A message thread (#3785): the channel's route pushed again with the root,
 * over the channel, never alone. The thread screen only listens on its
 * channel's realtime topic and never attaches it, so with nothing under it
 * it would get no live replies or typing, and its back would skip the
 * channel (#4054). One rule for a push and a link (`lib/links`).
 */
export function threadTarget(
  channelId: string,
  threadRootId: string,
  focusMessageId: string | null = null,
): NotificationTarget {
  return {
    pathname: "/chat-thread",
    params: focusMessageId
      ? { channelId, threadRootId, focusMessageId }
      : { channelId, threadRootId },
    under: { pathname: "/chat-thread", params: { channelId } },
  };
}

/** The chat a tap opens, and the message it was for (a bundle names none). */
export interface TappedChat {
  channelId: string;
  /** The thread it opens over the channel, for a reply inside one. */
  threadRootId: string | null;
  messageId: string | null;
}

/** The conversation a tap is waiting on, or `null` for any other target. */
export function tappedChat(target: NotificationTarget): TappedChat | null {
  const channelId = target.params?.channelId;
  if (target.pathname !== "/chat-thread" || !channelId) return null;
  return {
    channelId,
    threadRootId: target.params?.threadRootId ?? null,
    messageId: target.params?.[CHAT_FOCUS.as] ?? null,
  };
}

/** The slice of expo-router's router `openNotificationTarget` calls. */
type NotificationRouter = Parameters<typeof openHref>[0];

/**
 * Opens a resolved target, the screen it needs under it first.
 *
 * The screen under goes through `openHref`, so a thread push tapped while a
 * channel is open replaces that channel as a channel push would, and the
 * thread is then pushed over it. The thread itself is always pushed: its path
 * is a channel's, so `openHref` would otherwise replace the channel it was just
 * stacked on. Both calls run in one tick: expo-router queues them
 * (`routingQueue`) and dispatches each against the root state the one before
 * it left.
 */
export function openNotificationTarget(
  router: NotificationRouter,
  target: NotificationTarget,
  currentPathname?: string,
): void {
  const href: Href = asRoute(notificationHref(target));
  if (!target.under) {
    openHref(router, href, currentPathname);
    return;
  }
  openHref(router, asRoute(notificationHref(target.under)), currentPathname);
  router.push(href);
}

/**
 * A target as a path `asRoute()` can take.
 *
 * The object form (`router.push({ pathname, params })`) is how the rest of the
 * app navigates with a param, but it cannot be used here: its `pathname` field
 * wants a bare `string`, while `asRoute` — the sanctioned escape hatch for a
 * path the type-checker cannot see (`spec/ui/mobile/navigation.md`) — returns
 * `Href`, which is `string | HrefObject`. Passing the raw runtime string
 * instead would compile in CI, where typed routes are absent and `Href` widens
 * to `string`, and fail on a developer's machine where they are generated.
 *
 * Query params reach a screen as route params identically, so this form is
 * equivalent for the caller and typed for the compiler.
 */
export function notificationHref(target: NotificationTarget): string {
  if (!target.params) return target.pathname;
  const query = Object.entries(target.params)
    .map(
      ([key, value]) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(value)}`,
    )
    .join("&");
  return `${target.pathname}?${query}`;
}
