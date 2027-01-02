/**
 * Binds remote push to the app: token lifecycle, foreground presentation, and
 * the navigation a tapped notification asks for.
 *
 * Web has no equivalent — `spec/behavior/notifications.md` says push delivery is
 * mobile-only by design.
 *
 * ## Why this is a hook, and why `components/app-runtime.tsx` mounts it high
 *
 * `app/_layout.tsx` is one of the eight frozen hotspot files
 * (`spec/ui/mobile/navigation.md` § Hotspot freeze), so the shape here follows
 * `lib/chat/use-chat-runtime.ts`: module singletons plus a once-per-process
 * boot, called from a hook rather than a provider.
 *
 * It is mounted at the root rather than from a screen, which is a departure
 * from how chat wires itself, for two reasons that are specific to push:
 *
 * - **Tab screens mount lazily.** A tap that deep-links straight to
 *   `/chat-thread` need never mount `(app)/(tabs)/index.tsx`, so a runtime hosted
 *   there would miss the very cold-start read it exists to perform.
 * - `(app)/(tabs)/index.tsx` is a list screen with no chat runtime of its own;
 *   the realtime manager is bound app-wide by `useChatRealtimeBinding`
 *   (`lib/chat/use-chat-runtime.ts`, #3698), beside this runtime rather than
 *   from a screen.
 *
 * Mounting above the auth gate means this starts before anyone is routed. That
 * is handled rather than avoided: a cold-start target is **held pending** until
 * the session has restored, and dropped if the member signs out first. It waits
 * on the chapter having been settled (`isChapterResolving`), never on the
 * claim having a value — see the
 * comment on the release effect, and `lib/auth-gate.ts` for why the difference
 * is the whole ballgame: a missing claim is a normal working state, not a
 * reason to hold a deep link forever (`lib/auth-gate.ts`).
 *
 * ## The token lifecycle
 *
 * The signal is `lib/auth-token.ts`'s pub/sub, not the Supabase auth event:
 * `auth-session.tsx` discards the event name, but `setAuthToken`
 * notifies, so the token held in memory *is* the sign-in /
 * sign-out edge. `useIsApiAuthenticated()` already reads it that way.
 *
 * Expo can also rotate the token while the member stays signed in. That is
 * not an auth edge, so a second subscription (`addPushTokenListener` via
 * `push.ts`) re-reads the Expo token and runs the same register path. A
 * rotation while signed out must not POST.
 *
 * Registration failure is deliberately quiet. Push is an enhancement over an
 * in-app history (s14) that renders without it, so a failed register logs and
 * waits for the next auth edge or token rotation rather than taking a toast to
 * a member who can do nothing about it.
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { AccessibilityInfo, AppState } from "react-native";
import { useGlobalSearchParams, usePathname, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  notificationDestination,
  notificationPromise,
  type NotificationDestination,
} from "@repo/hooks/notification-rows";
import {
  getRecorder,
  type NotificationPress,
  type PressedNotification,
} from "@repo/observability/identified-posthog";
import {
  useActiveChapterId,
  useDecideEventExcuse,
  useFrappClient,
  useMarkNotificationRead,
  useMeeting,
  useRegisterPushToken,
  useRemovePushToken,
} from "@repo/hooks";
import { CHAT_LINK_CHANNEL_PARAM } from "@repo/validation";
import { useAuthSession } from "../auth-session";
import { useIsApiAuthenticated } from "../use-is-api-authenticated";
import { useSelectChapter } from "../select-chapter";
import { asRoute } from "../href";
import {
  addNotificationResponseListener,
  addPushTokenListener,
  configureForegroundPresentation,
  clearLocalNotification,
  ensureAndroidChannel,
  getExpoPushToken,
  isPushAvailable,
  registerPushActionCategories,
  takeLastNotificationResponse,
} from "./push";
import {
  claimActionPress,
  EXCUSE_LEFT_CHAPTER_NOTICE,
  EXCUSE_OTHER_CHAPTER_NOTICE,
  excuseDecisionFrom,
  excuseDecisionNotice,
  type ExcuseDecisionAction,
} from "./push-actions";
import {
  switchToPushChapter,
  type PushChapterSwitch,
} from "./push-chapter-switch";
import { readTappedChat } from "@/lib/chat/tapped-chat";
import { useLaunchHold } from "@/lib/launch/launch-gate";
import {
  clearStoredPushTokenRow,
  readStoredPushTokenRow,
  writeStoredPushTokenRow,
} from "./push-registration";
import {
  deregisterStoredPushToken,
  onPushPermissionGranted,
  registerCurrentPushToken,
  sessionOwnsPushRegistration,
  shouldReportOnForeground,
  type RegisterPushTokenBody,
} from "./push-token-lifecycle";
import { clearChatShortcuts, drawsChatPushes } from "./chat-push-style";
import { readPushDeviceName } from "./push-device-name";
import { pushIsOn, readPushState } from "./push-state";

/**
 * What the phone's push switch reads, for the register body (officers'
 * Directory "Phone app" filter). `undefined` when it can't be read, so the
 * server keeps what it had rather than storing a guess.
 */
async function readNotificationsEnabled(): Promise<boolean | undefined> {
  try {
    const state = await readPushState();
    return state ? pushIsOn(state) : undefined;
  } catch {
    return undefined;
  }
}
import {
  NOTIFICATION_FALLBACK_PATHNAME,
  notificationHref,
  notificationIdFrom,
  pushChapterIdFrom,
  replaceablePathname,
  resolveNotificationTarget,
  tappedChat,
} from "./targets";
import { noteTapHeldBefore, startTapTiming } from "./tap-timing";
import type { NotificationTarget } from "./targets";
import type { PushNotificationResponse } from "./push-types";
import { openArrival } from "./open-arrival";
import { arrivalOf, minutesIdOf } from "@/frapp/flip-map";
import { moveScreenFor } from "@/frapp/shell/move-screen";
import { screensOf } from "@/frapp/shell/notification-path";
import { isLayerOpen } from "@repo/ui/phone/layer";
import { tellOpenedAgain } from "@/frapp/ui/opened-again";
import {
  HOME_PATH,
  isTabPath,
  OPENING_PARAMS,
  SHELL_PATHS,
} from "@/frapp/shell/places";
import { appAlert } from "@/lib/ask";
import {
  noteLeftApp,
  noteOpenedByNotification,
} from "@/lib/rating/rating-record";

let handlerConfigured = false;

/**
 * A tap on a push brings the app back, and the phone may say that it is back
 * before it hands over the tap: one this soon after was made outside the app.
 */
const BROUGHT_BACK_WITHIN_MS = 1_000;

/** Tells one held tap from the next, so a switch answer finds its own. */
let tapSequence = 0;

/**
 * Where a held tap's chapter switch stands (#3805).
 *
 * - `none`: no switch asked for yet (the push is from the active chapter, or
 *   names none, or the tap is waiting on another tap's switch).
 * - `switching`: the push is from another of the member's chapters, and the
 *   switch to it is out or has landed but not yet shown in a render.
 * - `landed`: the active chapter is now the push's. The tap is released on
 *   the render after this one, never on the commit that changed the chapter:
 *   `FrappProvider`'s effects (`lib/frapp-client.tsx`) run after this child's
 *   on that commit, so a receipt sent then could go out before they point
 *   `x-chapter-id` at the new chapter, and their cache clear would drop it.
 */
type ChapterSwitch = "none" | "switching" | "landed";

/**
 * The one switch a tap has out (#3805), kept until its effect has shown: no
 * tap is released, and no second switch starts, while one is out, so a newer
 * tap can't open in the chapter the phone is about to leave, and two switches
 * can't race to leave a tap waiting on a chapter that never comes.
 */
interface ChapterFlight {
  seq: number;
  chapterId: string;
  outcome: PushChapterSwitch | null;
}

/** A tapped push as the recorder follows it. */
function pressedPush(
  { notification: { request } }: PushNotificationResponse,
  target: NotificationTarget,
  was: PressedNotification["was"],
): PressedNotification {
  const { title, body, data } = request.content;
  // Minutes come first, as they do in `resolveNotificationTarget`.
  const meetingId = minutesIdOf(target);
  // No roster is read here, and a push names who joined and who only asked for
  // an invite the same way: either promises the Directory, not their card.
  const destination: NotificationDestination | null = meetingId
    ? { to: "minutes", meetingId, suggested: false }
    : notificationDestination({ title: title ?? "", body, data });
  return {
    id: request.identifier,
    was,
    ...notificationPromise({ data }, destination, screensOf),
  };
}

type Address = {
  pathname: string;
  params: Readonly<Record<string, unknown>>;
};

/**
 * Whether `path` is the screen in front, as `moveScreenFor` tells one address
 * from another. However that one was opened (`OPENING_PARAMS`), unless the path
 * asks for as much.
 */
function isInFront(path: string, front: Address): boolean {
  const [pathname = "", query] = path.split("?");
  const asked = Object.fromEntries(new URLSearchParams(query));
  const params = Object.fromEntries(
    Object.entries(front.params).filter(
      ([name]) => name in asked || !OPENING_PARAMS.has(name),
    ),
  );
  return (
    moveScreenFor([], pathname, asked).of ===
    moveScreenFor([], front.pathname, params).of
  );
}

export function usePushRuntime(): void {
  const router = useRouter();
  const queryClient = useQueryClient();
  const apiClient = useFrappClient();
  // The focused screen's path, so a tap for a channel while one is open
  // replaces it rather than stacking a second (`openArrival`). A thread
  // reply's tap opens its channel the same way, then the thread over it
  // (#4054).
  const params = useGlobalSearchParams<{
    threadRootId?: string | string[];
    /** The thread screen names its root `thread` (`threadPath`). */
    thread?: string | string[];
  }>();
  const { threadRootId, thread } = params;
  const openPathname = usePathname();
  const pathname = replaceablePathname(openPathname, threadRootId);
  const pathnameRef = useRef(pathname);
  // The open thread's root, so a tap for a reply in the thread already on
  // screen stays put rather than stacking its channel and itself again.
  const openRoot = threadRootId ?? thread;
  const openRootId = Array.isArray(openRoot) ? openRoot[0] : openRoot;
  const openRootIdRef = useRef(openRootId);
  // The whole address, for a tap that opens the one already in front.
  const addressRef = useRef<Address>({ pathname: openPathname, params });
  useLayoutEffect(() => {
    pathnameRef.current = pathname;
    openRootIdRef.current = openRootId;
    addressRef.current = { pathname: openPathname, params };
  }, [pathname, openRootId, openPathname, params]);
  /** When the app last came to the front from behind another, null while behind. */
  const inFrontSince = useRef<number | null>(
    AppState.currentState === "background" ? null : 0,
  );
  const isAuthenticated = useIsApiAuthenticated();
  const { isChapterResolving, status } = useAuthSession();
  const registerToken = useRegisterPushToken();
  const removeToken = useRemovePushToken();
  // Sent as the app opens from a tap, so it retries once through a resume-time
  // socket drop (#3747); see `markNotificationReadOnOpenMutationKey`.
  const markRead = useMarkNotificationRead({ sentOnOpen: true });

  /**
   * A tap read before the member could be sent anywhere. Held in state rather
   * than a ref so its arrival re-runs the release effect below.
   *
   * The `notificationId` rides along rather than being spent on arrival: both
   * the navigation *and* the read-receipt are authenticated actions, and a
   * `PATCH /v1/notifications/{id}/read` fired from a cold start before the
   * session is restored is just a 401. Releasing them together also means a
   * member who signs out before the app settles has neither happen, which is
   * the honest outcome — they never saw it.
   */
  const [pendingTap, setPendingTap] = useState<{
    target: NotificationTarget;
    notificationId: string | null;
    /** Approve or Decline pressed on an excuse push (#4686). */
    decision: ExcuseDecisionAction | null;
    /** The chapter the push's row is in (#3805). */
    chapterId: string | null;
    chapterSwitch: ChapterSwitch;
    seq: number;
    /** What the recorder follows it by. */
    press: NotificationPress | undefined;
  } | null>(null);
  // The held tap's `seq`, so a switch that answers after a newer tap (or a
  // sign-out) replaced it changes nothing.
  const flightRef = useRef<ChapterFlight | null>(null);
  // Re-runs the release effect when a switch answers.
  const [flightAnswers, setFlightAnswers] = useState(0);

  // A tap that launched the app opens its screen once the session is back,
  // and the launch logo stays up until it has (`lib/launch/launch-gate.ts`),
  // rather than lifting onto chat home first.
  useLaunchHold(pendingTap !== null);

  // Mutation objects are new every render; the effects below must not re-run on
  // that, only on the auth edges they actually care about.
  const registerRef = useRef(registerToken);
  const removeRef = useRef(removeToken);
  const markReadRef = useRef(markRead);
  const decideExcuse = useDecideEventExcuse();
  const decideRef = useRef(decideExcuse);
  const selectChapter = useSelectChapter();
  const selectChapterRef = useRef(selectChapter);
  const activeChapterId = useActiveChapterId();
  // Minutes open where they stand (#8046): a draft in the editor, posted
  // minutes on their meeting's screen. So a tap naming minutes reads them
  // first, in the chapter the tap opens in: once any switch to the push's
  // chapter has landed, and opens straight there.
  const tapMinutesId =
    pendingTap !== null &&
    pendingTap.chapterSwitch !== "switching" &&
    (!pendingTap.chapterId ||
      !activeChapterId ||
      pendingTap.chapterId === activeChapterId)
      ? minutesIdOf(pendingTap.target)
      : null;
  const tapMinutes = useMeeting(tapMinutesId);
  // A fresh read, never a cached one: minutes cached as a draft a minute ago
  // may be posted by now, and a "Minutes posted" tap belongs on the event.
  // The tap waits until that read is back. One that fails, is paused
  // offline, or can't run (no chapter yet) lets the tap go on what is
  // cached, or open the minutes' own screen, which reads them again and
  // says what went wrong.
  const [readMinutesId, setReadMinutesId] = useState<string | null>(null);
  const refetchMinutes = tapMinutes.refetch;
  useEffect(() => {
    if (tapMinutesId === null || !activeChapterId) return;
    let live = true;
    void refetchMinutes().finally(() => {
      if (live) setReadMinutesId(tapMinutesId);
    });
    return () => {
      live = false;
    };
  }, [tapMinutesId, activeChapterId, refetchMinutes]);
  const tapMinutesWaiting =
    tapMinutesId !== null &&
    !!activeChapterId &&
    readMinutesId !== tapMinutesId &&
    tapMinutes.fetchStatus !== "paused";
  const authRef = useRef({ isAuthenticated, status });
  useLayoutEffect(() => {
    registerRef.current = registerToken;
    removeRef.current = removeToken;
    markReadRef.current = markRead;
    decideRef.current = decideExcuse;
    selectChapterRef.current = selectChapter;
    authRef.current = { isAuthenticated, status };
  }, [
    registerToken,
    removeToken,
    markRead,
    decideExcuse,
    selectChapter,
    activeChapterId,
    isAuthenticated,
    status,
  ]);

  const handleResponse = useCallback(
    (response: PushNotificationResponse, launchedApp = false) => {
      const { identifier, content } = response.notification.request;
      const { data } = content;
      const decision = excuseDecisionFrom(response);
      if (decision) {
        // The launch read and the listener can both hand over the same press.
        // The repeat changes nothing: the first already holds the decision
        // and the event to open, and overwriting it with a copy would erase
        // the decision while the session is still restoring.
        if (!claimActionPress(identifier)) return;
        // Android leaves the push in the tray after an action press.
        void clearLocalNotification(identifier);
      }
      const target = resolveNotificationTarget(data);
      const chat = tappedChat(target);
      const messageId = chat?.messageId;
      const root = chat?.threadRootId ?? null;
      const since = inFrontSince.current;
      const broughtBack =
        since === null || performance.now() - since < BROUGHT_BACK_WITHIN_MS;
      const was = launchedApp ? "closed" : broughtBack ? "behind" : "open";
      if (was !== "open") noteOpenedByNotification();
      const tell = () => pressedPush(response, target, was);
      const press =
        // A thread that is open already is what they get, drawn or not.
        messageId && (root === null || root !== openRootIdRef.current)
          ? startTapTiming(identifier, tell, {
              messageId,
              inThread: root !== null,
            })
          : getRecorder()?.notificationPressed(tell);
      setPendingTap({
        target,
        notificationId: notificationIdFrom(data),
        decision,
        chapterId: pushChapterIdFrom(data),
        chapterSwitch: "none",
        seq: ++tapSequence,
        press,
      });
    },
    [],
  );

  // Foreground presentation, once per process. Without a handler the OS hides
  // notifications while the app is open, which reads as "push is broken" to
  // anyone testing with the app in front of them.
  useEffect(() => {
    if (handlerConfigured) return;
    handlerConfigured = true;
    configureForegroundPresentation();
    // The Android channel is created here, not only inside
    // `requestPushPermission()`. Its other callers are joining's "Turn on
    // notifications" (`frapp/start/invite/notifications-step.tsx`), Chat's
    // card, and Settings' push switch, which a member may never tap — so relying on that alone would leave the
    // `"default"` channel uncreated for them, while `app.json`'s plugin
    // config points FCM's `default_notification_channel_id` at it: a push
    // that names no channel, drawn by FCM while the app is in the background,
    // shows on it only once it exists. Creating it here doesn't route local
    // notices; `presentLocalNotification` names the channel itself (#3431).
    //
    // Creating a channel is not a permission request and shows the member
    // nothing — the "channel before permission" ordering in `patterns.md` is
    // satisfied a fortiori by doing it at boot.
    void ensureAndroidChannel();
    // Before any push that names one can arrive while the app runs (#4686).
    void registerPushActionCategories();
  }, []);

  // The tap that launched the app. Read once — `takeLastNotificationResponse`
  // clears it, without which the same tap re-navigates on every remount.
  useEffect(() => {
    const response = takeLastNotificationResponse();
    if (response) {
      handleResponse(response, true);
    }
  }, [handleResponse]);

  // Taps while the app is already running.
  useEffect(() => {
    const subscription = addNotificationResponseListener((response) =>
      handleResponse(response),
    );
    return () => subscription?.remove();
  }, [handleResponse]);

  // Release a held tap once there is somewhere safe to send the member.
  useEffect(() => {
    if (!pendingTap) return;

    if (status === "unauthenticated") {
      // They signed out between the tap and now; the destination is no longer
      // theirs to open.
      // A switch they'd started waits on a chapter this session will never
      // carry, and must not hold the next session's taps.
      flightRef.current = null;
      pendingTap.press?.ended("left");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- drop a held tap after sign-out so it cannot navigate a later session
      setPendingTap(null);
      return;
    }
    // Wait on the chapter being settled, never on the claim's value. `lib/auth-gate.ts`
    // spells out why at length: a token with no `active_chapter_id` is a
    // normal working state (no membership yet, or the hook disabled as
    // incident mitigation), so `chapterId` can be `null` for a signed-in
    // member. Gating on it would have made this effect return on those taps —
    // the same outage that gate refuses to ship, reintroduced in a second
    // place. The API resolves a sole membership server-side, so a null claim is
    // a normal working state, not a reason to swallow a deep link.
    if (status === "hydrating" || isChapterResolving || !isAuthenticated)
      return;

    const { target, notificationId, decision, chapterSwitch, seq, press } =
      pendingTap;

    // A switch still out holds every tap. One that took is out until the
    // refreshed token has made its chapter the active one.
    const flight = flightRef.current;
    if (flight) {
      if (flight.outcome === null) return;
      if (flight.outcome === "switched" && activeChapterId !== flight.chapterId)
        return;
      flightRef.current = null;
      if (flight.seq === seq && flight.outcome === "stayed") {
        setPendingTap(null);
        press?.stayed();
        return;
      }
      if (flight.seq === seq && flight.outcome !== "switched") {
        // Refused (they left that chapter) or not answered twice: the row
        // can't be read from here and its target won't open, so nothing is
        // marked and the member lands on their notification list.
        setPendingTap(null);
        if (decision) {
          press?.ended("unreachable");
          const notice =
            flight.outcome === "refused"
              ? EXCUSE_LEFT_CHAPTER_NOTICE
              : EXCUSE_OTHER_CHAPTER_NOTICE;
          appAlert(notice.title, notice.body);
        }
        // Already on it, they stay: there is nothing to go to.
        if (pathnameRef.current === SHELL_PATHS.notifications) press?.stayed();
        else {
          press?.went();
          router.push(asRoute(SHELL_PATHS.notifications));
        }
        return;
      }
    }

    // A push from another of the member's chapters switches to it first, then
    // marks its row read and opens it there (#3805, Paul's option (a)). The
    // row, the receipt and the target all belong to that chapter, and every
    // request goes out under the active one, so without the switch the
    // receipt 404s and the target fails its access check. A null active
    // chapter (a token with no claim, which the API resolves to a sole
    // membership) has nothing to switch from.
    const tapChapter = pendingTap.chapterId;
    if (tapChapter && activeChapterId && tapChapter !== activeChapterId) {
      const next: ChapterFlight = { seq, chapterId: tapChapter, outcome: null };
      flightRef.current = next;
      setPendingTap({ ...pendingTap, chapterSwitch: "switching" });
      void switchToPushChapter(selectChapterRef.current, tapChapter).then(
        (outcome) => {
          next.outcome = outcome;
          setFlightAnswers((n) => n + 1);
        },
      );
      return;
    }
    if (chapterSwitch === "switching") {
      setPendingTap({ ...pendingTap, chapterSwitch: "landed" });
      return;
    }
    // The screens on the stack were the chapter just left's, and now read
    // under the new one, so the target opens over the tabs.
    const switched = chapterSwitch === "landed";
    // Minutes are read before they open (`tapMinutes`), the launch logo
    // still up on a cold start.
    if (tapMinutesWaiting) return;

    setPendingTap(null);
    // Ahead of everything else the tap sends: its message is what the member
    // is waiting for.
    const chat = tappedChat(target);
    if (chat) {
      const here = readTappedChat(queryClient, apiClient, chat);
      if (here && chat.messageId) noteTapHeldBefore(chat.messageId);
    }
    if (notificationId) markReadRef.current.mutate(notificationId);
    // The press decides, and the event opens below either way, so the
    // officer sees the decision land (the write refreshes the event's
    // excuses) or can make it there when it didn't take.
    if (decision) {
      decideRef.current
        .mutateAsync({
          eventId: decision.eventId,
          userId: decision.userId,
          decision: decision.decision,
        })
        .then(() => {
          AccessibilityInfo.announceForAccessibility(
            decision.decision === "APPROVED"
              ? "Excuse approved."
              : "Excuse declined.",
          );
        })
        .catch((error: unknown) => {
          const notice = excuseDecisionNotice(error);
          appAlert(notice.title, notice.body);
        });
    }
    // The screen the push names, by the flip map's rules for the route the
    // payload names (`frapp/flip-map.ts`): minutes where they stand once
    // read, every other target straight. A target that names a new screen
    // (Plan and billing, a suggestion, a vote) opens it as it is.
    const arrival = arrivalOf(
      target,
      minutesIdOf(target) === tapMinutesId ? tapMinutes.data : undefined,
    ) ?? { path: notificationHref(target) };
    // With a sheet, a menu or a photo over the page in front, the screen is
    // pushed over both, even where it is that page. Staying would leave it
    // hidden, and swapping the page would close the sheet and lose what was
    // typed there. Back returns to the sheet as it was left (`@repo/ui/phone/layer`).
    // No tab is pushed, so one that is in front stays under its sheet.
    const overLayer = !switched && isLayerOpen() && !isTabPath(arrival.path);
    const rootId = target.params?.threadRootId;
    if (rootId && rootId === openRootIdRef.current && !overLayer) {
      press?.stayed();
      return;
    }
    if (switched) router.dismissTo(asRoute(HOME_PATH));
    // The same fallback check `app/(app)/notifications.tsx` makes: a push this
    // build can't place resolves to the bare notification list. Opening that
    // from a tap that arrived *as* a notification would stack the list on
    // itself, so the member stays where they are.
    if (target.pathname === NOTIFICATION_FALLBACK_PATHNAME && !target.params) {
      press?.stayed();
      return;
    }
    const inFront = isInFront(arrival.path, addressRef.current);
    if (inFront) press?.stayed();
    else press?.went();
    // Already in front, it isn't opened again: a push would stack a second
    // copy of it. It goes back to what it first shows, and that is read again,
    // since the tap says something there changed. After a switch it still
    // opens, because that took the member home. A channel does too: it is
    // swapped, not stacked, and comes up at its newest messages.
    const opened =
      inFront && !switched && pathnameRef.current !== SHELL_PATHS.channel;
    if (opened) {
      void queryClient.refetchQueries(
        { type: "active" },
        { cancelRefetch: false },
      );
    }
    if (overLayer) {
      const { params: front } = addressRef.current;
      // A thread's channel goes under it only where it isn't there yet.
      if (
        arrival.under &&
        front[CHAT_LINK_CHANNEL_PARAM] !== target.params?.channelId
      ) {
        router.push(asRoute(arrival.under));
      }
      router.push(asRoute(arrival.path));
      return;
    }
    if (opened) {
      tellOpenedAgain();
      return;
    }
    openArrival(router, arrival, switched ? HOME_PATH : pathnameRef.current);
  }, [
    pendingTap,
    status,
    isChapterResolving,
    isAuthenticated,
    activeChapterId,
    flightAnswers,
    tapMinutesId,
    tapMinutesWaiting,
    tapMinutes.data,
    router,
    queryClient,
    apiClient,
  ]);

  const tokenLifecycleDeps = {
    getToken: getExpoPushToken,
    getDeviceName: readPushDeviceName,
    getNotificationsEnabled: readNotificationsEnabled,
    getDrawsChatPushes: drawsChatPushes,
    register: (body: RegisterPushTokenBody) =>
      registerRef.current.mutateAsync(body),
    remove: (id: string) => removeRef.current.mutateAsync(id),
    readStored: readStoredPushTokenRow,
    writeStored: writeStoredPushTokenRow,
    clearStored: clearStoredPushTokenRow,
    warn: (message: string, error?: unknown) => {
      if (error === undefined) console.warn(message);
      else console.warn(message, error);
    },
  };

  // Token lifecycle. Keyed on `isAuthenticated`, which is the token
  // held in memory — the same edge `useIsApiAuthenticated` reports.
  useEffect(() => {
    let cancelled = false;
    const isCancelled = () => cancelled;

    // Both conditions, deliberately. `signOut` sets `status` synchronously while
    // `isAuthenticated` only flips once its own read of the token has answered,
    // so there is a committed render carrying
    // `(isAuthenticated: true, status: "unauthenticated")`. Keying register on
    // `isAuthenticated` alone re-registers a token *during* sign-out, creating a
    // row the deregister that follows can no longer see — the "a token MUST NOT
    // outlive the session that created it" rule, inverted.
    if (sessionOwnsPushRegistration(isAuthenticated, status)) {
      if (isPushAvailable()) {
        void registerCurrentPushToken({
          ...tokenLifecycleDeps,
          isCancelled,
        });
      }
    } else if (status === "unauthenticated") {
      // Only on a real sign-out. `status === "hydrating"` also reports
      // unauthenticated-ish state at launch, and deregistering there would
      // delete a perfectly good row on every cold start.
      clearChatShortcuts();
      void deregisterStoredPushToken({
        ...tokenLifecycleDeps,
        isCancelled,
      });
    }

    return () => {
      cancelled = true;
    };
    // tokenLifecycleDeps is a per-render bag of refs — same reason the
    // mutation objects themselves are not effect deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see above
  }, [isAuthenticated, status]);

  // Mid-session token rotation, and a permission grant (#2617). Auth edges
  // above never see either: Expo can roll the token while the member stays
  // signed in, and joining's step or Settings' push switch grants permission
  // after the sign-in register already ran. Both listeners are subscribed for
  // the process lifetime; the handler no-ops unless the session currently
  // owns a registration, so neither can POST a row for a signed-out member.
  useEffect(() => {
    let cancelled = false;
    const reregister = () => {
      if (cancelled) return;
      const auth = authRef.current;
      if (!sessionOwnsPushRegistration(auth.isAuthenticated, auth.status)) {
        return;
      }
      if (!isPushAvailable()) return;
      void registerCurrentPushToken({
        ...tokenLifecycleDeps,
        // Also cancelled by a sign-out that lands mid-register, so a POST that
        // resolves after `deregisterStoredPushToken` cleared storage cannot
        // write its row back.
        isCancelled: () => {
          const now = authRef.current;
          return (
            cancelled ||
            !sessionOwnsPushRegistration(now.isAuthenticated, now.status)
          );
        },
      });
    };
    const subscription = addPushTokenListener(reregister);
    const unsubscribeGrant = onPushPermissionGranted(reregister);
    // Back from the background: the member may have turned Frapp's
    // notifications on or off in the OS settings. Re-register only when the
    // answer differs from the one last sent, so an ordinary app switch posts
    // nothing.
    const appState = AppState.addEventListener("change", (next) => {
      if (next === "background") {
        inFrontSince.current = null;
        noteLeftApp();
      }
      if (next !== "active") return;
      inFrontSince.current ??= performance.now();
      void readNotificationsEnabled().then((enabled) => {
        if (shouldReportOnForeground(enabled)) reregister();
      });
    });
    return () => {
      cancelled = true;
      subscription?.remove();
      unsubscribeGrant();
      appState.remove();
    };
    // Subscribe once; the handler reads authRef / mutation refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see above
  }, []);
}
