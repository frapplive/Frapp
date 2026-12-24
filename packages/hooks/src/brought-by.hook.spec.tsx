import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useOnboardChapter } from "./use-chapters";

const POST = vi.hoisted(() => vi.fn());
vi.mock("./use-frapp-client", () => ({
  useFrappClient: () => ({ POST }),
  useActiveChapterId: () => null,
}));

const start = async () => {
  const client = new QueryClient();
  const { result } = renderHook(() => useOnboardChapter(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  await act(async () => {
    await result.current
      .mutateAsync({
        name: "Beta",
        university: "State",
        accept_terms_privacy: true,
      })
      .catch(() => undefined);
  });
  return POST.mock.lastCall?.[1].body.brought_by as string | undefined;
};

describe("starting a chapter by another one's link", () => {
  afterEach(() => {
    document.cookie = "frapp_brought_by=; Path=/; Max-Age=0";
  });

  it("says whose link it was until a chapter is started, and only once", async () => {
    document.cookie = "frapp_brought_by=alpha-at-state; Path=/";
    POST.mockResolvedValueOnce({ error: new Error("offline") });
    expect(await start()).toBe("alpha-at-state");
    POST.mockResolvedValue({ data: { id: "c1" } });
    expect(await start()).toBe("alpha-at-state");
    expect(await start()).toBeUndefined();
  });
});
