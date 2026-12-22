/**
 * `NetworkState` for React Native.
 *
 * Production chat injects `createMonitorNetworkState(connectionMonitor)` —
 * one `expo-network` subscription (the monitor's) plus the `/health` poll.
 * `createExpoNetworkState` remains the documented RN trap and the pin in
 * `adapters.spec.ts`: omitting `net` silently falls back to
 * `browserNetworkState`, whose probe is:
 *
 * ```ts
 * typeof navigator !== "undefined" && navigator.onLine === false
 * ```
 *
 * React Native defines a `navigator` global but no `onLine` property, so that
 * expression evaluates `undefined === false` → `false`: the browser adapter
 * reports **permanently online** on device. Every offline gate in `chat-core`
 * reads through this port, so the failure is not a missing signal but an
 * actively wrong one.
 *
 * The port is synchronous; both adapters cache. Unknown counts as **online** —
 * a false "offline" would strand sends in the outbox.
 */

import type { NetworkState } from "@repo/chat-core/adapters";
import type { ConnectionMonitor } from "@/lib/connection/monitor";

export interface PrimeableNetworkState extends NetworkState {
  /** Reads the current connectivity once, to seed the cache before first use. */
  prime(): Promise<void>;
}

/**
 * Chat `NetworkState` backed by the process connection monitor (#1072).
 *
 * One `expo-network` subscription for the app (the monitor's). `isOffline()`
 * is the monitor's OFFLINE — link down, or three failed `/health` probes —
 * so a dead API with the link up queues instead of POSTing a failed bubble,
 * and a health recovery with no link flip still emits `online=true` for
 * `flushOutbox`. `DEGRADED` is not offline: a slow or once-failed probe
 * must still send.
 *
 * `prime()` starts the monitor (idempotent). Unknown stays online, matching
 * the port contract and the monitor's own optimistic default.
 */
export function createMonitorNetworkState(
  monitor: Pick<ConnectionMonitor, "get" | "subscribe" | "start">,
): PrimeableNetworkState {
  return {
    async prime() {
      monitor.start();
    },

    isOffline() {
      return monitor.get() === "OFFLINE";
    },

    subscribe(onChange) {
      let lastOffline = monitor.get() === "OFFLINE";
      return monitor.subscribe((state) => {
        const nextOffline = state === "OFFLINE";
        if (nextOffline === lastOffline) return;
        lastOffline = nextOffline;
        onChange(!nextOffline);
      });
    },
  };
}
