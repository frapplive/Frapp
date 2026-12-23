import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import { useQuietMutation } from "./use-quiet-mutation";

function draw(mutationFn: (id: string) => Promise<string>) {
  const queryClient = createTestQueryClient();
  const drawn = vi.fn();
  const onSuccess = vi.fn();
  const onError = vi.fn();
  const view = renderHook(
    ({ fn }) => {
      drawn();
      return useQuietMutation({ mutationFn: fn, onSuccess, onError });
    },
    {
      wrapper: createHookWrapper({ client: {}, queryClient }),
      initialProps: { fn: mutationFn },
    },
  );
  return { ...view, queryClient, drawn, onSuccess, onError };
}

describe("useQuietMutation (#7607)", () => {
  it("writes, runs its callbacks, and never draws its component again", async () => {
    const { result, drawn, onSuccess } = draw(async (id) => `read ${id}`);
    await act(async () => {
      await expect(result.current.mutateAsync("c1")).resolves.toBe("read c1");
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(drawn).toHaveBeenCalledTimes(1);
  });

  it("tells the options of a failure, and `mutate` swallows it", async () => {
    const refused = new Error("refused");
    const { result, onError } = draw(async () => {
      throw refused;
    });
    result.current.mutate("c1");
    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect(onError.mock.calls[0]![0]).toBe(refused);
    await expect(result.current.mutateAsync("c1")).rejects.toBe(refused);
  });

  it("keeps one identity, and writes with the options as last drawn", async () => {
    const { result, rerender } = draw(async () => "first");
    const { mutate, mutateAsync } = result.current;
    rerender({ fn: async () => "second" });
    expect(result.current.mutate).toBe(mutate);
    expect(result.current.mutateAsync).toBe(mutateAsync);
    await expect(mutateAsync("c1")).resolves.toBe("second");
  });
});
