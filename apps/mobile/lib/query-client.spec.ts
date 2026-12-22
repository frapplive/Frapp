import { describe, expect, it } from "vitest";
import {
  accessHold,
  endAccessHold,
  startAccessHold,
} from "@repo/hooks/access-hold";
import {
  choiceByHand,
  heldFoundingChoice,
  holdFoundingChoice,
} from "@repo/hooks/founding";
import {
  clearProductQueryCache,
  queryClient,
  retryQuery,
} from "./query-client";

/**
 * A busy server's 429 (Cloud Run's `Rate exceeded.` when every copy of the
 * API is full) is retried quietly for up to about a minute and a half, so a
 * short overload reads as loading rather than as "Couldn't load" (staging,
 * 2026-11-20). A failure that may pass next time gets one retry; a
 * definitive refusal gets none (#3550). Read off the
 * product client's own defaults, so dropping them from it fails here.
 */
describe("query retry", () => {
  const defaults = queryClient.getDefaultOptions().queries!;
  const retry = defaults.retry as (count: number, error: unknown) => boolean;
  const retryDelay = defaults.retryDelay as (
    attempt: number,
    error: unknown,
  ) => number;
  const busy = { statusCode: 429, message: "Rate exceeded." };

  it("is the client's default", () => {
    expect(retry).toBe(retryQuery);
  });

  it("keeps retrying a busy server's 429 six times", () => {
    expect([0, 1, 2, 3, 4, 5].every((n) => retry(n, busy))).toBe(true);
    expect(retry(6, busy)).toBe(false);
  });

  it("waits longer, jittered, between a busy server's retries", () => {
    const first = retryDelay(0, busy);
    expect(first).toBeGreaterThanOrEqual(1000);
    expect(first).toBeLessThanOrEqual(2000);
    expect(retryDelay(5, busy)).toBeGreaterThanOrEqual(15_000);
  });

  it("gives a failure that may pass next time one retry", () => {
    for (const error of [
      { statusCode: 500 },
      { statusCode: 503 },
      { statusCode: 408 },
      new TypeError("Network request failed"),
    ]) {
      expect(retry(0, error)).toBe(true);
      expect(retry(1, error)).toBe(false);
    }
    expect(retryDelay(0, { statusCode: 500 })).toBe(1000);
  });

  it("never retries a read the access check refused (#8691)", async () => {
    startAccessHold();
    const waiting = accessHold()!;
    endAccessHold(false);
    const refused: unknown = await waiting.catch((error: unknown) => error);
    expect(retry(0, refused)).toBe(false);
  });

  it("never retries a definitive refusal, the throttler's 429 included (#3550)", () => {
    const throttled = {
      statusCode: 429,
      message:
        "Too many requests in a short time. Wait a minute, then try again.",
      requestId: "r",
    };
    for (const statusCode of [400, 401, 403, 404, 409, 422]) {
      expect(retry(0, { statusCode, message: "no" })).toBe(false);
    }
    expect(retry(0, throttled)).toBe(false);
  });
});

/**
 * Signing out, by any road, and an account changing in place both end here.
 * The chapter picked to start on Find your chapter (#8311) is held outside
 * the query cache, and `/found` opens on it: it goes with the account.
 */
describe("clearProductQueryCache", () => {
  it("lets go of the chapter the last account picked to start", () => {
    holdFoundingChoice(
      choiceByHand({
        org: "Kappa Tau Gamma",
        chapter: "Alpha",
        school: "Cyprus-Rhodes University",
        archetype: "ifc",
      }),
    );
    clearProductQueryCache();
    expect(heldFoundingChoice()).toBeNull();
  });
});
