import { describe, expect, it, vi } from "vitest";
import { createTickBatcher } from "./tick-batch";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function batcher(max = 40) {
  const read = vi.fn(
    async (_owner: object, targets: string[]) =>
      new Map(targets.filter((id) => id !== "gone").map((id) => [id, id])),
  );
  return {
    read,
    ask: createTickBatcher<object, string, string>({
      max,
      keyOf: (id) => id,
      read,
    }),
  };
}

describe("createTickBatcher", () => {
  it("sends one read for a tick's keys, once each, and null for a key left out", async () => {
    const { ask, read } = batcher();
    const owner = {};
    const answers = await Promise.all([
      ask(owner, "a", undefined),
      ask(owner, "b", undefined),
      ask(owner, "a", undefined),
      ask(owner, "gone", undefined),
    ]);
    expect(answers).toEqual(["a", "b", "a", null]);
    expect(read).toHaveBeenCalledTimes(1);
    expect(read.mock.calls[0]?.[1]).toEqual(["a", "b", "gone"]);
  });

  it("chunks at the most one request names, and keeps owners apart", async () => {
    const { ask, read } = batcher(2);
    const one = {};
    const other = {};
    await Promise.all([
      ask(one, "a", undefined),
      ask(one, "b", undefined),
      ask(one, "c", undefined),
      ask(other, "a", undefined),
    ]);
    expect(
      read.mock.calls.filter((call) => call[0] === one).map((call) => call[1]),
    ).toEqual([["a", "b"], ["c"]]);
    expect(
      read.mock.calls
        .filter((call) => call[0] === other)
        .map((call) => call[1]),
    ).toEqual([["a"]]);
  });

  it("sends nothing for a chunk whose every reader left before the tick ran", async () => {
    const { ask, read } = batcher();
    const gone = new AbortController();
    const asked = ask({}, "a", gone.signal);
    gone.abort(new Error("unmounted"));
    await expect(asked).rejects.toThrow("unmounted");
    await tick();
    expect(read).not.toHaveBeenCalled();
  });

  it("aborts the shared read only once every reader waiting on it has gone", async () => {
    let seen: AbortSignal | undefined;
    const ask = createTickBatcher<object, string, string>({
      max: 40,
      keyOf: (id) => id,
      read: (_owner, _targets, signal) => {
        seen = signal;
        return new Promise(() => undefined);
      },
    });
    const owner = {};
    const first = new AbortController();
    const second = new AbortController();
    const a = ask(owner, "a", first.signal);
    const b = ask(owner, "b", second.signal);
    a.catch(() => undefined);
    b.catch(() => undefined);
    await tick();
    first.abort(new Error("left"));
    await expect(a).rejects.toThrow("left");
    expect(seen?.aborted).toBe(false);
    second.abort(new Error("left too"));
    expect(seen?.aborted).toBe(true);
  });

  it("rejects every reader of a failed read", async () => {
    const ask = createTickBatcher<object, string, string>({
      max: 40,
      keyOf: (id) => id,
      read: async () => {
        throw new Error("refused");
      },
    });
    await expect(ask({}, "a", undefined)).rejects.toThrow("refused");
  });
});
