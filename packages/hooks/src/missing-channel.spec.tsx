// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { useMissingChannel } from "./missing-channel";

/** A screen opened for `wanted` over the list held, and all it ever said. */
function open(held: string[], wanted: string) {
  const answers: {
    land: (list: string[]) => void;
    fail: (error: Error) => void;
  }[] = [];
  const read = vi.fn(
    () =>
      new Promise<string[]>((land, fail) => {
        answers.push({ land, fail });
      }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(["list"], held, { updatedAt: 1 });
  const said: string[] = [];
  const view = renderHook(
    ({ name }) => {
      const list = useQuery({ queryKey: ["list"], queryFn: read });
      const lacks = !list.data?.includes(name);
      const missing = useMissingChannel(lacks ? name : null, list);
      said.push(lacks ? missing : "open");
      return list.refetch;
    },
    {
      initialProps: { name: wanted },
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  const now = (state: string) => waitFor(() => expect(said.at(-1)).toBe(state));
  return { ...view, read, answers, said, now };
}

/** A tapped notification's channel may be newer than the list held (#8993). */
describe("useMissingChannel", () => {
  it("reads the list again, and never calls a channel gone that the read brings", async () => {
    const { read, answers, said, now } = open(["general"], "new");
    expect(read).toHaveBeenCalledTimes(1);
    act(() => answers[0]!.land(["general", "new"]));
    await now("open");
    expect(said).not.toContain("gone");
  });

  it("says a channel is gone once a list read since lacks it too", async () => {
    const { answers, said, now } = open(["general"], "old");
    expect(said).toEqual(["asking"]);
    act(() => answers[0]!.land(["general"]));
    await now("gone");
  });

  it("says a read that failed, never that the channel is gone, until one answers", async () => {
    const { result, answers, said, now } = open(["general"], "new");
    act(() => answers[0]!.fail(new Error("offline")));
    await now("failed");
    act(() => void result.current());
    expect(said.at(-1)).toBe("failed");
    expect(said).not.toContain("gone");
    act(() => answers[1]!.land(["general"]));
    await now("gone");
  });

  it("asks afresh for each channel, and nothing for one the list has", async () => {
    const { rerender, read, answers, said, now } = open(["general"], "old");
    act(() => answers[0]!.land(["general"]));
    await now("gone");
    rerender({ name: "general" });
    expect(said.at(-1)).toBe("open");
    expect(read).toHaveBeenCalledTimes(1);
    const before = said.length;
    rerender({ name: "new" });
    expect(said.slice(before)).not.toContain("gone");
    expect(said.at(-1)).toBe("asking");
    expect(read).toHaveBeenCalledTimes(2);
  });
});
