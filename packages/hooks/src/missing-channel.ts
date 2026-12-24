"use client";

import { useEffect, useState } from "react";

/** What is known of a channel the member's list lacks. */
export type MissingChannel =
  /** The list is being read again. */
  | "asking"
  /** It didn't load, so nothing says the channel is gone. */
  | "failed"
  /** A list read since the channel was asked for lacks it too. */
  | "gone";

/** `useChannels()`, as far as this reads it. */
export interface ChannelListRead {
  dataUpdatedAt: number;
  errorUpdatedAt: number;
  refetch: () => unknown;
}

/**
 * Reads the channel list again when it lacks the channel a screen was opened
 * for, and says what that settled, for both apps.
 *
 * A list can only be older than the channel: a conversation New message just
 * started (#6989), a channel the member was just added to, and a notification
 * is exactly when that happens. So only a list read since `lacking` was asked
 * for says it is gone, and a read that failed says nothing about it (#8993).
 * Both are told from the list's own times, which change in the same render as
 * its rows, so a channel that is there is never called gone first.
 *
 * `lacking` is null while the list has it or hasn't loaded.
 */
export function useMissingChannel(
  lacking: string | null,
  { dataUpdatedAt, errorUpdatedAt, refetch }: ChannelListRead,
): MissingChannel {
  const now = { lacking, dataUpdatedAt, errorUpdatedAt };
  const [asked, setAsked] = useState(now);
  if (asked.lacking !== lacking) setAsked(now);
  useEffect(() => {
    if (lacking !== null) void refetch();
  }, [lacking, refetch]);
  if (asked.lacking !== lacking) return "asking";
  if (dataUpdatedAt !== asked.dataUpdatedAt) return "gone";
  return errorUpdatedAt !== asked.errorUpdatedAt ? "failed" : "asking";
}
