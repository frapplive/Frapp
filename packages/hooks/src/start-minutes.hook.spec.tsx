/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MinutesStartError, useStartMinutes } from "./start-minutes";
import { createHookWrapper } from "./test-utils";

/**
 * The one start every door to minutes makes, on web and the phone
 * (`spec/behavior/meetings.md` § Writing minutes by hand).
 */
function startWith(post: ReturnType<typeof vi.fn>) {
  const { result } = renderHook(() => useStartMinutes(), {
    wrapper: createHookWrapper({ client: { POST: post }, chapterId: "c-1" }),
  });
  return result.current.start;
}

const event = { id: "e-1", name: "Exec meeting" };

describe("useStartMinutes", () => {
  it("starts an event's minutes with the type its name suggests", async () => {
    const post = vi.fn().mockResolvedValue({ data: { id: "m-1" } });
    const started = await startWith(post)({ kind: "event", event });
    expect(post).toHaveBeenCalledWith("/v1/meetings", {
      body: { event_id: "e-1", meeting_type: "exec" },
    });
    expect(started).toEqual({
      id: "m-1",
      eventName: "Exec meeting",
      existing: false,
    });
  });

  it("starts minutes with no meeting unlinked, named Minutes", async () => {
    const post = vi.fn().mockResolvedValue({ data: { id: "m-2" } });
    const started = await startWith(post)({ kind: "none" });
    expect(post).toHaveBeenCalledWith("/v1/meetings", {
      body: { meeting_type: "other" },
    });
    expect(started).toEqual({
      id: "m-2",
      eventName: "Minutes",
      existing: false,
    });
  });

  it("opens the member's own draft on that event rather than starting again", async () => {
    const post = vi.fn();
    const started = await startWith(post)(
      { kind: "event", event },
      new Map([["e-1", "m-own"]]),
    );
    expect(post).not.toHaveBeenCalled();
    expect(started).toEqual({
      id: "m-own",
      eventName: "Exec meeting",
      existing: true,
    });
  });

  it("says the event already has minutes when the server answers so", async () => {
    const refusal = { code: "meeting.already_started" };
    const post = vi.fn().mockResolvedValue({ error: refusal });
    const error = await startWith(post)({ kind: "event", event }).catch(
      (thrown: unknown) => thrown,
    );
    expect(error).toBeInstanceOf(MinutesStartError);
    expect((error as MinutesStartError).alreadyStarted).toBe(true);
    expect((error as MinutesStartError).cause).toBe(refusal);
  });

  it("words any other failure, and keeps what the call answered", async () => {
    const failure = { code: "something.else" };
    const post = vi.fn().mockResolvedValue({ error: failure });
    const error = await startWith(post)({ kind: "event", event }).catch(
      (thrown: unknown) => thrown,
    );
    expect(error).toBeInstanceOf(MinutesStartError);
    expect((error as MinutesStartError).alreadyStarted).toBe(false);
    expect((error as MinutesStartError).message).toMatch(
      /^Couldn't start the minutes\. /,
    );
    expect((error as MinutesStartError).cause).toBe(failure);
  });
});
