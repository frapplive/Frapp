"use client";

import type { QueryClient } from "@tanstack/react-query";
import { throwUnlessOk } from "@repo/api-sdk";
import {
  BACKWORK_UPLOAD_WORDS as W,
  backworkCalls,
  backworkDraftsKey,
  chapterRosterQuery,
  type FrappClient,
} from "@repo/hooks";
import { BackworkBatch } from "@repo/hooks/backwork-batch";
import { failureLine } from "@repo/hooks/error-copy";
import { dismissToast, errorToast } from "@repo/ui/web/toast";
import { toastLine } from "@repo/validation";
import { liveAccountGuard } from "@/lib/auth/live-account";
import { useChapterStore } from "@/lib/stores/chapter-store";
import {
  webBackworkDevice,
  type WebBackworkDevice,
  type WebBackworkFile,
} from "./device";

/**
 * One Backwork upload per account and chapter, kept for the life of the tab.
 *
 * It outlives the page on purpose: files keep going up after a link click, and
 * coming back shows the same list. While anything in it would be lost, the tab
 * asks before it closes or reloads.
 *
 * It ends with its account and chapter: on a chapter switch or a sign-out
 * (every control for those asks first, `useConfirmDropUploads`), and when
 * another account signs in in this tab. An ended one sends nothing more and
 * says once how many files it dropped, never which, so the next account never
 * sees the last one's files.
 */
export type BackworkSession = {
  userId: string;
  batch: BackworkBatch<WebBackworkFile>;
  device: WebBackworkDevice;
  /** Whether the page is open; off it, a failure is said in a toast. */
  setOnScreen: (onScreen: boolean) => void;
  ended: () => boolean;
  end: () => void;
};

type Opened = {
  userId: string;
  chapterId: string;
  client: FrappClient;
  queryClient: QueryClient;
};

const files = (n: number) => (n === 1 ? "1 file" : `${n} files`);

function createSession({
  userId,
  chapterId,
  client,
  queryClient,
}: Opened): BackworkSession {
  let ended = false;
  let onScreen = false;
  const calls = backworkCalls({ client, queryClient, chapterId });
  const device = webBackworkDevice({
    roster: async () => {
      const members = await queryClient.ensureQueryData(
        chapterRosterQuery(client, chapterId),
      );
      return members.flatMap(({ display_name: name }) => name?.trim() || []);
    },
    draftFileUrl: async (id) => {
      const result = await client.GET("/v1/backwork/drafts/{id}/file", {
        params: { path: { id } },
        headers: { "x-chapter-id": chapterId },
      });
      throwUnlessOk(result);
      return result.data!.url;
    },
  });
  const batch = new BackworkBatch<WebBackworkFile>({
    device,
    calls: () => calls,
    guard: liveAccountGuard({
      userId,
      chapterId,
      ended: () => ended,
      message:
        "You switched chapters or accounts, so this one wasn't uploaded.",
    }),
    onChangeLost: (error) => {
      if (ended) return;
      errorToast({
        line: failureLine(error, W.changeLost),
        track: "backwork: change lost",
      });
    },
    onSaved: () =>
      void queryClient.invalidateQueries({
        queryKey: backworkDraftsKey(chapterId),
      }),
  });

  let guarding = false;
  const warn = (event: BeforeUnloadEvent) => event.preventDefault();
  let failed = new Set<string>();
  let failureToast: number | null = null;
  batch.subscribe(() => {
    const unsaved = !ended && batch.unsaved() > 0;
    if (unsaved !== guarding) {
      guarding = unsaved;
      if (unsaved) window.addEventListener("beforeunload", warn);
      else window.removeEventListener("beforeunload", warn);
    }
    const now = new Set(
      batch
        .getState()
        .items.flatMap(({ id, stage }) => (stage === "failed" ? id : [])),
    );
    const fresh = [...now].some((id) => !failed.has(id));
    failed = now;
    if (fresh && !onScreen && !ended) {
      failureToast = errorToast({
        line: W.offPage,
        track: "backwork: upload failed off its page",
        lasting: true,
      });
    }
  });

  return {
    userId,
    batch,
    device,
    setOnScreen: (next) => {
      onScreen = next;
      if (next && failureToast !== null) {
        dismissToast(failureToast);
        failureToast = null;
      }
    },
    ended: () => ended,
    end: () => {
      if (ended) return;
      ended = true;
      // A store can move with nobody asked first: another tab or device
      // switched chapters.
      const lost = batch.unsaved();
      if (lost > 0) {
        errorToast({
          line: toastLine(
            "Backwork upload stopped",
            `${files(lost)} didn't upload.`,
          ),
          track: "backwork: upload stopped",
        });
      }
      batch.stop();
    },
  };
}

const sessions = new Map<string, BackworkSession>();
let watchingChapter = false;

/**
 * This account and chapter's upload, made on first use. Making one ends any
 * that another account left in this tab, so the page never shows it.
 */
export function backworkSession(opened: Opened): BackworkSession {
  // A chapter change ends every one the moment the store moves: whoever moved
  // it has already asked, and the reload after it mustn't stop on a second,
  // browser leave prompt.
  if (!watchingChapter) {
    watchingChapter = true;
    useChapterStore.subscribe((state, previous) => {
      if (
        previous.activeChapterId &&
        state.activeChapterId !== previous.activeChapterId
      ) {
        endBackworkSessions();
      }
    });
  }
  endBackworkSessions({ except: opened.userId });
  const key = `${opened.userId}:${opened.chapterId}`;
  const open = sessions.get(key);
  if (open && !open.ended()) return open;
  const session = createSession(opened);
  sessions.set(key, session);
  return session;
}

/**
 * Ends the uploads in this tab: every one on a chapter switch or sign-out, or
 * every one but the signed-in account's on an account change.
 */
export function endBackworkSessions({
  except,
}: { except?: string | null } = {}): void {
  for (const [key, session] of sessions) {
    if (except && session.userId === except) continue;
    session.end();
    sessions.delete(key);
  }
}

/**
 * What a chapter switch, sign-out or account deletion would drop, as a
 * sentence for its dialog; null when nothing would be lost.
 */
export function backworkDropNotice(
  action: "switch" | "sign-out" | "delete-account",
): string | null {
  let count = 0;
  for (const { batch } of sessions.values()) count += batch.unsaved();
  if (count === 0) return null;
  const doing = {
    switch: "Switching chapters",
    "sign-out": "Signing out",
    "delete-account": "Deleting your account",
  }[action];
  return count === 1
    ? `1 backwork file isn't uploaded yet. ${doing} drops it.`
    : `${count} backwork files aren't uploaded yet. ${doing} drops them.`;
}
