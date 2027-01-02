import { useEffect, useState, useSyncExternalStore } from "react";
import type { RealtimeTransportStatus } from "@repo/validation";

/**
 * The realtime transport of the chat that is open right now, or `null` when
 * no chat is. The web can have two open at once; they share one connection,
 * and the one that is worse off is the one worth saying.
 *
 * The open chat reports it here, and the one connection indicator reads it
 * (`connectionIndicator` in `@repo/validation`,
 * `spec/ui/resilience/connection-state.md` § One indicator). That is what lets a
 * chat stop drawing its own transport pill beside the app-wide one: it hands
 * its status to the indicator that is already on screen, which decides whether
 * the transport or the app connection is the thing worth saying.
 *
 * A module store rather than a context, because the reporter (a chat screen)
 * sits deep inside the tree and the reader (the app-wide indicator) sits
 * above it, or beside it in a portal, on both surfaces.
 */

/** What each open chat last said. */
const reports = new Map<symbol, RealtimeTransportStatus>();
let current: RealtimeTransportStatus | null = null;
const listeners = new Set<() => void>();

const WORST_FIRST = ["offline", "polling", "reconnecting", "live"] as const;

function report(chat: symbol, status: RealtimeTransportStatus | null): void {
  if (status === null) reports.delete(chat);
  else reports.set(chat, status);
  const said = new Set(reports.values());
  const next = WORST_FIRST.find((each) => said.has(each)) ?? null;
  if (next === current) return;
  current = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function snapshot(): RealtimeTransportStatus | null {
  return current;
}

/** Read the open chat's transport status; `null` when no chat is open. */
export function useOpenChatTransport(): RealtimeTransportStatus | null {
  return useSyncExternalStore(subscribe, snapshot, () => null);
}

/**
 * Report this chat's transport status while the caller is mounted, and clear
 * it on unmount. Pass `null` while the chat has no channel yet.
 */
export function useReportOpenChatTransport(
  status: RealtimeTransportStatus | null,
): void {
  const [chat] = useState(() => Symbol("open chat"));
  useEffect(() => report(chat, status), [chat, status]);
  useEffect(() => () => report(chat, null), [chat]);
}

/** Test seam: reset the store between specs. */
export function resetOpenChatTransportForTests(): void {
  for (const chat of [...reports.keys()]) report(chat, null);
}
