import { abortable } from "@repo/api-sdk/abort";
import type { NetworkState } from "./adapters";

/**
 * How long a request that got no answer waits to hear that the device went
 * offline. The request can fail a moment before the device says so.
 */
const HEARS_OFFLINE_MS = 3_000;

/** The next time the device comes online or goes offline. */
function nextChange(net: NetworkState, toOnline: boolean) {
  let stop = () => {};
  const changed = new Promise<true>((resolve) => {
    stop = net.subscribe((online) => {
      if (online === toOnline) resolve(true);
    });
  });
  return { changed, stop };
}

/** Resolves once the device is online, at once when it already is. */
export async function whenOnline(
  net: NetworkState,
  signal?: AbortSignal,
): Promise<void> {
  if (!net.isOffline()) return;
  const { changed, stop } = nextChange(net, true);
  try {
    await abortable(changed, signal);
  } finally {
    stop();
  }
}

/** Whether the device turns out to be offline, asked after a failed request. */
export async function wentOffline(net: NetworkState): Promise<boolean> {
  if (net.isOffline()) return true;
  const { changed, stop } = nextChange(net, false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const online = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), HEARS_OFFLINE_MS);
  });
  try {
    return await Promise.race([changed, online]);
  } finally {
    clearTimeout(timer);
    stop();
  }
}

/**
 * Runs `attempt` once the device is online, and again each time it failed
 * because the connection went.
 */
export async function onceOnline<T>(
  net: NetworkState,
  attempt: () => Promise<T>,
  {
    worthAnother,
    signal,
  }: {
    /** False for a failure that another try can't change. */
    worthAnother: (error: unknown) => boolean;
    signal?: AbortSignal;
  },
): Promise<T> {
  for (;;) {
    await whenOnline(net, signal);
    try {
      return await attempt();
    } catch (error) {
      if (signal?.aborted || !worthAnother(error)) throw error;
      if (!(await wentOffline(net))) throw error;
    }
  }
}
