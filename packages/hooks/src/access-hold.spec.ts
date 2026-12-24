import { afterEach, describe, expect, it } from "vitest";
import {
  accessHold,
  accessHoldFor,
  endAccessHold,
  isAccessRefusal,
  readAhead,
  startAccessCheck,
  startAccessHold,
} from "./access-hold";

/** Nothing new loads until the access check passes (Paul, 2026-12-22, #8691). */
describe("the access hold", () => {
  afterEach(() => endAccessHold(true));

  // A gate read held by its own hold would wait on itself until it timed out.
  it.each([
    "/v1/chapters",
    "/v1/chapters/current",
    "/v1/chapters/{id}/activate",
    "/v1/users/me",
    "/v1/users/me/permissions",
    "/v1/users/me/legal-acceptance",
    "/v1/users/me/devices",
    "/v1/users/me/release-ring",
  ])("never holds %s", (route) => {
    startAccessHold();
    expect(accessHoldFor(route)).toBeNull();
  });

  it("holds every other request, and a write that skips the API, until it is allowed", async () => {
    const send = () => accessHoldFor("/v1/channels")!.send;
    expect(send()).toBeNull();
    expect(accessHold()).toBeNull();
    startAccessHold();
    const waiting = [send(), accessHold()];
    expect(waiting).not.toContain(null);
    endAccessHold(true);
    await expect(Promise.all(waiting)).resolves.toHaveLength(2);
    expect(send()).toBeNull();
  });

  // The chat a tapped notification opens (Paul, 2026-12-24, #8982): loading
  // starts during the check, and nothing of it shows until the check passes.
  it("sends a tapped chat's read, and keeps its answer back until the check has answered", async () => {
    startAccessHold();
    const passed = accessHoldFor("/v1/channels/{id}/open")!;
    expect(passed.send).toBeNull();
    const allowed = passed.answer();
    expect(allowed).not.toBeNull();
    endAccessHold(true);
    await expect(allowed).resolves.toBeUndefined();
    // One that lands after the check passed waits for nothing.
    expect(passed.answer()).toBeNull();
  });

  // Whichever comes first: a slow answer must not land behind the refusal.
  it.each(["before", "after"])(
    "drops an answer that lands %s the check refuses",
    async (when) => {
      startAccessHold();
      const call = accessHoldFor("/v1/channels/{id}/open")!;
      const early = when === "before" ? call.answer() : null;
      endAccessHold(false);
      const error: unknown = await (early ?? call.answer())!.catch(
        (reason: unknown) => reason,
      );
      expect(isAccessRefusal(error)).toBe(true);
      // What is asked for from then on is the member's own again.
      expect(accessHoldFor("/v1/channels/{id}/open")!.answer()).toBeNull();
    },
  );

  // A first visit, or a copy that has gone: the gate draws nothing over it.
  it("holds only that answer while nothing is drawn, and everything once the copy is", () => {
    startAccessCheck();
    const tapped = accessHoldFor("/v1/channels/{id}/open")!;
    expect(tapped.answer()).not.toBeNull();
    expect(accessHold()).toBeNull();
    expect(accessHoldFor("/v1/push-tokens")!.send).toBeNull();
    const waiting = tapped.answer();
    startAccessHold();
    expect(accessHoldFor("/v1/push-tokens")!.send).not.toBeNull();
    // The one check goes on: what waited on it still does.
    expect(tapped.answer()).toBe(waiting);
  });

  // The thread a tapped reply is in (Paul, 2026-12-24, #9003), and no other:
  // a thread already on screen waits, though its routes are the same.
  it("sends a tapped thread's reads and keeps their answers back, until they are in", async () => {
    startAccessHold();
    const routes = [
      "/v1/channels/{id}/threads/{rootId}",
      "/v1/channels/{id}/threads/{rootId}/messages",
    ];
    const sends = (rootId: string) =>
      routes.map((route) => accessHoldFor(route, { id: "c1", rootId })!.send);
    let finish = () => undefined as void;
    readAhead(
      "tapped",
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    expect(sends("tapped")).toEqual([null, null]);
    expect(sends("other")).not.toContain(null);
    expect(accessHoldFor(routes[0]!, { rootId: "tapped" })!.answer()).not.toBe(
      null,
    );
    finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(sends("tapped")).not.toContain(null);
  });

  it.each([
    "/v1/channels/{id}",
    "/v1/channels/{id}/messages",
    "/v1/channels/{id}/members",
    "/v1/channels/{id}/threads/{rootId}/messages",
  ])("sends no other read of a chat meanwhile: %s", (route) => {
    startAccessHold();
    expect(accessHoldFor(route)!.send).not.toBeNull();
    expect(accessHoldFor(route)!.answer()).not.toBeNull();
  });

  it("fails what waited as a refusal, which reads as cancelled", async () => {
    startAccessHold();
    const waiting = accessHoldFor("/v1/channels")!.send!;
    endAccessHold(false);
    const error: unknown = await waiting.catch((reason: unknown) => reason);
    expect(isAccessRefusal(error)).toBe(true);
    expect(error).toMatchObject({ name: "AbortError" });
    expect(isAccessRefusal(new Error("The access check refused this"))).toBe(
      false,
    );
  });
});
