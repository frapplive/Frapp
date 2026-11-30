import { createElement, type ReactNode } from "react";
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EVENT_TYPE_HUES, roleColor } from "@repo/validation";

// The chapter's types, as `GET /v1/event-types` serves them: one picked teal,
// one with no pick.
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQuery: () => ({
    data: [
      { id: "formal", color: null },
      { id: "study", color: "#3DD6C4" },
    ],
  }),
}));
vi.mock("./use-frapp-client", () => ({
  useFrappClient: () => ({}),
  useActiveChapterId: () => "chapter-1",
}));

const { EventHueProvider, useEventHue } = await import("./use-event-types");
const { activityRowHue } = await import("./activity-rows");

const sky = roleColor("sky");

describe("useEventHue (#5311)", () => {
  it("draws every event sky without the provider", () => {
    const { result } = renderHook(() => useEventHue());
    expect(result.current("study")).toBe(sky);
  });

  it("gives each type its picked or derived hue, and sky to no type", () => {
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(EventHueProvider, null, children);
    const { result } = renderHook(() => useEventHue(), { wrapper });
    expect(result.current("study")).toBe("#3DD6C4");
    expect(result.current("formal")).toBe(EVENT_TYPE_HUES[0]);
    expect(result.current(null)).toBe(sky);
    expect(result.current("deleted-type")).toBe(sky);
  });
});

describe("activityRowHue (#5311)", () => {
  const eventHue = (id: string | null | undefined) =>
    id === "study" ? "#3DD6C4" : sky;
  const row = (fields: Record<string, unknown>) =>
    fields as unknown as Parameters<typeof activityRowHue>[0];

  it("paints an event its type's hue", () => {
    expect(
      activityRowHue(
        row({ kind: "event", glyph: "event", event: { event_type_id: "study" } }),
        eventHue,
      ),
    ).toBe("#3DD6C4");
  });

  it("paints tasks green and polls, sign-ups and forms violet", () => {
    expect(activityRowHue(row({ kind: "task", glyph: "task" }), eventHue)).toBe(
      roleColor("green"),
    );
    expect(
      activityRowHue(row({ kind: "task", glyph: "confirm" }), eventHue),
    ).toBe(roleColor("green"));
    for (const glyph of ["poll", "signup", "form"]) {
      expect(activityRowHue(row({ kind: "card", glyph }), eventHue)).toBe(
        roleColor("violet"),
      );
    }
  });

  it("leaves the other kinds neutral", () => {
    for (const glyph of ["hours", "link", "reminder", "minutes"]) {
      expect(activityRowHue(row({ kind: "card", glyph }), eventHue)).toBeNull();
    }
  });
});
