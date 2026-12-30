import {
  QueryClient,
  focusManager,
  onlineManager,
} from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AHEAD_OLD_MS, AHEAD_QUIET_MS, readAhead } from "./read-ahead";
import { one } from "./warm-reads";

/** A read that answers when told to. */
function pending(name: string) {
  const answers: ((value: unknown) => void)[] = [];
  const failures: ((error: unknown) => void)[] = [];
  const queryFn = vi.fn(
    () =>
      new Promise((resolve, reject) => {
        answers.push(resolve);
        failures.push(reject);
      }),
  );
  const options = { queryKey: [name], queryFn, gcTime: Infinity };
  return {
    read: one(options),
    options,
    queryFn,
    answer: () => answers.at(-1)?.([]),
    fail: (error: unknown) => failures.at(-1)?.(error),
  };
}

let queryClient: QueryClient;
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const run = (
  reads: ReturnType<typeof pending>[],
  signal = new AbortController().signal,
) =>
  readAhead(
    queryClient,
    reads.map(({ read }) => read),
    signal,
  );

beforeEach(() => {
  vi.useFakeTimers();
  focusManager.setFocused(true);
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
});
afterEach(() => {
  focusManager.setFocused(undefined);
  onlineManager.setOnline(true);
  queryClient.clear();
  vi.useRealTimers();
});

describe("readAhead", () => {
  it("waits for the first screen, then reads one list at a time", async () => {
    const screen = pending("screen");
    const [a, b] = [pending("a"), pending("b")];
    void queryClient.prefetchQuery(screen.options);
    void run([a, b]);
    await wait(AHEAD_QUIET_MS * 4);
    expect(a.queryFn).not.toHaveBeenCalled();

    screen.answer();
    await wait(AHEAD_QUIET_MS + 50);
    expect(a.queryFn).toHaveBeenCalledTimes(1);
    expect(b.queryFn).not.toHaveBeenCalled();

    a.answer();
    await wait(50);
    expect(b.queryFn).toHaveBeenCalledTimes(1);
  });

  it("gives way to what the member opens in between", async () => {
    const [a, b, opened] = [pending("a"), pending("b"), pending("opened")];
    void run([a, b]);
    await wait(AHEAD_QUIET_MS + 50);
    void queryClient.prefetchQuery(opened.options);
    a.answer();
    await wait(AHEAD_QUIET_MS * 4);
    expect(b.queryFn).not.toHaveBeenCalled();
    opened.answer();
    await wait(AHEAD_QUIET_MS + 50);
    expect(b.queryFn).toHaveBeenCalledTimes(1);
  });

  it("leaves a list read lately, and reads an old or changed one", async () => {
    const [fresh, old, changed] = [
      pending("fresh"),
      pending("old"),
      pending("changed"),
    ];
    queryClient.setQueryData(["old"], [], {
      updatedAt: Date.now() - AHEAD_OLD_MS - 1,
    });
    queryClient.setQueryData(["fresh"], []);
    queryClient.setQueryData(["changed"], []);
    void queryClient.invalidateQueries({ queryKey: ["changed"] });
    void run([fresh, old, changed]);
    await wait(AHEAD_QUIET_MS + 50);
    old.answer();
    await wait(50);
    expect(old.queryFn).toHaveBeenCalledTimes(1);
    expect(changed.queryFn).toHaveBeenCalledTimes(1);
    expect(fresh.queryFn).not.toHaveBeenCalled();
  });

  it("stops where the server can't be reached, and goes on past a refusal", async () => {
    const [a, b] = [pending("a"), pending("b")];
    void run([a, b]);
    await wait(AHEAD_QUIET_MS + 50);
    a.fail({ statusCode: 503 });
    await wait(50);
    expect(b.queryFn).not.toHaveBeenCalled();

    void run([a, b]);
    await wait(AHEAD_QUIET_MS + 50);
    a.fail({ statusCode: 403 });
    await wait(50);
    expect(b.queryFn).toHaveBeenCalledTimes(1);

    // Refused: not asked again on the next look.
    b.answer();
    await wait(50);
    void run([a, b]);
    await wait(AHEAD_QUIET_MS + 50);
    expect(a.queryFn).toHaveBeenCalledTimes(2);
  });

  it("starts nothing hidden, offline or once the chapter has changed", async () => {
    const a = pending("a");
    focusManager.setFocused(false);
    void run([a]);
    await wait(AHEAD_QUIET_MS + 50);
    focusManager.setFocused(true);
    onlineManager.setOnline(false);
    void run([a]);
    await wait(AHEAD_QUIET_MS + 50);
    onlineManager.setOnline(true);
    const chapter = new AbortController();
    void run([a], chapter.signal);
    chapter.abort();
    await wait(AHEAD_QUIET_MS + 50);
    expect(a.queryFn).not.toHaveBeenCalled();
  });
});
