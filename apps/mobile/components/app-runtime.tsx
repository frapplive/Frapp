import { useUnreadFirstPaintRuntime } from "@/lib/chat/use-unread-first-paint-runtime";
import { useFirstPaintCacheRuntime } from "@/lib/launch/use-first-paint-cache-runtime";
import { useKeptShellRuntime } from "@/lib/launch/kept-shell-provider";
import { useChatRealtimeBinding } from "@/lib/chat/use-chat-runtime";
import { useConnectionRuntime } from "@/lib/connection/use-connection";
import { useBadgeSyncRuntime } from "@/lib/notifications/use-badge-sync";
import { useBidVoteLiveRuntime } from "@/lib/notifications/use-bid-vote-live";
import { useDeletedPushSweepRuntime } from "@/lib/notifications/use-deleted-push-sweep";
import { useNotificationSyncRuntime } from "@/lib/notifications/use-notification-sync";
import { usePushRuntime } from "@/lib/notifications/use-push-runtime";
import { useMeetingRecorderRuntime } from "@/lib/minutes/recorder/use-recorder-runtime";
import { useOnboardingRedirect } from "@/lib/onboarding/use-onboarding-redirect";
import { useMemberInviteHandoff } from "@/lib/onboarding/use-member-invite-handoff";
import { useChapterPresenceRuntime } from "@/lib/presence/chapter-presence";
import { useFollowRing } from "@/lib/updates/use-follow-ring";
import { useResumeUpdates } from "@/lib/updates/use-resume-updates";

/**
 * The app-wide runtimes that have no screen to live on.
 *
 * Renders nothing. It exists because `app/_layout.tsx` is a frozen hotspot file
 * (`spec/ui/mobile/navigation.md` § Hotspot freeze) and adding two hook calls
 * to it directly would mean editing it again for every future runtime —
 * whereas a component mounted once takes a single line and never needs
 * revisiting. `NetworkBanner` already sits beside it for the same reason.
 *
 * These runtimes have to be above the auth gate rather than on a screen:
 *
 * - **Push** must read the notification that launched the app before the
 *   member is routed anywhere, and tab screens mount lazily — a tap deep-linking
 *   to `/chat-thread` need never mount the chat list.
 * - **Connection** drives the banner, which renders app-wide, and TanStack's
 *   `onlineManager`, which is process-global.
 *
 * - **Chat realtime** (#3698). Each thread still subscribes its own channel,
 *   refcounted, from `lib/chat/use-chat-runtime.ts`; what lives here is the
 *   manager's binding to the app's clients, because its inbox keeps chat home's
 *   badges, the Messages order and the app badge live before any thread has
 *   been opened, and its resume catches up when the app comes back from the
 *   background. It binds only once a member is signed in.
 *
 * **Onboarding** is here for the same freeze: `(app)/_layout.tsx`
 * cannot learn about join/welcome without becoming an integrator PR, so walking
 * a member out of the tabs onto `/join` or `/welcome` lives here.
 *
 * **Badge sync** reacts to the same notification and chat
 * queries wherever they're already fetched, and needs no screen of its own
 * (`lib/notifications/use-badge-sync.ts`).
 *
 * **The deleted-push sweep** (#5154) asks the server, at launch and on each
 * return from the background, which chat pushes still in the tray quote a
 * message deleted while the app was closed, and takes those out
 * (`lib/notifications/use-deleted-push-sweep.ts`). Here because the tray is
 * the phone's, not any screen's.
 *
 * **Unread first paint** (#4006) holds the last saved chat counts and the
 * channels whose pushes are still in the tray, which the screens and the badge
 * show until the server's counts answer (`lib/chat/unread-first-paint.ts`).
 *
 * **Notification sync** (#3929) listens for the member's `notif:<users.id>`
 * change ping, so a notification read on another device reads here within
 * seconds, and reads the notices about whichever screen is open
 * (`lib/notifications/use-notification-sync.ts`).
 *
 * **The vote on bids** (#7674) hears the chapter's vote move and its count go
 * up, for its own page, the row at the top of Recruitment and Needs you alike
 * (`lib/notifications/use-bid-vote-live.ts`). One listener for all three.
 *
 * **Chapter presence** (#3917) publishes the member on the chapter's
 * presence topic and reads everyone's dot off it, while the app is in the
 * foreground; screens read the result (`lib/presence/chapter-presence.ts`).
 *
 * **The meeting recorder** (`spec/behavior/meetings.md` § Recording in the
 * app) outlives the minutes screen it was started on: the secretary leaves
 * that screen, locks the phone, and it records for two hours. So the one
 * recorder is bound here to the signed-in member, and finds a recording a
 * killed app left on the phone (`lib/minutes/recorder`).
 *
 * **Over-the-air updates** are checked for when the app comes back to the
 * foreground, and a downloaded one runs when the member returns after ten
 * minutes or more away, never mid-recording (`lib/updates/resume-updates.ts`).
 * Without it an update waits for two cold launches, which iOS can put off
 * for days. **The release ring** decides which updates the app asks for
 * (`lib/updates/follow-ring.ts`), so it is read here, not on a screen.
 */
export function AppRuntime(): null {
  // Chat as the member last saw it, so launch paints before the network
  // answers (`lib/launch/first-paint-cache.ts`, #5768). First, so its query
  // cache listener is in place before any runtime here or any screen starts a
  // fetch in the same commit: it keeps only answers whose fetch it saw start.
  useFirstPaintCacheRuntime();
  // The roster and Calendar events kept for the next launch, read, never
  // seeded (`lib/launch/kept-shell.ts`, #6061 step 4). Up here for the same
  // reason: it keeps only answers whose fetch it saw start.
  useKeptShellRuntime();
  useConnectionRuntime();
  useChatRealtimeBinding();
  usePushRuntime();
  useOnboardingRedirect();
  // An invite link a member with a chapter opened goes to web `/join` (#4002).
  useMemberInviteHandoff();
  // Ahead of badge sync, which takes read channels' pushes out of the tray
  // this one reads (`lib/chat/use-unread-first-paint-runtime.ts`).
  useUnreadFirstPaintRuntime();
  useBadgeSyncRuntime();
  // Pushes of messages deleted while the app was closed (#5154).
  useDeletedPushSweepRuntime();
  useNotificationSyncRuntime();
  useBidVoteLiveRuntime();
  useChapterPresenceRuntime();
  useMeetingRecorderRuntime();
  useResumeUpdates();
  useFollowRing();
  return null;
}
