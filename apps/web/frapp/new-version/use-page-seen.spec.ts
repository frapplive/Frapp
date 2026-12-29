import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { usePageSeen } from "./use-page-seen";

it("is false on a page that loaded hidden, and stays true once it was seen", () => {
  let now: DocumentVisibilityState = "hidden";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => now);
  const show = (state: DocumentVisibilityState) =>
    act(() => {
      now = state;
      document.dispatchEvent(new Event("visibilitychange"));
    });
  const { result } = renderHook(() => usePageSeen());
  expect(result.current).toBe(false);
  show("visible");
  expect(result.current).toBe(true);
  show("hidden");
  expect(result.current).toBe(true);
});
