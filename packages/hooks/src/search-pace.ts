"use client";

import { useSyncExternalStore } from "react";
import { abortable, throwIfAborted } from "@repo/api-sdk/abort";
import { SEARCH_BURST, SEARCH_GAP_MS } from "@repo/validation";
import { isRateLimited, waitOutRateLimit } from "./rate-limit-waits";
import { type useFrappClient, useFrappClientIfAny } from "./use-frapp-client";

/** What a refusal that names no wait gets: the API counts by the minute. */
const HOLD_MS = 60_000;

/**
 * When a search may go (#9399). They go as fast as they are typed until
 * `SEARCH_BURST` have, then one every `SEARCH_GAP_MS`, which stays under the
 * API's `SEARCH_MINUTE_MAX`. One that waits is dropped when the member types
 * on, so what goes is always the newest.
 *
 * A refusal can still come, to someone searching on two devices at once. Then
 * no search goes until the API lets go: each one inside its block is refused
 * too.
 */
export function createSearchPace() {
  /** When the next would go had none gone in a burst. */
  let due = 0;
  let heldUntil = 0;
  let held = false;
  let release: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  const setHeld = (is: boolean) => {
    if (held === is) return;
    held = is;
    for (const listener of [...listeners]) listener();
  };
  // Not the clock on the wall, which a member can set back.
  const waitMs = () =>
    Math.max(heldUntil, due - (SEARCH_BURST - 1) * SEARCH_GAP_MS) -
    performance.now();

  return {
    /** Resolves when a search may go, and counts it; rejects once `signal` aborts. */
    async turn(signal?: AbortSignal): Promise<void> {
      throwIfAborted(signal);
      for (let wait = waitMs(); wait > 0; wait = waitMs()) {
        const passed = new Promise<void>((resolve) =>
          setTimeout(resolve, Math.ceil(wait)),
        );
        await abortable(passed, signal);
      }
      due = Math.max(due, performance.now()) + SEARCH_GAP_MS;
    },
    /** The API refused one: none goes until its `Retry-After`, in seconds, is up. */
    hold(retryAfter: string | null): void {
      const ms = Number(retryAfter) * 1_000 || HOLD_MS;
      heldUntil = performance.now() + ms;
      clearTimeout(release);
      release = setTimeout(() => setHeld(false), ms);
      setHeld(true);
    },
    isHeld: () => held,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

type SearchPace = ReturnType<typeof createSearchPace>;
type FrappClient = ReturnType<typeof useFrappClient>;

const paces = new WeakMap<object, SearchPace>();

/** The one pace every search through `client` keeps. */
function searchPaceOf(client: FrappClient): SearchPace {
  let pace = paces.get(client);
  if (!pace) paces.set(client, (pace = createSearchPace()));
  return pace;
}

/**
 * Sends a search at the client's pace, and again by itself after the API's rate
 * limit refused it (`useSearchHeld` says so meanwhile). Any other refusal is
 * thrown.
 */
export function searchAtPace<
  Answer extends { error?: unknown; response: Response },
>(
  client: FrappClient,
  signal: AbortSignal,
  ask: () => Promise<Answer>,
): Promise<Answer> {
  const pace = searchPaceOf(client);
  return waitOutRateLimit(
    async () => {
      const answer = await ask();
      if (!answer.error) return answer;
      if (isRateLimited(answer.error)) {
        pace.hold(answer.response.headers.get("retry-after"));
      }
      throw answer.error;
    },
    // The pace waits as long as the API said to, before the next try.
    {
      beforeEach: () => pace.turn(signal),
      sleep: () => Promise.resolve(),
      signal,
    },
  );
}

const never = () => () => undefined;
const no = () => false;

/** Whether the API refused a search and none goes until it lets go. */
export function useSearchHeld(): boolean {
  const client = useFrappClientIfAny();
  const pace = client && searchPaceOf(client);
  return useSyncExternalStore(pace?.subscribe ?? never, pace?.isHeld ?? no, no);
}
