import { describe, expect, it } from "vitest";
import { newFrappHandoff } from "./new-frapp-preview";

/**
 * The one rule both apps' old-link hand-offs read (#7412): hand off only
 * once the switch answered on (and, given one, the event read in the active
 * chapter); hold while a read is on its way; otherwise today's screen,
 * including a read paused offline, which would otherwise hold for good.
 */
const read = (fields: Record<string, unknown>) => ({
  isPending: false,
  isError: false,
  fetchStatus: "idle" as const,
  ...fields,
});

describe("newFrappHandoff", () => {
  it("holds while the switch is unread, as on a cold start", () => {
    expect(
      newFrappHandoff(read({ isPending: true, fetchStatus: "fetching" })),
    ).toBe("hold");
  });

  it("shows today's screen when the switch's read is paused offline", () => {
    expect(
      newFrappHandoff(read({ isPending: true, fetchStatus: "paused" })),
    ).toBe("show");
  });

  it("shows today's screen when the switch is off or its read failed", () => {
    expect(newFrappHandoff(read({ data: { on: false } }))).toBe("show");
    expect(newFrappHandoff(read({ isError: true }))).toBe("show");
  });

  it("hands off once the switch answers on", () => {
    expect(newFrappHandoff(read({ data: { on: true } }))).toBe("handoff");
  });

  it("with a target, waits for it and keeps today's screen when it can't be read here", () => {
    const on = read({ data: { on: true } });
    expect(
      newFrappHandoff(on, read({ isPending: true, fetchStatus: "fetching" })),
    ).toBe("hold");
    // Another chapter's event: a 404 or 403 in the active one.
    expect(newFrappHandoff(on, read({ isPending: false, isError: true }))).toBe(
      "show",
    );
    expect(
      newFrappHandoff(on, read({ isPending: true, fetchStatus: "paused" })),
    ).toBe("show");
    expect(newFrappHandoff(on, read({ data: { id: "e1" } }))).toBe("handoff");
  });
});
