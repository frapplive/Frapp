"use client";

import { BACKWORK_WORDS, type BackworkLibrary } from "@repo/hooks";
import { ErrorCard } from "@repo/ui/web/error-card";

/** Backwork's card for a read that failed, wherever Resources lists it. */
export function BackworkFailed({ library }: { library: BackworkLibrary }) {
  return (
    <ErrorCard
      title={BACKWORK_WORDS.cantLoad}
      error={library.error}
      retrying={library.retrying}
      onRetry={library.retry}
    />
  );
}
