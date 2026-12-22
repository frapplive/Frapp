import { QueryClientProvider } from "@tanstack/react-query";
import { createFrappClient } from "@repo/api-sdk";
import {
  EventHueProvider,
  FrappClientProvider,
  MemberAvatarPaintContext,
  PermissionPreviewProvider,
  memberAvatarPaintByHue,
} from "@repo/hooks";
import { accessHoldFor } from "@repo/hooks/access-hold";
import {
  activePreview,
  refuseWritesWhilePreviewing,
} from "@repo/hooks/role-preview";
import { memberAvatarTint } from "@repo/theme/member-avatar-tint";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import { useEffect, useMemo, useRef } from "react";
import { AskConversationHost } from "./ask/ask-conversation";
import { KeptShellProvider } from "./launch/kept-shell-provider";
import { readAuthToken } from "./auth-token";
import { readClientApp, readClientVersion } from "./client-version";
import { readClientDevice } from "./client-device";
import { useAuthSession } from "./auth-session";
import { queryClient } from "./query-client";
import { createRejectedSessionHandler } from "./rejected-session";
import { dropAllStagedPhotos } from "./chat/staged-photos";
import { createFreshAuthTokenReader } from "./fresh-auth-token";
import { reportAuthFailure } from "./sentry/auth-failures";
import { rolePreviewStore, useRolePreview } from "./role-preview-store";
import { getSupabaseClient } from "./supabase";
import { recordFailedRequest } from "@repo/observability/identified-posthog";

/** The hue at 14% over the card: the legacy theme's initials paint. */
const LEGACY_MEMBER_AVATAR_PAINT = memberAvatarPaintByHue(memberAvatarTint);

export function FrappProvider({ children }: { children: React.ReactNode }) {
  const { chapterId, userId, signOut } = useAuthSession();
  const preview = activePreview(useRolePreview(), chapterId);
  const signOutRef = useRef(signOut);
  useEffect(() => {
    signOutRef.current = signOut;
  }, [signOut]);

  // The SDK's `getChapterId` is synchronous and baked into the client's
  // middleware, so it reads through a ref. Rebuilding the client on every
  // chapter change (as web does) would drop in-flight requests for no gain —
  // the middleware already runs per request.
  const chapterIdRef = useRef(chapterId);
  useEffect(() => {
    chapterIdRef.current = chapterId;
  }, [chapterId]);

  /*
   * Drop every cached query when the active chapter changes.
   *
   * `spec/behavior/multi-tenancy.md` makes this a required step of a chapter
   * switch, and web's `FrappProvider` has implemented it since the spec was
   * written. Mobile had no equivalent: the `QueryClient` is a module singleton
   * and nothing cleared it, so any chapter-scoped key that does not embed the
   * chapter id kept serving the outgoing chapter's rows under the incoming
   * chapter's context for as long as it stayed fresh — a cross-chapter leak in
   * the client, even though the API would reject the equivalent request.
   *
   * C4 (#1039) closed the three keys it happened to touch (`useDocuments`,
   * `useServiceEntries`, `useGeofences`) by threading the chapter id into each.
   * That is a per-key patch, not the invariant: the next hook added without a
   * chapter id in its key reintroduces the leak silently. Dropping wholesale is
   * deliberate — enumerating the affected keys is exactly the list that is
   * already incomplete, and a chapter switch invalidates the whole view anyway.
   *
   * This has to run *after* React commits the new chapter id. Clearing makes
   * mounted observers refetch, and a clear that races the commit sends those
   * refetches out under the *outgoing* chapter and repopulates the cache it just
   * emptied. An effect runs after commit, so `chapterIdRef` above already
   * carries the new chapter and every refetch this triggers is correctly scoped.
   * Keying the effect on the chapter id covers `lib/select-chapter.ts` and the
   * picker. An in-app account switch also derives `chapterId` to null, which
   * hits this path — but that is not the product-cache owner. Two accounts can
   * share a chapter, and both-null chapters skip this effect; unscoped keys
   * (`["user","me"]`, `["settings"]`) are dropped in `auth-session.tsx`
   * `applySession` when the auth uid changes.
   *
   * Skipped when there was no previous chapter (first paint, a session with
   * no token yet, a first selection from the picker): nothing chapter-scoped
   * can be cached under a chapter yet, and clearing there would only cancel
   * in-flight bootstrap queries for no benefit. `chapterId` is decoded from
   * the token in hand (#5768), so no network read can make it flap to null.
   */
  const previousChapterId = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const previous = previousChapterId.current;
    previousChapterId.current = chapterId;
    if (previous === undefined || previous === null) return;
    if (previous === chapterId) return;
    queryClient.clear();
    // A role preview belongs to the chapter it started in (#4072).
    rolePreviewStore.stop();
    // And every form draft kept for a screen to come back to (#4593).
    dropAllKeptDrafts();
    // And the chat photos waiting to send: the rest of their uploads would
    // be asked for under the new chapter, and refused (#8182).
    dropAllStagedPhotos();
  }, [chapterId]);

  // A form draft kept for a screen to come back to (#4593) is the signed-in
  // member's: signing out or into another account drops them all. Their keys
  // carry the user too, so this only frees what nobody can open now.
  const previousUserId = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const previous = previousUserId.current;
    previousUserId.current = userId;
    if (previous === undefined || previous === userId) return;
    dropAllKeptDrafts();
    // The same for the chat photos they had waiting to send (#8182).
    dropAllStagedPhotos();
    // So does a role preview: it was the other account's officer's.
    rolePreviewStore.stop();
  }, [userId]);

  /* eslint-disable react-hooks/refs -- getChapterId is invoked per request by SDK middleware, not while constructing the client; capturing chapterId would stale in-flight calls */
  const client = useMemo(() => {
    const readFreshToken = createFreshAuthTokenReader({
      readToken: readAuthToken,
      getSupabase: getSupabaseClient,
      onSessionUnreadable: () =>
        reportAuthFailure({
          flow: "token_refresh",
          screen: "unknown",
          error: undefined,
          code: "session_unreadable",
        }),
    });
    const checkRejectedSession = createRejectedSessionHandler({
      getSupabase: getSupabaseClient,
      signOut: () => signOutRef.current(),
    });
    const created = createFrappClient({
      // Bare origin — the generated SDK paths already carry `/v1`.
      baseUrl: process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3001",
      // The mirrored token, refreshed first when it is about to expire, so a
      // foreground refetch never goes out with the token the OS let lapse
      // in the background (#3907). `lib/fresh-auth-token.ts`.
      getAuthToken: readFreshToken,
      getChapterId: () => chapterIdRef.current,
      // Read once: a running process never changes its native build.
      clientVersion: readClientVersion(),
      clientApp: readClientApp(),
      // Which phone this is, for Signed-in devices (#6564).
      clientDevice: readClientDevice(),
      // A 401 means the API no longer accepts this session (an account
      // deleted on another device, most often): sign out once, for every
      // screen. `lib/rejected-session.ts`.
      // The reader's learned clock offset is dropped first: a 401 means a
      // token it called current wasn't (`lib/fresh-auth-token.ts`).
      onUnauthorized: () => {
        readFreshToken.forgetClockOffset();
        checkRejectedSession();
      },
      // A launch or a return to the app fires its reads at once; the ones
      // `GET /v1/bootstrap` covers go out together, the shell's and the page's
      // as two calls at once (#4709, #3728, #5049).
      batchFirstScreenReads: true,
      // Every failed call is recorded beside the presses that led to it
      // (#8313): its route pattern, status and error code, never its data.
      onFailedRequest: recordFailedRequest,
      // While a saved copy is drawn and the access check is out, only the
      // check's own reads go (#8691).
      holdFor: accessHoldFor,
    });
    // "View as a role" (#4072, #7552) is for looking: while it runs, a write
    // the officer starts is answered here with a refusal the error map words
    // ("Exit the preview to make changes"), and never reaches the API, with
    // web's bookkeeping exceptions. Read per request, as the chapter is.
    created.use(
      refuseWritesWhilePreviewing(
        () =>
          activePreview(rolePreviewStore.get(), chapterIdRef.current) !== null,
      ),
    );
    return created;
  }, []);
  /* eslint-enable react-hooks/refs */

  return (
    <QueryClientProvider client={queryClient}>
      {/*
        The legacy tree's paint for a member with no photo. `@repo/hooks`
        says whose face it is and reads no theme, so each UI tree hands it
        its own paint (#6515); the new tree mounts its own over this one
        in `app/(app)/_layout.tsx` (`frapp/face-paint.tsx`).
      */}
      <MemberAvatarPaintContext value={LEGACY_MEMBER_AVATAR_PAINT}>
        <FrappClientProvider
          client={client}
          chapterId={chapterId}
          userId={userId}
        >
          {/*
            The roster and events this phone last read, for the surfaces that
            draw from them while their live read is out (#6061 step 4).
          */}
          {/*
            View as a role (#4072, #7552): the role's permissions in place of
            the officer's own, in what every screen reads.
          */}
          <PermissionPreviewProvider permissions={preview?.permissions ?? null}>
            <KeptShellProvider>
              {/* Each event's type hue, read once for every row (#5311). */}
              <EventHueProvider>
                {/* The one Ask conversation, above every place that shows it. */}
                <AskConversationHost>{children}</AskConversationHost>
              </EventHueProvider>
            </KeptShellProvider>
          </PermissionPreviewProvider>
        </FrappClientProvider>
      </MemberAvatarPaintContext>
    </QueryClientProvider>
  );
}
