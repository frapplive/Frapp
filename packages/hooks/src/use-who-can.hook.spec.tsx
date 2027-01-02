/** A feature page's Permissions rows while its roles are read (#9265). */
import { renderHook } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { createHookWrapper } from "./test-utils";
import { useWhoCan } from "./use-who-can";

describe("useWhoCan", () => {
  it("names each row and leaves its end empty until the roles land", () => {
    const wrapper = createHookWrapper({
      client: { GET: vi.fn(() => new Promise(() => {})) },
      queryClient: new QueryClient(),
      chapterId: "ch-1",
    });
    const { result } = renderHook(() => useWhoCan(vi.fn()), { wrapper });
    const rows = result.current.rowsFor("points");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.label !== "" && row.value === "")).toBe(
      true,
    );
  });
});
