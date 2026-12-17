import { useCallback, useRef, useState } from "react";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  selectDownloadUrl,
  useDocumentDownloadUrl,
  useFetchBackworkResource,
} from "@repo/hooks";
import type { AskSource } from "@repo/validation";
import { arrivalOf } from "@/frapp/flip-map";
import { currentPathname } from "@/lib/current-pathname";
import { asRoute, openHref } from "@/lib/href";
import { openArrival } from "@/lib/notifications/open-arrival";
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
 * `leave` runs first, then the screen opens. `openHere` lets a caller open
 * its own screen for a source (the new tree's places, by the shell's own
 * navigation, so a tab is gone down to and never pushed over itself): it
 * answers whether it did, and a source it didn't open opens the screen
 * `askSourceOpening` names, a route from before the flip (#6460), where the
 * flip map sends it (`arrivalOf`).
 */
export function useAskSourceOpener(
  leave?: () => void,
  openHere?: (source: AskSource) => boolean,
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
        if (openHere?.(source)) return;
        const arrival = arrivalOf(opening.target);
        if (arrival) openArrival(router, arrival, currentPathname());
        else openHref(router, asRoute(notificationHref(opening.target)));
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
    [leave, openHere, openDocument, fetchBackwork, router],
  );
  const clearNotice = useCallback(() => setFailedOwner(null), []);
  return { open, openingKey, failedOwner, clearNotice };
}
