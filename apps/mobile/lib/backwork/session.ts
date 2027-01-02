import { AppState } from "react-native";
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
import { MemberFacingError, failureLine } from "@repo/hooks/error-copy";
import { dismissToast, errorToast } from "@repo/ui/phone/toast";
import { toastLine } from "@repo/validation";
import { ask } from "@/lib/ask";
import { onReturnFromBackground } from "@/lib/return-from-background";
import { getSupabaseClient, readPersistedSession } from "@/lib/supabase";
import { trackUpload } from "@/lib/uploads-in-flight";
import {
  phoneBackworkDevice,
  type PhoneDevice,
  type PhoneFile,
} from "./device";
import { backworkReader } from "./reader";

/**
 * The phone's Backwork upload: one, for the account and chapter in use.
 *
 * It outlives the page on purpose: files keep going up while the member is
 * elsewhere in the app, and coming back shows the same list. It ends with its
 * account and chapter (`useEndBackworkUpload` in
 * `frapp/resources/backwork-reader.tsx`), and an ended one sends nothing
 * more and says once how many files it dropped, never which.
 */
type BackworkSession = {
  key: string;
  batch: BackworkBatch<PhoneFile>;
  device: PhoneDevice;
  /** Whether its page is open; off it, a failure is said in a toast. */
  setOnScreen: (onScreen: boolean) => void;
  end: () => void;
};

type Opened = {
  userId: string;
  chapterId: string;
  client: FrappClient;
  queryClient: QueryClient;
};

/** What the phone cut off while it was away has failed by now. */
const SETTLED_MS = 2_000;

const keyOf = ({ userId, chapterId }: Pick<Opened, "userId" | "chapterId">) =>
  `${userId}:${chapterId}`;

function createSession(opened: Opened): BackworkSession {
  const { userId, chapterId, client, queryClient } = opened;
  let ended = false;
  let onScreen = false;
  const calls = backworkCalls({ client, queryClient, chapterId });
  const device = phoneBackworkDevice({
    reader: backworkReader,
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
  const batch = new BackworkBatch<PhoneFile>({
    device,
    calls: () => calls,
    guard: async () => {
      const supabase = getSupabaseClient();
      const live = supabase && (await readPersistedSession(supabase));
      if (ended || (live && live.user.id !== userId)) {
        throw new MemberFacingError(
          "You switched chapters or accounts, so this one wasn't uploaded.",
        );
      }
    },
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

  const failedNow = () =>
    batch.getState().items.filter(({ stage }) => stage === "failed");
  let failed = new Set<string>();
  let failureToast: number | null = null;
  /** Holds a restart to update back while anything would be lost. */
  let release: (() => void) | null = null;
  batch.subscribe(() => {
    const unsaved = !ended && batch.unsaved() > 0;
    if (unsaved && !release) {
      void trackUpload(
        () =>
          new Promise<void>((done) => {
            release = done;
          }),
      );
    } else if (!unsaved && release) {
      release();
      release = null;
    }
    const now = new Set(failedNow().map(({ id }) => id));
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

  // The phone stops a left app and cuts its connections, so what failed while
  // it was away only needed the member back.
  let before = new Set<string>();
  const leaving = AppState.addEventListener("change", (next) => {
    if (next === "background") before = new Set(failed);
  });
  const stopListening = onReturnFromBackground(() => {
    setTimeout(() => {
      for (const { id, retryable } of failedNow()) {
        if (retryable && !before.has(id)) batch.retry(id);
      }
    }, SETTLED_MS);
  });

  return {
    key: keyOf(opened),
    batch,
    device,
    setOnScreen: (next) => {
      onScreen = next;
      if (next && failureToast !== null) {
        dismissToast(failureToast);
        failureToast = null;
      }
    },
    end: () => {
      ended = true;
      leaving.remove();
      stopListening();
      const lost = batch.unsaved();
      if (lost > 0) {
        errorToast({
          line: toastLine(
            "Backwork upload stopped",
            `${W.files(lost)} didn't upload.`,
          ),
          track: "backwork: upload stopped",
        });
      }
      batch.stop();
      device.close();
    },
  };
}

let current: BackworkSession | null = null;

/** This account and chapter's upload, made on first use. */
export function backworkSession(opened: Opened): BackworkSession {
  if (current?.key !== keyOf(opened)) {
    endBackworkUpload();
    current = createSession(opened);
  }
  return current!;
}

export function endBackworkUpload(): void {
  current?.end();
  current = null;
}

/** Ends an upload that isn't this account and chapter's. */
export function endOtherBackworkUploads(
  now: Pick<Opened, "userId" | "chapterId">,
): void {
  if (current && current.key !== keyOf(now)) endBackworkUpload();
}

/**
 * Asks before a chapter switch or a sign-out drops files that aren't uploaded
 * yet; true at once when none would be.
 */
export async function confirmDropUploads(
  action: "switch" | "sign-out",
): Promise<boolean> {
  const n = current?.batch.unsaved() ?? 0;
  if (n === 0) return true;
  return ask({
    title: W.dropTitle,
    body: `${W.files(n)} ${n === 1 ? "isn't" : "aren't"} uploaded yet.`,
    confirmLabel: action === "switch" ? W.dropSwitch : W.dropSignOut,
    destructive: true,
  });
}
