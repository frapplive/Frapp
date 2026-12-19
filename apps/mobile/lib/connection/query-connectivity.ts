/**
 * Teaches TanStack Query about connectivity and foregrounding.
 *
 * ## The gap this closes
 *
 * Nothing in this app wired `onlineManager` or `focusManager`, and
 * `lib/frapp-client.tsx` sets `refetchOnWindowFocus: false`. The consequence was
 * written down three separate times, each next to a control added to work
 * around it:
 *
 * - `components/state-block.tsx` — "`ErrorState` takes an explicit `onRetry`
 *   because … nothing wires `onlineManager`. Without a retry control a blip at
 *   launch leaves a screen dead until a force-quit."
 * - `app/(app)/(tabs)/index.tsx` and `app/(app)/events.tsx` — the same reasoning, in
 *   full, above their retry buttons.
 *
 * With both managers wired, `refetchOnReconnect` (a TanStack default) starts
 * firing and `spec/ui/resilience/caching.md`'s invalidation rows — "Network
 * reconnect → All queries" and "Window focus → All stale queries" — are
 * delivered rather than merely specified. A *server* error is a different
 * case, which no amount of connectivity signalling fixes: a list recovers from
 * one by a pull (#3385), and the explicit retry controls stay as the way out a
 * member can see.
 *
 * ## Why `focusManager` is driven by `AppState`, not window focus
 *
 * There is no window. `AppState`'s `"active"` is the mobile equivalent of a tab
 * regaining focus, and it is already how `use-is-api-authenticated.ts` refreshes
 * its token read.
 *
 * ## Focus returns when the network does, not when the app does (#3747)
 *
 * iOS tears down a suspended app's sockets. Bound straight to `AppState`, focus
 * came back the instant the app did, and that one edge fired every stale
 * query's focus refetch and resumed every retry the background had parked.
 * They all went out on the dead pooled connection and failed together within
 * ~500ms of the resume (NSURLError -1005; FRAPP-MOBILE-1…E, F, J). A query
 * gets one retry, so it had none left; a mark-read had none at all.
 *
 * So `background` drops focus as before, but focus comes back only once the
 * connection monitor's first foreground probe has its verdict
 * (`monitor.onResumeSettled`). TanStack's retryer will not continue while
 * unfocused, so a request that dies on the suspended socket in that window
 * parks its retry until the verdict is in. The verdict is an answer or a
 * failure that counts. On an answer the focus refetch and the parked retries
 * go out on a connection that works. On a counted failure they go out too,
 * into whatever `onlineManager` now says: paused while OFFLINE, attempted
 * while DEGRADED, which is still "online" (see `publish` below). Holding focus until an answer instead would
 * hold it, and every `refetchInterval` poll with it, for a whole API outage.
 *
 * The wait is the probe, not a timer: up to two probes, each with a 5s
 * timeout and `CONFIRM_RETRY_MS` apart when the first fails, so about 12s at
 * worst, longer if the link drops meanwhile (the monitor's
 * `LINK_DOWN_GRACE_MS`, then a probe). For that long a `refetchInterval` poll
 * skips its ticks, since TanStack doesn't poll unfocused. A fresh request is
 * not held back, because focus gates only refetches, polls and retries.
 *
 * ## A recovery re-sends what the outage left hanging (FRAPP-MOBILE-2C)
 *
 * A phone back from the background can have its link up and nothing getting
 * through for a minute or more (2026-12-19: every host, the API, Sentry and
 * PostHog alike, for about 75s). Every read sent in that window waits out its
 * whole limit (`REQUEST_TIMEOUT_MS`, 15s for a read) on a connection that will
 * never answer, and a read already failed waits its retry delay. When the
 * monitor goes from DEGRADED or OFFLINE back to ONLINE, a screen still on its
 * skeleton gets its read sent again at once on a connection that now works
 * (`resendStuckReads`). That is what takes the open channel off its skeleton
 * within a recheck of the network returning, rather than one request limit
 * later. TanStack's own reconnect refetch does not do it: it joins a request
 * in flight for a query with no data, and it runs only on an OFFLINE edge,
 * not on DEGRADED's.
 *
 * Only a read out for `STUCK_READ_MS` or longer is replaced. A read sent a
 * moment ago, on a connection that may already work, is left to answer: one
 * missed probe on a slow link flips DEGRADED and back within a recheck, and
 * restarting every read on that flip would hold a skeleton up longer, not
 * shorter. A screen that already shows rows keeps them while its read runs
 * out, so only reads with nothing to show are replaced (`cancelUnloadedReads`,
 * shared with the pull to refresh).
 *
 * Wiring is idempotent and reversible — `bindQueryConnectivity` returns its own
 * teardown so a spec can unwire between cases.
 */

import { AppState, type AppStateStatus } from "react-native";
import {
  focusManager,
  onlineManager,
  type Query,
  type QueryClient,
} from "@tanstack/react-query";
import { cancelUnloadedReads } from "@repo/hooks";
import {
  connectionMonitor,
  type ConnectionMonitor,
  type MonitorDeps,
} from "./monitor";

/**
 * A read out this long when the network is proven back is taken as stuck on
 * the outage. Healthy reads answer well inside it (staging channel opens:
 * p95 1.4s, 2026-12-17), and the shortest outage that counts a failure,
 * a `/health` probe's 5s timeout, is no shorter.
 */
export const STUCK_READ_MS = 5_000;

/** When each query's current request went out, for `resendStuckReads`. */
const requestSentAt = new WeakMap<Query, number>();

function trackRequestStarts(client: QueryClient): () => void {
  return client.getQueryCache().subscribe((event) => {
    if (event.type === "updated" && event.action.type === "fetch") {
      requestSentAt.set(event.query, Date.now());
    }
  });
}

/**
 * Sends again every read a mounted screen has nothing to show for because
 * the outage held it: one still out after `STUCK_READ_MS`, or one that failed
 * with no answer. A read that got an answer, even a refusal, is left alone:
 * only a request that never heard back fails with a `TypeError`
 * (`RequestTimeoutError`, React Native's own "Network request failed";
 * `@repo/api-sdk`'s client). A read whose start was never seen (it went out
 * before the binding) counts as out long enough.
 */
export async function resendStuckReads(client: QueryClient): Promise<void> {
  const cutoff = Date.now() - STUCK_READ_MS;
  const hung = await cancelUnloadedReads(
    client,
    ["fetching", "paused"],
    (query) => (requestSentAt.get(query) ?? 0) <= cutoff,
  );
  const resend = new Set<Query>(hung);
  for (const query of client.getQueryCache().findAll({ type: "active" })) {
    if (
      query.state.status === "error" &&
      query.state.fetchStatus === "idle" &&
      query.state.error instanceof TypeError
    ) {
      resend.add(query);
    }
  }
  if (resend.size === 0) return;
  try {
    await client.refetchQueries({
      type: "active",
      predicate: (query) => resend.has(query),
    });
  } catch {
    // Each query reports its own failure; nothing to add here.
  }
}

export function bindQueryConnectivity(
  monitor: ConnectionMonitor = connectionMonitor,
  appState: MonitorDeps["appState"] = AppState,
  // The product client, passed in rather than imported: `lib/query-client.ts`
  // reads `@repo/hooks` at load, and every screen that reads the connection
  // would load it too. Without one, nothing is re-sent on recovery.
  client?: QueryClient,
): () => void {
  // DEGRADED is deliberately "online": requests are slow or intermittent, not
  // impossible, and telling TanStack the app is offline would pause every
  // retry exactly when a retry is what would recover it.
  const publish = () => onlineManager.setOnline(monitor.get() !== "OFFLINE");
  publish();
  const untrackRequests = client ? trackRequestStarts(client) : () => {};
  let last = monitor.get();
  const unsubscribeOnline = monitor.subscribe((next) => {
    const recovered = last !== "ONLINE" && next === "ONLINE";
    last = next;
    // Before `publish`, so the stuck reads are picked while they still look
    // stuck: going online resumes a paused read, and the resend replaces it.
    if (recovered && client) void resendStuckReads(client);
    publish();
  });

  // `inactive` is iOS Control Center and the app switcher, not a background:
  // treating it as unfocused drops focus on every notification-shade pull,
  // which would stop a host's 10s attendance poll mid-check-in.
  // `app/(app)/study.tsx` draws the same line for its session heartbeat:
  // "Backgrounded means `background` — **not** 'anything but active'."
  const refocusIfSettled = (
    current: AppStateStatus | null | undefined = appState.currentState,
  ) => {
    if (current === "background") return;
    if (monitor.resumePending()) return;
    focusManager.setFocused(true);
  };
  const unsubscribeResume = monitor.onResumeSettled(() => refocusIfSettled());

  // Settle focus from where things stand. Bound in the background (a launch
  // straight there, for a notification or a headless task), focus is off
  // explicitly: TanStack's default reads as focused on a device, which would
  // let the first resume fire before the probe. Bound in the foreground, a
  // rebind can land mid-resume after the last binding's listener is gone
  // (Fast Refresh remounts the runtime), and this hands focus back.
  if (appState.currentState === "background") focusManager.setFocused(false);
  else refocusIfSettled();

  const subscription = appState.addEventListener(
    "change",
    (next: AppStateStatus) => {
      if (next === "background") {
        focusManager.setFocused(false);
        return;
      }
      // Usually still pending here, because the monitor has just started its
      // foreground probe (or hasn't seen this event yet, so it is still
      // suspended); then `onResumeSettled` refocuses. Not pending when the
      // monitor isn't running, or for `inactive` → `active`.
      refocusIfSettled(next);
    },
  );

  return () => {
    untrackRequests();
    unsubscribeOnline();
    unsubscribeResume();
    subscription.remove();
  };
}
