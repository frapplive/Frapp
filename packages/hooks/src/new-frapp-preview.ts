"use client";

import { useCallback } from "react";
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
 * `spec/ui/cutover.md`), for both apps. Since 2026-12-10 the API answers
 * `allowed: true` for every account; when it is false no switch is drawn.
 */
export type NewFrappPreview = components["schemas"]["NewFrappPreviewDto"];

/** The API's refusal to turn the preview on (no longer sent since 2026-12-10). */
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
 * does: an account the API refuses is told so, a signed-out session and the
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

/** A read as {@link newFrappHandoff} weighs it: TanStack Query's own fields. */
type HandoffRead = {
  isPending: boolean;
  isError?: boolean;
  fetchStatus: "fetching" | "paused" | "idle";
  data?: unknown;
};

/**
 * What one of today's screens does with an old link while the new Frapp may
 * take it over (#7412; `spec/behavior/events.md` § Old event and check-in
 * links), the one rule both apps' hand-offs read:
 * - `handoff`: the switch answered on (and, with `target`, the thing the
 *   new page opens read in the active chapter), so the new page takes it;
 * - `hold`: draw nothing and send nothing while either read is on its way;
 * - `show`: today's screen. The switch is off, or a read failed, or it is
 *   paused offline, which would otherwise hold the screen until the
 *   connection came back.
 *
 * `target` lets a phone hand-off wait for the event, so one in another of
 * the member's chapters stays on today's screen, which offers the switch
 * to that chapter (#4767).
 */
export function newFrappHandoff(
  preview: HandoffRead & { data?: { on?: boolean } | undefined },
  target?: HandoffRead,
): "show" | "hold" | "handoff" {
  const waiting = (read: HandoffRead) =>
    read.data === undefined &&
    read.isPending &&
    !read.isError &&
    read.fetchStatus !== "paused";
  if (preview.data?.on !== true) return waiting(preview) ? "hold" : "show";
  if (!target || target.data !== undefined) return "handoff";
  return waiting(target) ? "hold" : "show";
}

/**
 * Turns the viewer's new Frapp preview on or off. Every signed-in account can
 * since 2026-12-10.
 *
 * A write that fails reads the switch again: the cached answer may be what was
 * wrong, and each app's gate acts on the read.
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

/**
 * The new Frapp's first-time notice (#6484; `spec/ui/cutover.md` § The
 * preview switch), for both apps' new shells: `due` while the switch is on
 * and the account hasn't closed the notice, on any device.
 *
 * `close` hides it at once, by marking the cached answer seen, and records it
 * on the account. A write that fails isn't read again (that would bring the
 * notice straight back); the next read of the switch from the API (a new
 * session, or another write that re-reads it) shows it once more, so nothing
 * is lost. An API from before the mark answers no `notice_seen`,
 * which is never due.
 */
export function useNewFrappNotice(): { due: boolean; close: () => void } {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const preview = useNewFrappPreview();
  const { mutate } = useMutation({
    mutationKey: ["user", "new-frapp-notice-seen"],
    mutationFn: async (): Promise<NewFrappPreview> => {
      const { data, error } = await client.PUT("/v1/users/me/new-frapp", {
        body: { notice_seen: true },
      });
      if (error !== undefined || data === undefined) throw error;
      return data;
    },
  });
  const due = preview.data?.on === true && preview.data.notice_seen === false;
  const close = useCallback(() => {
    queryClient.setQueryData<NewFrappPreview>(
      newFrappPreviewQueryKey(),
      (current) => (current ? { ...current, notice_seen: true } : current),
    );
    mutate();
  }, [queryClient, mutate]);
  return { due, close };
}
