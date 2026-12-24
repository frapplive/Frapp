import { afterEach, describe, expect, it } from "vitest";
import {
  accessHold,
  accessHoldFor,
  endAccessHold,
  isAccessRefusal,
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
    expect(accessHoldFor("/v1/channels")).toBeNull();
    expect(accessHold()).toBeNull();
    startAccessHold();
    const waiting = [accessHoldFor("/v1/channels"), accessHold()];
    expect(waiting).not.toContain(null);
    endAccessHold(true);
    await expect(Promise.all(waiting)).resolves.toHaveLength(2);
    expect(accessHoldFor("/v1/channels")).toBeNull();
  });

  // The chat a tapped notification opens (Paul, 2026-12-24, #8982): loading
  // starts during the check, and nothing of it shows until the check passes.
  it("sends a tapped chat's read, and keeps its answer back until the check has answered", async () => {
    const open = "/v1/channels/{id}/open";
    startAccessHold();
    expect(accessHoldFor(open, "send")).toBeNull();
    const allowed = accessHoldFor(open, "answer");
    expect(allowed).not.toBeNull();
    endAccessHold(true);
    await expect(allowed).resolves.toBeUndefined();

    startAccessHold();
    const refused = accessHoldFor(open, "answer")!;
    endAccessHold(false);
    const error: unknown = await refused.catch((reason: unknown) => reason);
    expect(isAccessRefusal(error)).toBe(true);
  });

  it.each([
    "/v1/channels/{id}",
    "/v1/channels/{id}/messages",
    "/v1/channels/{id}/members",
    "/v1/channels/{id}/threads/{rootId}/messages",
  ])("sends no other read of a chat meanwhile: %s", (route) => {
    startAccessHold();
    expect(accessHoldFor(route, "send")).not.toBeNull();
    expect(accessHoldFor(route, "answer")).not.toBeNull();
  });

  it("fails what waited as a refusal, which reads as cancelled", async () => {
    startAccessHold();
    const waiting = accessHoldFor("/v1/channels")!;
    endAccessHold(false);
    const error: unknown = await waiting.catch((reason: unknown) => reason);
    expect(isAccessRefusal(error)).toBe(true);
    expect(error).toMatchObject({ name: "AbortError" });
    expect(isAccessRefusal(new Error("The access check refused this"))).toBe(
      false,
    );
  });
});
