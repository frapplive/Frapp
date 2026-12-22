/** @vitest-environment jsdom */
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
} from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { useFailureOver } from "./use-failure-over";

const READ_MS = 5000;

/** Two switches and the toaster over them, each save answered by the test. */
function setUp() {
  const client = new QueryClient();
  const onOver = vi.fn();
  const answers: { ok: () => void; fail: () => void }[] = [];
  const save = () =>
    new Promise<void>((resolve, reject) => {
      answers.push({ ok: resolve, fail: () => reject(new Error("no")) });
    });
  const { result, rerender } = renderHook(
    ({ shown }: { shown: number | null }) => {
      useFailureOver(shown, onOver, READ_MS);
      return {
        first: useMutation({ mutationFn: save }),
        second: useMutation({ mutationFn: save }),
      };
    },
    {
      initialProps: { shown: null as number | null },
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  return {
    onOver,
    show: (shown: number | null) => rerender({ shown }),
    /** Presses a switch, whose save then fails or goes through. */
    press: async (which: "first" | "second", how: "ok" | "fail") => {
      act(() => result.current[which].mutate());
      await act(() => vi.advanceTimersByTimeAsync(0));
      answers.at(-1)![how]();
      await act(() => vi.advanceTimersByTimeAsync(0));
    },
    wait: (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms)),
  };
}

describe("useFailureOver (#8544)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("takes the toast down once the same save goes through", async () => {
    const page = setUp();
    await page.press("first", "fail");
    page.show(7);
    await page.wait(READ_MS);
    expect(page.onOver).not.toHaveBeenCalled();
    await page.press("first", "ok");
    expect(page.onOver).toHaveBeenCalledExactlyOnceWith(7);
  });

  it("gives it time to be read first", async () => {
    const page = setUp();
    await page.press("first", "fail");
    page.show(7);
    await page.press("first", "ok");
    await page.wait(READ_MS - 100);
    expect(page.onOver).not.toHaveBeenCalled();
    await page.wait(200);
    expect(page.onOver).toHaveBeenCalledExactlyOnceWith(7);
  });

  it("stays through another control's save", async () => {
    const page = setUp();
    await page.press("first", "fail");
    page.show(7);
    await page.press("second", "ok");
    await page.wait(READ_MS * 2);
    expect(page.onOver).not.toHaveBeenCalled();
  });

  it("stays when no save failed with it", async () => {
    const page = setUp();
    await page.press("first", "fail");
    await page.wait(READ_MS);
    page.show(7);
    await page.press("first", "ok");
    await page.wait(READ_MS * 2);
    expect(page.onOver).not.toHaveBeenCalled();
  });

  it("knows the save when its own onError said it, before it read as failed", async () => {
    const page = setUp();
    page.show(7);
    await page.press("first", "fail");
    await page.press("first", "ok");
    await page.wait(READ_MS);
    expect(page.onOver).toHaveBeenCalledExactlyOnceWith(7);
  });

  it("leaves alone a toast that replaced it", async () => {
    const page = setUp();
    await page.press("first", "fail");
    page.show(7);
    await page.press("first", "ok");
    page.show(8);
    await page.wait(READ_MS * 2);
    expect(page.onOver).not.toHaveBeenCalledWith(7);
  });
});
