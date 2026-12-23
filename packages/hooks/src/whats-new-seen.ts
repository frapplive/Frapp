"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isLaterReleaseNoteVersion } from "@repo/validation";
import { useFrappClient } from "./use-frapp-client";
import {
  whatsNewSeenQuery,
  whatsNewSeenQueryKey,
  type WhatsNewSeen,
} from "./whats-new-seen-query";

/**
 * How long a host waits for the account before it decides on the device's
 * marker alone, as it did before #4043. A slow network delays What's new by
 * this much at most.
 */
export const WHATS_NEW_ACCOUNT_WAIT_MS = 4000;

export interface AccountWhatsNewSeen {
  /** True once the answer is in, failed, is paused offline, or took too long. */
  readonly settled: boolean;
  /**
   * The account's version, `null` when no device has recorded one, or
   * `undefined` when it couldn't be read: the device then goes by its own
   * marker.
   */
  readonly seen: string | null | undefined;
}

export function useAccountWhatsNewSeen(options?: {
  enabled?: boolean;
}): AccountWhatsNewSeen {
  const client = useFrappClient();
  const enabled = options?.enabled ?? true;
  const query = useQuery({
    ...whatsNewSeenQuery(client),
    enabled,
  });
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const timer = setTimeout(() => setWaited(true), WHATS_NEW_ACCOUNT_WAIT_MS);
    return () => clearTimeout(timer);
  }, [enabled]);
  const known = query.status === "success";
  return {
    settled:
      known ||
      query.status === "error" ||
      query.fetchStatus === "paused" ||
      waited,
    seen: known ? (query.data?.seen_version ?? null) : undefined,
  };
}

/**
 * Tells the account a device showed What's new up to `version`. Best effort:
 * a failure only means another device may open the same notes once, as it
 * did before #4043, so the UI never surfaces it, and it keeps each app's
 * default retry policy for mutations. A version the cached answer already
 * holds is not sent again, so reopening What's new costs no request.
 */
export function useRecordWhatsNewSeen() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["user", "record-whats-new-seen"],
    mutationFn: async (version: string): Promise<WhatsNewSeen> => {
      const cached = queryClient.getQueryData<WhatsNewSeen>(
        whatsNewSeenQueryKey(),
      );
      if (
        cached &&
        !isLaterReleaseNoteVersion(version, cached.seen_version ?? null)
      ) {
        return cached;
      }
      const { data, error } = await client.PUT("/v1/users/me/whats-new", {
        body: { seen_version: version },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(whatsNewSeenQueryKey(), data);
    },
  });
}
