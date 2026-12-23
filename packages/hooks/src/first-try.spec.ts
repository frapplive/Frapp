/** @vitest-environment jsdom */
import { useQuery } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createHookWrapper } from "./test-utils";
import { onFirstTry, readsState } from "./first-try";

const out = {
  data: undefined,
  failureCount: 0,
  errorUpdateCount: 0,
  fetchStatus: "fetching",
} as const;
const answered = { ...out, data: [], fetchStatus: "idle" } as const;
const retrying = { ...out, failureCount: 1 } as const;
const offline = { ...out, fetchStatus: "paused" } as const;
const off = { ...out, fetchStatus: "idle" } as const;

describe("onFirstTry", () => {
  it("holds a place only while the first try is out", () => {
    expect(onFirstTry(out)).toBe(true);
    // Read again behind what it already answered.
    expect(onFirstTry({ ...answered, fetchStatus: "fetching" })).toBe(false);
    for (const read of [answered, retrying, offline, off])
      expect(onFirstTry(read)).toBe(false);
  });

  it("never holds again while a read that failed is tried again", async () => {
    const read = vi.fn().mockRejectedValue(new Error("down"));
    const held: boolean[] = [];
    const { result } = renderHook(
      () => {
        const query = useQuery({ queryKey: ["read"], queryFn: read });
        held.push(onFirstTry(query));
        return query;
      },
      { wrapper: createHookWrapper({ client: {} }) },
    );
    expect(held).toEqual([true]);
    await waitFor(() => expect(result.current.isError).toBe(true));
    held.length = 0;
    await act(() => result.current.refetch());
    expect(read).toHaveBeenCalledTimes(2);
    expect(held).not.toContain(true);
  });
});

describe("readsState", () => {
  it("is coming until every first try is back, then in or missing", () => {
    expect(readsState([answered, out])).toBe("coming");
    expect(readsState([answered, answered])).toBe("in");
    // A failed or unread part never holds the ones that came.
    expect(readsState([answered, retrying])).toBe("missing");
    expect(readsState([answered, offline])).toBe("missing");
  });
});
