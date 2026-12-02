"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { ERROR_CARD_WORDS } from "@repo/validation";
import {
  STALE_CHUNK_DESCRIPTION,
  isChunkLoadError,
} from "@/lib/chunk-load-error";
import { useNetwork } from "@/lib/providers/network-provider";
import { GateFrame } from "../gate/gate-frame";
import { Pane, PaneBody } from "../ui/pane";
import { ErrorCard } from "../ui/states";

export const FRAPP_ERROR_WORDS = {
  label: "Something went wrong",
  broke: "Something broke on our side",
  brokeLine: "The error has been reported. Trying again usually clears it.",
  offline: "This page couldn't load",
  offlineLine: "You're offline. Try again once you're back.",
  reload: "Reload",
} as const;

/**
 * The new Frapp's own error page (#6447 review): a page that throws inside
 * the new tree lands here, in the new look and under the new tree's own
 * providers, never on today's error page and stylesheet.
 *
 * Its rules are today's (`app/error.tsx`): a stale chunk offers a reload,
 * since a retry re-renders into the same memoised failure, but only on a
 * working link, because a reload with none swaps the tab for the browser's
 * offline page. The link is read from the connection state where the
 * provider is mounted, and from the browser where the error took the
 * provider with it (the layout's own boundary sits above it).
 *
 * `inShell`: the page's boundary, drawn as a pane beside the sidebar. Above
 * the layout there is no shell, so it draws its own window.
 */
export function FrappError({
  error,
  retry,
  inShell,
}: {
  error: Error & { digest?: string };
  retry: () => void;
  inShell: boolean;
}) {
  const { linkOnline } = useNetwork();
  const online =
    linkOnline && (typeof navigator === "undefined" || navigator.onLine);
  const chunk = isChunkLoadError(error);
  const reload = chunk && online;

  useEffect(() => {
    Sentry.captureException(error, { tags: { chunk_load_error: chunk } });
  }, [error, chunk]);

  const card = (
    <ErrorCard
      title={
        chunk && !online ? FRAPP_ERROR_WORDS.offline : FRAPP_ERROR_WORDS.broke
      }
      body={
        reload
          ? STALE_CHUNK_DESCRIPTION
          : chunk
            ? FRAPP_ERROR_WORDS.offlineLine
            : FRAPP_ERROR_WORDS.brokeLine
      }
      retryLabel={reload ? FRAPP_ERROR_WORDS.reload : ERROR_CARD_WORDS.retry}
      onRetry={() => (reload ? window.location.reload() : retry())}
    />
  );

  if (!inShell) {
    return <GateFrame label={FRAPP_ERROR_WORDS.label}>{card}</GateFrame>;
  }
  return (
    <Pane aria-label={FRAPP_ERROR_WORDS.label}>
      <PaneBody>{card}</PaneBody>
    </Pane>
  );
}
