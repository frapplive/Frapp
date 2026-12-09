import { useCallback, useRef, useState } from "react";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  selectDownloadUrl,
  useDocumentDownloadUrl,
  useFetchBackworkResource,
} from "@repo/hooks";
import type { AskSource } from "@repo/validation";
import { asRoute, openHref } from "@/lib/href";
import { notificationHref } from "@/lib/notifications/targets";
import { askSourceOpening } from "./source-route";

/**
 * Opens an Ask source on the phone, the same thing from wherever an answer
 * is drawn: today's Ask sheet and a channel's `@Frapp` turn
 * (`components/ask/use-ask-turns.tsx`), an answer posted to a channel
 * (`components/chat/ask-answer-card.tsx`), and the new tree's Ask page
 * (`frapp/ask/ask-screen.tsx`, 3E5, #7366). It lives here, outside
 * `components/`, so the new tree can use it across the fence.
 *
 * `owner` names what the source belongs to (a turn's id, a message's id), so
 * the chip that is opening and the row that failed can each say so.
 *
 * A document or a backwork file fetches a fresh signed link and opens it in
 * the in-app browser over wherever the member is. Anything else is a screen:
 * `leave` runs first, then the screen opens. `pathFor` lets a caller name its
 * own screen for a source (the new tree's places); a source it answers
 * `null` for opens today's screen (`askSourceOpening`).
 */
export function useAskSourceOpener(
  leave?: () => void,
  pathFor?: (source: AskSource) => string | null,
): {
  open: (owner: string, source: AskSource) => Promise<void>;
  /** `<owner>:<source id>` while a document's link is fetched. */
  openingKey: string | null;
  /** The owner whose source didn't open. */
  failedOwner: string | null;
  clearNotice: () => void;
} {
  const router = useRouter();
  const openDocument = useDocumentDownloadUrl();
  const fetchBackwork = useFetchBackworkResource();
  const [openingKey, setOpeningKey] = useState<string | null>(null);
  const [failedOwner, setFailedOwner] = useState<string | null>(null);
  const presenting = useRef(false);

  const open = useCallback(
    async (owner: string, source: AskSource) => {
      const opening = askSourceOpening(source);
      if (!opening) return;
      if (opening.kind === "route") {
        leave?.();
        const path = pathFor?.(source) ?? notificationHref(opening.target);
        openHref(router, asRoute(path));
        return;
      }
      // One browser at a time: iOS rejects a second presentation.
      if (presenting.current) return;
      presenting.current = true;
      setFailedOwner(null);
      setOpeningKey(`${owner}:${source.id}`);
      try {
        const url = selectDownloadUrl(
          opening.kind === "backwork"
            ? // A fresh signed link, fetched now, as the library's own
              // Download does (#5209): the answer never carries one.
              await fetchBackwork(opening.backworkId)
            : await openDocument.mutateAsync(opening.documentId),
        );
        if (!url) {
          setFailedOwner(owner);
          return;
        }
        await WebBrowser.openBrowserAsync(url);
      } catch {
        setFailedOwner(owner);
      } finally {
        presenting.current = false;
        setOpeningKey(null);
      }
    },
    [leave, pathFor, openDocument, fetchBackwork, router],
  );
  const clearNotice = useCallback(() => setFailedOwner(null), []);
  return { open, openingKey, failedOwner, clearNotice };
}
