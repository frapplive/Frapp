import { afterEach, beforeEach, expect, it, vi } from "vitest";

const kept = new Map<string, string>();
beforeEach(() => {
  kept.clear();
  vi.stubGlobal("window", {
    sessionStorage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** The module as the next page loads it. */
const nextPage = () => {
  vi.resetModules();
  return import("./carry-over");
};

it("hands each store's value to the next page once, and leaves nothing behind", async () => {
  const last = await nextPage();
  last.carriesOver("picks", { take: () => [["a", 1]], give: vi.fn() });
  last.carriesOver("nothing", { take: () => undefined, give: vi.fn() });
  last.carryOver();

  const next = await nextPage();
  const picks = vi.fn();
  const nothing = vi.fn();
  next.carriesOver("nothing", { take: vi.fn(), give: nothing });
  expect(kept.size).toBe(0);
  next.carriesOver("picks", { take: vi.fn(), give: picks });
  next.carriesOver("picks", { take: vi.fn(), give: picks });
  expect(picks).toHaveBeenCalledExactlyOnceWith([["a", 1]]);
  expect(nothing).not.toHaveBeenCalled();
});

it("drops what a page left long ago, and starts without a broken one", async () => {
  vi.useFakeTimers();
  const last = await nextPage();
  last.carriesOver("picks", { take: () => 1, give: vi.fn() });
  last.carryOver();
  vi.advanceTimersByTime(60_001);
  const give = vi.fn();
  (await nextPage()).carriesOver("picks", { take: vi.fn(), give });
  kept.set("frapp.carried", "{");
  (await nextPage()).carriesOver("picks", { take: vi.fn(), give });
  expect(give).not.toHaveBeenCalled();
});
