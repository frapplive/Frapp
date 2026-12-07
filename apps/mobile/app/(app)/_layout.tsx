import { useTrackCurrentPathname } from "@/lib/current-pathname";
import {
  Redirect,
  Stack,
  useGlobalSearchParams,
  usePathname,
  type ErrorBoundaryProps,
} from "expo-router";
import { checkInTargetFrom } from "@repo/validation";
import { useEffect, useRef } from "react";
import {
  clearPendingCheckIn,
  rememberPendingCheckIn,
} from "@/lib/events/pending-check-in";
import { AppErrorScreen, stackScreenLayout } from "@/components/route-error";
import { SCREEN_TITLES } from "@/lib/back-target";
import { resolveAuthGate } from "@/lib/auth-gate";
import { useAuthSession } from "@/lib/auth-session";
import { useFrappTheme } from "@/lib/theme";
import { useNewFrappLaunch } from "@/components/new-frapp-row";

/**
 * Put the tabs under anything opened by link. A notification tap or a
 * `frapp://event-details` link can open a pushed screen cold; with the tabs
 * anchored under it, its swipe back and its back capsule land on Chat home
 * rather than nowhere.
 */
export const unstable_settings = {
  anchor: "(tabs)",
};

/**
 * Everything a member in a chapter sees: the four tabs, and every other
 * screen pushed over them (`spec/ui/mobile/navigation.md` § Going back).
 *
 * A native stack, so each pushed screen slides in over the tabs and goes back
 * by the platform's own gesture: the edge swipe on iOS, the back button and
 * back gesture on Android. No route turns the gesture off, and a screen that
 * holds it for a moment does so where it holds, with its reason
 * (`useHoldSwipeBack`, s05's photo viewer). They used to be hidden tabs, and a tab
 * switch has no back gesture, so none of them could be swiped away.
 *
 * Pushed screens cover the floating tab bar, as the Canvas board draws s05,
 * s07 and s10–s22; the tabs are one swipe back. No screen gets the stack's
 * header (#2485): each draws its own top, and its way back is the back capsule
 * (`components/back-row.tsx`), s05's `‹`, or the close control on s18 and s22.
 *
 * The auth gate lives here rather than on the tabs so it covers the pushed
 * screens too: a signed-out member who follows a link to one is sent to
 * sign-in like one who opens the app.
 */
export default function AppLayout() {
  // What `openHref` compares a link against outside a component (#3723).
  useTrackCurrentPathname();
  const { status, chapterId, isChapterResolving } = useAuthSession();
  const { tokens } = useFrappTheme();
  const pathname = usePathname();
  const params = useGlobalSearchParams<{
    event?: string | string[];
    t?: string | string[];
  }>();

  // A member signed out here (a sign-out, or a session the server ended)
  // leaves nothing for whoever signs in next: only a link opened while signed
  // out is kept across sign-in (#4767). The sign-in branch below keeps the
  // link as it renders; this runs after it and drops one kept by a sign-out.
  const wasSignedIn = useRef(false);
  useEffect(() => {
    if (status === "authenticated") {
      wasSignedIn.current = true;
    } else if (status === "unauthenticated" && wasSignedIn.current) {
      wasSignedIn.current = false;
      clearPendingCheckIn();
    }
  }, [status]);

  const destination = resolveAuthGate({
    status,
    chapterId,
    isChapterResolving,
  });
  // An account with the new Frapp's preview switch on opens in it (#6443).
  useNewFrappLaunch({ ready: destination === "tabs" });

  if (destination === "hold") {
    return null;
  }

  if (destination === "sign-in") {
    // A check-in link scanned while signed out waits for the sign-in, and
    // the `(auth)` gate opens it after (#4767). Nothing else is kept.
    const checkIn =
      pathname === "/check-in"
        ? checkInTargetFrom(params.event, params.t)
        : null;
    if (checkIn) rememberPendingCheckIn(checkIn);
    return <Redirect href="/(auth)/sign-in" />;
  }

  return (
    <Stack
      // Each pushed screen in its own error boundary, as each tab is (#3378).
      screenLayout={stackScreenLayout}
      screenOptions={{
        headerShown: false,
        // The swipe reveals the screen under it, so the window behind both
        // is the app's background, never the platform's white.
        contentStyle: { backgroundColor: tokens.color.surface.background },
      }}
    >
      <Stack.Screen name="(tabs)" />
      <Stack.Screen
        name="chat-thread"
        // The launch jump to the last channel lands with no slide
        // (`landing`, chat home); every other open slides in.
        options={({ route }) => ({
          title: SCREEN_TITLES["chat-thread"],
          animation:
            (route.params as { landing?: string } | undefined)?.landing === "1"
              ? "none"
              : "default",
        })}
      />
      <Stack.Screen
        name="event-details"
        options={{ title: SCREEN_TITLES["event-details"] }}
      />
      <Stack.Screen
        name="notifications"
        options={{ title: SCREEN_TITLES.notifications }}
      />
      {/* The task board left the tab bar for Activity and Calendar
          (#4610); it opens from Activity, a task on Calendar and Up next. */}
      <Stack.Screen name="tasks" options={{ title: SCREEN_TITLES.tasks }} />
      {/* One task, pushed from a task row anywhere (#5492): the screen that
          replaces the task sheets. */}
      <Stack.Screen
        name="task-details"
        options={{ title: SCREEN_TITLES["task-details"] }}
      />
      {/* Calendar left the tab bar for Messages (#5310, Paul's direction
          B): the month, pushed from Activity's Calendar row. The route
          stays `events` so links and notification targets keep working. */}
      <Stack.Screen name="events" options={{ title: SCREEN_TITLES.events }} />
      {/* One day's hour grid, pushed from the month's day heading (#5310). */}
      <Stack.Screen
        name="calendar-day"
        options={{ title: SCREEN_TITLES["calendar-day"] }}
      />
      {/* s16's drawn title is "Settings"; the route filename stays
          `preferences.tsx` per spec/ui/mobile/screens.md § Notes. */}
      <Stack.Screen
        name="preferences"
        options={{ title: SCREEN_TITLES.preferences }}
      />
      <Stack.Screen
        name="service-hours"
        options={{ title: SCREEN_TITLES["service-hours"] }}
      />
      <Stack.Screen name="study" options={{ title: SCREEN_TITLES.study }} />
      {/* A member's own points, pushed from You (#5950). */}
      <Stack.Screen name="points" options={{ title: SCREEN_TITLES.points }} />
      <Stack.Screen name="dues" options={{ title: SCREEN_TITLES.dues }} />
      <Stack.Screen
        name="documents"
        options={{ title: SCREEN_TITLES.documents }}
      />
      {/* Pushed from Chat home's Search round (#5139). */}
      <Stack.Screen name="search" options={{ title: SCREEN_TITLES.search }} />
      <Stack.Screen
        name="directory"
        options={{ title: SCREEN_TITLES.directory }}
      />
      {/* A member's profile, pushed from the Directory and from chat
          (#5568): the screen that replaced the member sheet. */}
      <Stack.Screen name="member" options={{ title: SCREEN_TITLES.member }} />
      <Stack.Screen name="invite" options={{ title: SCREEN_TITLES.invite }} />
      {/* Presents the Ask sheet for a `frapp://ask` link, or pops to Chat
          home for a member without Ask. */}
      <Stack.Screen name="ask" options={{ title: "Frapp Intelligence" }} />
      {/* A message's link, `app.frapp.live/chat?channel=…&message=…`
          (#3723): hands off to the thread and draws nothing itself. */}
      <Stack.Screen name="chat" options={{ title: "Chat" }} />
      <Stack.Screen name="minutes" options={{ title: SCREEN_TITLES.minutes }} />
      <Stack.Screen
        name="minutes-details"
        options={{ title: SCREEN_TITLES["minutes-details"] }}
      />
      <Stack.Screen
        name="minutes-transcript"
        options={{ title: SCREEN_TITLES["minutes-transcript"] }}
      />
      <Stack.Screen
        name="minutes-series"
        options={{ title: SCREEN_TITLES["minutes-series"] }}
      />
      <Stack.Screen
        name="suggested-tasks"
        options={{ title: SCREEN_TITLES["suggested-tasks"] }}
      />
      <Stack.Screen
        name="check-in"
        options={{ title: SCREEN_TITLES["check-in"] }}
      />
      <Stack.Screen
        name="host-check-in"
        options={{ title: SCREEN_TITLES["host-check-in"] }}
      />
      <Stack.Screen
        name="whats-new"
        options={{ title: SCREEN_TITLES["whats-new"] }}
      />
      {/* From the welcome card in a new member's first channel (#5627). */}
      <Stack.Screen
        name="finish-profile"
        options={{ title: SCREEN_TITLES["finish-profile"] }}
      />
      <Stack.Screen
        name="arrange-channels"
        options={{ title: SCREEN_TITLES["arrange-channels"] }}
      />
      {/* One channel's settings (#6031); its doors are listed at `channelSettingsRoute`. */}
      <Stack.Screen
        name="channel-settings"
        options={{ title: SCREEN_TITLES["channel-settings"] }}
      />
      {/* Chapter settings and its Roles screens (#4074), from Chat home's chapter menu. */}
      <Stack.Screen
        name="chapter-settings"
        options={{ title: SCREEN_TITLES["chapter-settings"] }}
      />
      {/* The pages Chapter settings' Chapter rows push (#6027), as web's
          Chapter tab opens them behind `?page=`. */}
      <Stack.Screen
        name="chapter-mark"
        options={{ title: SCREEN_TITLES["chapter-mark"] }}
      />
      <Stack.Screen
        name="chapter-identity"
        options={{ title: SCREEN_TITLES["chapter-identity"] }}
      />
      <Stack.Screen
        name="chapter-type"
        options={{ title: SCREEN_TITLES["chapter-type"] }}
      />
      <Stack.Screen
        name="chapter-vocabulary"
        options={{ title: SCREEN_TITLES["chapter-vocabulary"] }}
      />
      {/* Chapter settings' Privacy and AI (#6028), each a pushed screen of
          web's page; AI also opens from Settings' Chapter AI row. */}
      <Stack.Screen
        name="chapter-privacy"
        options={{ title: SCREEN_TITLES["chapter-privacy"] }}
      />
      <Stack.Screen
        name="chapter-ai"
        options={{ title: SCREEN_TITLES["chapter-ai"] }}
      />
      {/* The record of officer changes (Paul, 2026-11-21), from Chapter settings. */}
      <Stack.Screen
        name="chapter-logs"
        options={{ title: SCREEN_TITLES["chapter-logs"] }}
      />
      {/* A module's screen and its own screens (#6030), from Chapter
          settings' Modules group, as web's module pages open behind `?page=`. */}
      <Stack.Screen
        name="module-settings"
        options={{ title: SCREEN_TITLES["module-settings"] }}
      />
      <Stack.Screen
        name="chapter-roles"
        options={{ title: SCREEN_TITLES["chapter-roles"] }}
      />
      <Stack.Screen
        name="role-tier"
        options={{ title: SCREEN_TITLES["role-tier"] }}
      />
      <Stack.Screen name="role" options={{ title: SCREEN_TITLES.role }} />
      {/* Chapter settings' Pledge class and Member fields (#6029), each a
          list, and one class's or one field's page pushed from it. */}
      <Stack.Screen
        name="pledge-classes"
        options={{ title: SCREEN_TITLES["pledge-classes"] }}
      />
      <Stack.Screen
        name="pledge-class"
        options={{ title: SCREEN_TITLES["pledge-class"] }}
      />
      <Stack.Screen
        name="member-fields"
        options={{ title: SCREEN_TITLES["member-fields"] }}
      />
      <Stack.Screen
        name="member-field"
        options={{ title: SCREEN_TITLES["member-field"] }}
      />
      {/* The recruitment pipeline (#5924), from its row on You, and one
          prospect from a row of it. */}
      <Stack.Screen name="rush" options={{ title: SCREEN_TITLES.rush }} />
      <Stack.Screen
        name="rush-prospect"
        options={{ title: SCREEN_TITLES["rush-prospect"] }}
      />
      {/* Photos (#6263): the chapter's albums, and one album. Registered
          ahead of their screens, which fill these files in. */}
      <Stack.Screen name="photos" options={{ title: SCREEN_TITLES.photos }} />
      <Stack.Screen
        name="photo-album"
        options={{ title: SCREEN_TITLES["photo-album"] }}
      />
    </Stack>
  );
}

/**
 * What expo-router renders if this layout itself fails: the stack, the gate,
 * or a hook above them. A screen's own failure stops at its `screenLayout`
 * boundary first. `components/route-error.tsx` has the rest.
 */
export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <AppErrorScreen {...props} boundary="app" />;
}
