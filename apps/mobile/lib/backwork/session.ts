import { AppState } from "react-native";
import {
  BACKWORK_SWITCHED_COPY,
  backworkDropLine,
  createBackworkSession,
  type BackworkSession,
  type BackworkSessionOpened,
} from "@repo/hooks/backwork-session";
import { BACKWORK_UPLOAD_WORDS as W } from "@repo/hooks/backwork-upload";
import type { DropAction } from "@repo/hooks/drop-notice";
import { MemberFacingError } from "@repo/hooks/error-copy";
import { dismissToast, errorToast } from "@repo/ui/phone/toast";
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
 * The phone's Backwork upload (`@repo/hooks/backwork-session`): one, for the
 * account and chapter in use. `useEndBackworkUpload` in
 * `frapp/resources/backwork-reader.tsx` ends it with either.
 */
type PhoneSession = BackworkSession<PhoneFile, PhoneDevice>;
type Whose = Pick<BackworkSessionOpened, "userId" | "chapterId">;

/** What the phone cut off while it was away has failed by now. */
const SETTLED_MS = 2_000;

/** Holds a restart to update back while anything would be lost. */
function holdRestart() {
  let release: (() => void) | null = null;
  return (holding: boolean) => {
    release?.();
    release = null;
    if (!holding) return;
    void trackUpload(() => new Promise<void>((done) => (release = done)));
  };
}

/**
 * The phone stops a left app and cuts its connections, so what failed while
 * it was away only needed the member back.
 */
function retryOnReturn(batch: () => PhoneSession["batch"]): () => void {
  const failed = () =>
    batch()
      .getState()
      .items.filter(({ stage }) => stage === "failed");
  let before = new Set<string>();
  const leaving = AppState.addEventListener("change", (next) => {
    if (next === "background") before = new Set(failed().map(({ id }) => id));
  });
  const stopListening = onReturnFromBackground(() => {
    setTimeout(() => {
      for (const { id, retryable } of failed()) {
        if (retryable && !before.has(id)) batch().retry(id);
      }
    }, SETTLED_MS);
  });
  return () => {
    leaving.remove();
    stopListening();
  };
}

function createSession(opened: BackworkSessionOpened): PhoneSession {
  const session: PhoneSession = createBackworkSession<PhoneFile, PhoneDevice>(
    opened,
    {
      device: (reads) =>
        phoneBackworkDevice({ ...reads, reader: backworkReader }),
      guard: (ended) => async () => {
        const supabase = getSupabaseClient();
        const live = supabase && (await readPersistedSession(supabase));
        if (ended() || (live && live.user.id !== opened.userId)) {
          throw new MemberFacingError(BACKWORK_SWITCHED_COPY);
        }
      },
      errorToast,
      dismissToast,
      holdApp: holdRestart(),
      onEnd: () => {
        stopRetrying();
        session.device.close();
      },
    },
  );
  const stopRetrying = retryOnReturn(() => session.batch);
  return session;
}

let current: PhoneSession | null = null;

const isCurrent = ({ userId, chapterId }: Whose) =>
  current?.userId === userId && current.chapterId === chapterId;

/** This account and chapter's upload, made on first use. */
export function backworkSession(opened: BackworkSessionOpened): PhoneSession {
  if (!isCurrent(opened)) {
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
export function endOtherBackworkUploads(now: Whose): void {
  if (current && !isCurrent(now)) endBackworkUpload();
}

/** What leaving would drop, as a sentence; null when nothing would be lost. */
export const backworkDropNotice = (action: DropAction): string | null =>
  backworkDropLine(current?.batch.unsaved() ?? 0, action);

/**
 * Asks before a chapter switch or a sign-out drops files that aren't uploaded
 * yet; true at once when none would be.
 */
export async function confirmDropUploads(
  action: "switch" | "sign-out",
): Promise<boolean> {
  const body = backworkDropNotice(action);
  if (!body) return true;
  return ask({
    title: W.dropTitle,
    body,
    confirmLabel: action === "switch" ? W.dropSwitch : W.dropSignOut,
    destructive: true,
  });
}
