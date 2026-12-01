"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  codeOf,
  isDefinitiveClientError,
  isServerBusy,
  responseStatusOf,
  statusOf,
  type components,
} from "@repo/api-sdk";
import {
  SERVER_BUSY_COPY,
  STATUS_ERROR_COPY,
  TRY_AGAIN,
} from "@repo/validation";
import { useFrappClient } from "./use-frapp-client";

/**
 * The viewer's new Frapp preview switch (cutover Stage 0, #6443;
 * `spec/ui/cutover.md`), for both apps. `allowed` is false for every account
 * not on the staging allowlist, and then no switch is drawn anywhere.
 */
export type NewFrappPreview = components["schemas"]["NewFrappPreviewDto"];

/** The API's refusal to turn the preview on for an account off the allowlist. */
export const NEW_FRAPP_NOT_ALLOWED = "new_frapp.not_allowed";

const FAILURE_TITLE = {
  open: "Couldn't open the new Frapp",
  leave: "Couldn't switch back",
} as const;

/**
 * What both apps say when the switch's write fails (`spec/ui/cutover.md`):
 * turning it on (`open`) and going back (`leave`). The one source of these
 * words, so web and the phone can't drift: web shows `${title}. ${body}`, the
 * phone's alert takes the two apart.
 *
 * The body follows what failed. Only a write that may not have reached the
 * API, or that the server failed to answer (no response, a 5xx, a proxy
 * timeout), says to check the connection. A refusal the API decided never
 * does: an account off the allowlist is told so, a signed-out session and the
 * throttler's limit read as `errorCopy` words them everywhere, and so does a
 * server too busy to take the request. Any other 4xx gets a plain line that
 * blames nothing, because the shared map's lines for those statuses are about
 * roles and deleted things, which a preview switch has neither of.
 */
export function newFrappFailureCopy(
  kind: "open" | "leave",
  error: unknown,
): { title: string; body: string } {
  return { title: FAILURE_TITLE[kind], body: failureBody(error) };
}

function failureBody(error: unknown): string {
  if (codeOf(error) === NEW_FRAPP_NOT_ALLOWED) {
    return "This account can't preview the new Frapp.";
  }
  if (isServerBusy(error)) return SERVER_BUSY_COPY;
  const status = statusOf(error) ?? responseStatusOf(error);
  if (status === undefined || !isDefinitiveClientError(status)) {
    return "Check your connection and try again.";
  }
  if (status === 401 || status === 429) return STATUS_ERROR_COPY[status]!;
  return `Something went wrong. ${TRY_AGAIN}`;
}

/** Under the viewer's `["user", "me"]`, which profile edits match exactly. */
export const newFrappPreviewQueryKey = () =>
  ["user", "me", "new-frapp"] as const;

/**
 * The switch, read once a session: it changes only when the viewer flips it,
 * and that write updates the cache.
 */
export function useNewFrappPreview(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  return useQuery({
    queryKey: newFrappPreviewQueryKey(),
    queryFn: async ({ signal }): Promise<NewFrappPreview> => {
      const { data, error } = await client.GET("/v1/users/me/new-frapp", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    staleTime: Infinity,
    enabled: options?.enabled ?? true,
  });
}

/**
 * Turns the viewer's new Frapp preview on or off. Only an allowlisted account
 * can turn it on.
 *
 * A write that fails reads the switch again: the cached answer may be what was
 * wrong (an account taken off the allowlist mid-session still holds
 * `{ allowed: true, on: true }`), and each app's gate acts on the read.
 */
export function useSetNewFrappPreview() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["user", "set-new-frapp"],
    mutationFn: async (on: boolean): Promise<NewFrappPreview> => {
      const { data, error } = await client.PUT("/v1/users/me/new-frapp", {
        body: { on },
      });
      if (error !== undefined || data === undefined) throw error;
      return data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(newFrappPreviewQueryKey(), data);
    },
    onError: () => {
      void queryClient.invalidateQueries({
        queryKey: newFrappPreviewQueryKey(),
      });
    },
  });
}
