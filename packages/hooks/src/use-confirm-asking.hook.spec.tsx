import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useConfirmAsking } from "./use-confirm-asking";

describe("useConfirmAsking", () => {
  it("keeps the subject after closing while it fades out (web)", () => {
    const { result } = renderHook(() => useConfirmAsking<string>(true));
    act(() => result.current.ask("Fall 2026"));
    expect(result.current).toMatchObject({ open: true, asking: "Fall 2026" });
    act(() => result.current.close());
    expect(result.current).toMatchObject({ open: false, asking: "Fall 2026" });
  });

  it("clears the subject on close (the phone)", () => {
    const { result } = renderHook(() => useConfirmAsking<string>(false));
    act(() => result.current.ask("Fall 2026"));
    act(() => result.current.close());
    expect(result.current).toMatchObject({ open: false, asking: null });
  });
});
