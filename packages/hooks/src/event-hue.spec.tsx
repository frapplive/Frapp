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
