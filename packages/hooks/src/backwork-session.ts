import type { QueryClient } from "@tanstack/react-query";
import { throwUnlessOk } from "@repo/api-sdk";
import { toastLine } from "@repo/validation";
import {
  BackworkBatch,
  type BackworkDevice,
  type BackworkFile,
} from "./backwork-batch";
import { backworkCalls } from "./backwork-calls";
import { BACKWORK_UPLOAD_WORDS as W } from "./backwork-upload";
import type { FrappClient } from "./use-frapp-client";
import { failureLine } from "./error-copy";
import { chapterRosterQuery } from "./use-members";
import { backworkDraftsKey } from "./use-backwork";

/** Who an upload belongs to, and what it reads the API with. */
export type BackworkSessionOpened = {
  userId: string;
  chapterId: string;
  client: FrappClient;
  queryClient: QueryClient;
};

/**
 * One Backwork upload, on web and the phone (`spec/behavior/backwork.md`
 * § Sorting an upload).
 *
 * It outlives its page on purpose: files keep going up while the member is
 * elsewhere, and coming back shows the same list. It belongs to one account
 * and one chapter, and ends with either. An ended one sends nothing more and
 * says once how many files it dropped, never which.
 */
export type BackworkSession<
  F extends BackworkFile,
  D extends BackworkDevice<F> = BackworkDevice<F>,
> = {
  userId: string;
  chapterId: string;
  batch: BackworkBatch<F>;
  device: D;
  /** Whether its page is open; off it, a failure is said in a toast. */
  setOnScreen: (onScreen: boolean) => void;
  ended: () => boolean;
  end: () => void;
};

/** What a device asks the API for, as this account in this chapter. */
type DeviceReads = {
  /** The names a file may have on it. */
  roster: () => Promise<string[]>;
  /** A short-lived link to a saved draft's file. */
  draftFileUrl: (id: string) => Promise<string>;
};

/** Said of a file whose chapter or account was left while it was going up. */
export const BACKWORK_SWITCHED_COPY =
  "You switched chapters or accounts, so this one wasn't uploaded.";

export function createBackworkSession<
  F extends BackworkFile,
  D extends BackworkDevice<F>,
>(
  { userId, chapterId, client, queryClient }: BackworkSessionOpened,
  app: {
    device: (reads: DeviceReads) => D;
    /** Throws once the chapter or the account isn't the one in use. */
    guard: (ended: () => boolean) => () => Promise<void>;
    errorToast: (toast: {
      line: string;
      track: string;
      lasting?: boolean;
    }) => number;
    dismissToast: (id: number) => void;
    /** Called as there comes to be something to lose, and as there is none. */
    holdApp: (holding: boolean) => void;
    onEnd?: () => void;
  },
): BackworkSession<F, D> {
  let ended = false;
  let onScreen = false;
  const calls = backworkCalls({ client, queryClient, chapterId });
  const device = app.device({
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
  const batch = new BackworkBatch<F>({
    device,
    calls: () => calls,
    guard: app.guard(() => ended),
    onChangeLost: (error) => {
      if (ended) return;
      app.errorToast({
        line: failureLine(error, W.changeLost),
        track: "backwork: change lost",
      });
    },
    onSaved: () =>
      void queryClient.invalidateQueries({
        queryKey: backworkDraftsKey(chapterId),
      }),
  });

  let holding = false;
  let failed = new Set<string>();
  let failureToast: number | null = null;
  batch.subscribe(() => {
    const unsaved = !ended && batch.unsaved() > 0;
    if (unsaved !== holding) {
      holding = unsaved;
      app.holdApp(unsaved);
    }
    const now = new Set(
      batch
        .getState()
        .items.flatMap(({ id, stage }) => (stage === "failed" ? id : [])),
    );
    const fresh = [...now].some((id) => !failed.has(id));
    failed = now;
    if (fresh && !onScreen && !ended) {
      failureToast = app.errorToast({
        line: W.offPage,
        track: "backwork: upload failed off its page",
        lasting: true,
      });
    }
  });

  return {
    userId,
    chapterId,
    batch,
    device,
    setOnScreen: (next) => {
      onScreen = next;
      if (next && failureToast !== null) {
        app.dismissToast(failureToast);
        failureToast = null;
      }
    },
    ended: () => ended,
    end: () => {
      if (ended) return;
      ended = true;
      // Not every way out asks first: another tab or device can switch too.
      const lost = batch.unsaved();
      if (lost > 0) {
        app.errorToast({
          line: toastLine(
            "Backwork upload stopped",
            `${W.files(lost)} didn't upload.`,
          ),
          track: "backwork: upload stopped",
        });
      }
      batch.stop();
      app.onEnd?.();
    },
  };
}

/** The ways out of an account or a chapter that drop an upload. */
export type BackworkDrop = "switch" | "sign-out" | "delete-account";

/** What one drops, for its question; null when nothing would be lost. */
export function backworkDropLine(
  unsaved: number,
  action: BackworkDrop,
): string | null {
  if (unsaved === 0) return null;
  const doing = {
    switch: "Switching chapters",
    "sign-out": "Signing out",
    "delete-account": "Deleting your account",
  }[action];
  return unsaved === 1
    ? `1 backwork file isn't uploaded yet. ${doing} drops it.`
    : `${unsaved} backwork files aren't uploaded yet. ${doing} drops them.`;
}
