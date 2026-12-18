import type { QueryClient } from "@tanstack/react-query";
import { taskKeys } from "./use-tasks";

/**
 * The dashboard query prefix each chat-written record's page reads, the same
 * prefix the page's own create hook invalidates: `useCreateTask`
 * (`taskKeys.all`), `useCreateServiceEntry` (`["service-entries"]`) and
 * `useAdjustPoints` (`invalidatePointReads`, `["points"]`). Unscoped by chapter on purpose:
 * chat-core's result doesn't carry one, and a chapter switch clears the cache
 * anyway.
 *
 * `/task`, `/hours log`, `/points` and the composer's + menu forms write
 * through chat-core's `apiClient.POST`, so those hooks' `onSuccess` never runs
 * for them and the page beside chat kept its old list (#3912). `/event`
 * refreshes the calendar's lists (`eventsQueryKey`'s `["events"]`) since
 * #7090: web's Events page also refetches on every `events` insert over
 * Realtime (`useRealtimeTable` in `events-page.tsx`), but the phone listens
 * for none, so its Events and Calendar kept the old list after the new
 * plus's Event. On web it costs one refetch. `/rush` is left out: web has no
 * candidate list to go stale, only per-card detail queries.
 */
const RECORD_QUERY_PREFIX = {
  task: taskKeys.all,
  event: ["events"],
  hours: ["service-entries"],
  points: ["points"],
} as const satisfies Record<string, readonly unknown[]>;

export type ChatRecordKind = keyof typeof RECORD_QUERY_PREFIX;

/** The kind a slash command writes, or `null` when no page reads it. */
export function chatRecordKindForCommand(
  commandName: string,
): ChatRecordKind | null {
  return Object.hasOwn(RECORD_QUERY_PREFIX, commandName)
    ? (commandName as ChatRecordKind)
    : null;
}

/**
 * The kind a card waiting in the composer makes when it is sent (#8187):
 * a task or an event is made on Send, so its page refreshes as after the
 * plus's form did; a shared or other card makes nothing new.
 */
export function chatRecordKindForCard(card: {
  send: { via: string };
}): ChatRecordKind | null {
  return card.send.via === "task" || card.send.via === "event"
    ? card.send.via
    : null;
}

/**
 * Run a chat write and refresh the page it lands on. It refreshes on `ok`,
 * which includes `unconfirmed` (a lost answer may still have committed), and
 * when the write throws, since chat-core's bookkeeping can fail after the
 * request went out and the shell reads that as unconfirmed too. A definite
 * refusal refreshes nothing. A refetch of a page that didn't change costs one
 * request.
 */
export async function withChatRecordRefresh<T extends { ok: boolean }>(
  queryClient: QueryClient,
  kind: ChatRecordKind | null,
  write: () => Promise<T>,
): Promise<T> {
  const refresh = () => {
    if (kind) {
      void queryClient.invalidateQueries({
        queryKey: RECORD_QUERY_PREFIX[kind],
      });
    }
  };
  let result: T;
  try {
    result = await write();
  } catch (error) {
    refresh();
    throw error;
  }
  if (result.ok) refresh();
  return result;
}
