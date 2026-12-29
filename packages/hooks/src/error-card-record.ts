"use client";

import { useEffect } from "react";
import { codeOf, responseStatusOf, statusOf } from "@repo/api-sdk";
import { getRecorder } from "@repo/observability/identified-posthog";

const listeners = new Set<() => void>();

/** Calls `listener` each time an error card is put in front of a member. */
export function onErrorCard(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Records that a member is looking at an error card, and why: the failure's
 * status and code, and the request it came from. Never the card's words, which
 * a screen may build from a name.
 */
export function useErrorCardRecord(error: unknown): void {
  const { name, requestId } = (error ?? {}) as Record<string, unknown>;
  const status = statusOf(error) ?? responseStatusOf(error);
  const code = codeOf(error) ?? (typeof name === "string" ? name : undefined);
  const request_id = typeof requestId === "string" ? requestId : undefined;
  useEffect(() => {
    const refused = status !== undefined && status >= 400 && status < 500;
    getRecorder()?.add({
      kind: "shown",
      name: "error-card",
      outcome: refused ? "refused" : "failed",
      code,
      request_id,
      facts: { status: status ?? "none" },
    });
    for (const listener of listeners) listener();
  }, [code, request_id, status]);
}
