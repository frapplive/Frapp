"use client";

import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import React, { useEffect, useMemo, useRef } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { createFrappClient } from "@repo/api-sdk";
import {
  EventHueProvider,
  FrappClientProvider,
  PermissionPreviewProvider,
} from "@repo/hooks";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { desktopClientVersion } from "@/lib/desktop/client-version";
import {
  readRequestToken,
  refetchFailedReadsOnTokenRefresh,
} from "@/lib/auth/request-token";
import { useAuthUserId } from "@/lib/auth/use-auth-user-id";
import { useChapterStore } from "@/lib/stores/chapter-store";
import {
  activePreview,
  refuseWritesWhilePreviewing,
} from "@repo/hooks/role-preview";
import { useRolePreviewStore } from "@/lib/stores/role-preview-store";
import { useClaimChapterSync } from "@/lib/auth/use-claim-chapter-sync";
import { wipeFirstChunkCache } from "@/lib/chat/first-chunk-wipe";
import {
  clearKeptChatBackgrounds,
  keepChatBackgroundsInThisBrowser,
} from "@/lib/chat/kept-chat-backgrounds";
import { clearCachedAccent } from "@/lib/theme/accent-cache";
import { clearShellCache } from "@/lib/shell-cache/shell-cache-clear";
import { ShellCacheSync } from "@/lib/shell-cache/shell-cache-sync";
import {
  handleRejectedSession,
  leaveWhenSignedOutElsewhere,
} from "@/lib/auth/rejected-session";
import { recordFailedRequest } from "@repo/observability/identified-posthog";

keepChatBackgroundsInThisBrowser();

/**
 * First value and same-value updates must not clear: those are hydrate /
 * token-refresh, not a switch. A real change (chapter or auth uid) drops the
 * whole cache because many keys are not scoped to that identity.
 *
 * The in-memory cache is not the only one any more. Chat's first-chunk read
 * cache (`lib/chat/first-chunk-cache.ts`) survives a reload by design, so the
 * same two events have to reach it — a sign-out or a chapter switch that left
 * a channel list and thirty messages on disk would be the persisted version of
 * exactly the leak this function exists to prevent.
 *
 * Two things about that call. It is **not awaited**, and nothing downstream
 * depends on it having finished: keying is what prevents a cross-tenant read,
 * and `pruneForeignScopes` deletes any foreign row on the next read. That
 * matters because the delete genuinely may not land — the sign-out and
 * chapter-switch controls navigate away moments later, `/join` and the
 * onboarding wizard change chapter in place with no navigation, and a second
 * tab holding the database open blocks it outright. And it comes from
 * `first-chunk-wipe.ts` rather than from the cache module itself, because this
 * provider is on the shell path of every dashboard route and that module
 * imports Dexie — see that file's header for the bundle argument.
 *
 * The chapter accent cache (`lib/theme/accent-cache.ts`) is dropped on the same
 * two events and for the same reason, and carries the same caveat: it is
 * hygiene, not the boundary. That cookie is only ever *read* at the scope the
 * request's own access token names, so a row this clear misses — and a
 * navigation moments later can make it miss — is unreachable rather than
 * merely unread. Its module needs no bundle carve-out of its own: it is a
 * cookie, so the clear is three lines of string handling with no dependency
 * behind it.
 *
 * Kept form drafts (`@repo/hooks/kept-drafts`) are dropped here too.
 *
 * So is the shell cache (`lib/shell-cache/`, #5049): the last roster,
 * permissions, chapter head, events list, Activity's own lists (#6131) and
 * the member's own name and photo, kept per auth uid and chapter so a revisit
 * paints them first. Like the first chunk, keying is the boundary
 * and this clear is hygiene; unlike it, the clear is synchronous.
 *
 * Bulk backwork upload batches (`lib/backwork-bulk/session.ts`) live outside
 * React for the life of the tab. They end themselves the moment the chapter
 * store moves; the uid effect below tells the root that mounted this
 * provider when the account changed (`onAccountSwap`), and the current
 * app's root ends the ones another account left (`app/providers.tsx`). That
 * clean-up is not imported here because it leads to the current app's UI,
 * and the new Frapp's root mounts this same provider (#6447,
 * `spec/ui/cutover.md` § The fence).
 */
function dropCacheWhenIdentityChanges(
  previousRef: { current: string | null | undefined },
  next: string | null,
  queryClient: QueryClient,
): void {
  const previous = previousRef.current;
  previousRef.current = next;
  if (previous === undefined || previous === null) return;
  if (previous === next) return;
  queryClient.clear();
  void wipeFirstChunkCache();
  clearCachedAccent();
  clearShellCache();
  // Kept form drafts carry the chapter in their keys already; this drops
  // another account's or chapter's from memory too (#4593).
  dropAllKeptDrafts();
}

export function FrappProvider({
  children,
  onAccountSwap,
}: {
  children: React.ReactNode;
  /**
   * Called when a different account takes over this tab (a swap, or a
   * sign-out), with the account now signed in. For what the mounting root
   * keeps outside React per account.
   */
  onAccountSwap?: (authUserId: string | null) => void;
}) {
  // The token's `active_chapter_id` claim seeds and corrects the store, so a
  // member arriving on a fresh browser is already in their chapter — see the
  // hook for why the store follows the claim and not the other way round.
  useClaimChapterSync();
  const activeChapterId = useChapterStore((s) => s.activeChapterId);
  const authUserId = useAuthUserId();
  const queryClient = useQueryClient();
  const previousChapterId = useRef<string | null | undefined>(undefined);
  const previousAuthUserId = useRef<string | null | undefined>(undefined);
  // Read at the swap, so a root that passes a new function each render
  // doesn't re-run the effect that watches the account.
  const onAccountSwapRef = useRef(onAccountSwap);
  useEffect(() => {
    onAccountSwapRef.current = onAccountSwap;
  });

  const preview = useRolePreviewStore((s) =>
    activePreview(s.preview, activeChapterId),
  );

  const client = useMemo(() => {
    const created = createFrappClient({
      // Bare origin — the generated SDK paths already carry `/v1`.
      baseUrl: process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001",
      // A refresh that can't reach Auth fails the read as a dropped
      // connection instead of sending it with no token (FRAPP-API-E).
      getAuthToken: () => readRequestToken(createSupabaseBrowserClient()),
      getChapterId: () => activeChapterId,
      // Inside the desktop app, which shell this is (#6611); unset in a
      // browser, where the API reads the dashboard from `Origin`.
      clientVersion: desktopClientVersion(),
      // Which build of the dashboard is calling, for the API's speed
      // recorder (#7512); empty on a laptop, where no commit is named.
      clientBuild: webBuild(),
      // A 401 means the API no longer accepts this session (an account
      // deleted elsewhere, most often). One sign-out owns that outcome for
      // every screen: `lib/auth/rejected-session.ts`.
      onUnauthorized: () => void handleRejectedSession(),
      // An open or a return to the tab fires its reads at once; the ones
      // `GET /v1/bootstrap` covers go out together, the shell's and the page's
      // as two calls at once (#4709, #3728, #5049).
      batchFirstScreenReads: true,
      // Every failed call is recorded beside the presses that led to it
      // (#8313): its route pattern, status and error code, never its data.
      onFailedRequest: recordFailedRequest,
    });
    // "View as a role" (#4072) is for looking: while it runs, a write the
    // officer starts is answered here with a refusal the error map words
    // ("Exit the preview to make changes"), and never reaches the API. Read
    // per request, so starting or ending a preview needs no new client.
    created.use(
      refuseWritesWhilePreviewing(
        () =>
          activePreview(
            useRolePreviewStore.getState().preview,
            activeChapterId,
          ) !== null,
      ),
    );
    return created;
  }, [activeChapterId]);

  /*
   * Drop every cached query when the active chapter changes.
   *
   * Only about half the chapter-scoped query keys carry the chapter id —
   * ["members", chapterId] does, ["channels"] and ["documents", folder] do not
   * — so without this the unscoped ones keep serving the outgoing chapter's
   * rows under the incoming chapter's context. (Tasks used to be on that list;
   * #560 moved them onto the chapter-scoped `taskKeys` factory in
   * `packages/hooks/src/use-tasks.ts`, because mobile has no equivalent clear
   * and the bleed was real there.)
   * Dropping wholesale rather than enumerating keys is deliberate: that
   * enumeration is exactly the list that is already incomplete, and a chapter
   * switch invalidates the whole view of the app anyway.
   *
   * This has to live in an effect here, not in `useSelectChapter`. Clearing
   * inside that callback races the provider: the clear makes mounted observers
   * refetch, and if that lands before React commits the new chapter id, those
   * refetches go out under the *outgoing* chapter and repopulate the cache we
   * just emptied. An effect runs after commit, so `client` above already
   * carries the new chapter and every refetch the clear triggers is correctly
   * scoped. It also covers any future path that changes chapters, not just the
   * one helper.
   *
   * Skipped when there was no previous chapter (first paint, store rehydration,
   * a first selection from the recovery panel): nothing chapter-scoped can be
   * cached yet, and clearing there would only cancel in-flight bootstrap
   * queries for no benefit.
   */
  useEffect(() => {
    const previous = previousChapterId.current;
    dropCacheWhenIdentityChanges(
      previousChapterId,
      activeChapterId,
      queryClient,
    );
    // A preview belongs to the chapter it started in (#4072).
    if (previous && previous !== activeChapterId) {
      useRolePreviewStore.getState().stop();
    }
  }, [activeChapterId, queryClient]);

  // A read held back while the sign-in refresh couldn't reach Auth comes
  // back once a refresh lands (FRAPP-API-E, #5360).
  useEffect(
    () =>
      refetchFailedReadsOnTokenRefresh(
        createSupabaseBrowserClient(),
        queryClient,
      ),
    [queryClient],
  );

  /*
   * Drop every cached query when the auth uid changes.
   *
   * An account switch in the same tab stays authenticated and can keep the same
   * chapter, so the chapter-keyed effect above is a no-op. `["user","me"]` and
   * `["settings"]` are not account-scoped. Subject is the JWT uid
   * (`useAuthUserId`), not `useViewerUserId` — that row is the leftover this
   * clear exists to drop. First uid (`null` → A) is a sign-in, not a swap.
   */
  useEffect(() => {
    const previous = previousAuthUserId.current;
    dropCacheWhenIdentityChanges(previousAuthUserId, authUserId, queryClient);
    // Every batch but the new account's: the page may already have made one
    // for it in this commit, and that one stays.
    if (previous && previous !== authUserId) {
      // Kept per member and chapter, so a chapter switch keeps them (#8037),
      // as the phone does; another account or a sign-out drops them.
      clearKeptChatBackgrounds();
      onAccountSwapRef.current?.(authUserId ?? null);
      useRolePreviewStore.getState().stop();
    }
    // Signed out from somewhere else (another tab sharing this session, most
    // often the one that just deleted the account): this tab's reads now go
    // out with no token and every screen would fail on its own. Leave too.
    if (previous && !authUserId) leaveWhenSignedOutElsewhere();
  }, [authUserId, queryClient]);

  return (
    <FrappClientProvider
      client={client}
      chapterId={activeChapterId}
      userId={authUserId ?? null}
    >
      <PermissionPreviewProvider permissions={preview?.permissions ?? null}>
        <ShellCacheSync
          authUserId={authUserId ?? null}
          chapterId={activeChapterId}
        >
          {/* Each event's type hue, read once for every row (#5311). */}
          <EventHueProvider>{children}</EventHueProvider>
        </ShellCacheSync>
      </PermissionPreviewProvider>
    </FrappClientProvider>
  );
}

/** The first seven characters of the commit this build was made from, or none. */
function webBuild(): string | undefined {
  const release = process.env.NEXT_PUBLIC_SENTRY_RELEASE;
  return release ? release.slice(0, 7).toLowerCase() : undefined;
}
