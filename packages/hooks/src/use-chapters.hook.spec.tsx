import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import { CHAPTER_DIRECTORY_KEY } from "./use-chapter-directory";
import { accessibleChaptersKey, useOnboardChapter } from "./use-chapters";

/*
 * Founding a chapter someone founded a moment earlier is refused (409,
 * #6562). The cached search still says the row isn't on Frapp, so the
 * mutation marks every directory read stale: Find's row then leads to
 * joining, on web and the phone alike, with neither screen doing it again.
 */
describe("useOnboardChapter", () => {
  const body = {} as Parameters<
    ReturnType<typeof useOnboardChapter>["mutateAsync"]
  >[0];

  it("keeps their list while it is read again, so nothing covers the step they are on", async () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(accessibleChaptersKey(), []);
    let answer: (read: { data: unknown }) => void = () => undefined;
    const client = {
      POST: vi.fn().mockResolvedValue({ data: { id: "ktg" } }),
      GET: vi.fn(() => new Promise((resolve) => (answer = resolve))),
    };
    const { result } = renderHook(() => useOnboardChapter(), {
      wrapper: createHookWrapper({ client, queryClient }),
    });
    await result.current.mutateAsync(body);
    expect(queryClient.getQueryState(accessibleChaptersKey())).toMatchObject({
      data: [],
      status: "success",
      fetchStatus: "fetching",
    });
    answer({ data: [{ chapter_id: "ktg" }] });
    await vi.waitFor(() =>
      expect(queryClient.getQueryData(accessibleChaptersKey())).toEqual([
        { chapter_id: "ktg" },
      ]),
    );
    expect(client.GET).toHaveBeenCalledOnce();
  });

  it("reads the directory again when the chapter is already on Frapp", async () => {
    const queryClient = createTestQueryClient();
    const asked = [...CHAPTER_DIRECTORY_KEY, "search", "kappa", null];
    queryClient.setQueryData(asked, []);
    queryClient.setQueryData(["house"], {});
    const client = {
      POST: vi.fn().mockResolvedValue({
        error: { statusCode: 409, code: "chapter.already_on_frapp" },
      }),
    };
    const { result } = renderHook(() => useOnboardChapter(), {
      wrapper: createHookWrapper({ client, queryClient }),
    });

    await expect(result.current.mutateAsync(body)).rejects.toMatchObject({
      code: "chapter.already_on_frapp",
    });
    expect(queryClient.getQueryState(asked)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(["house"])?.isInvalidated).toBe(false);
  });

  it("leaves the directory alone on any other refusal", async () => {
    const queryClient = createTestQueryClient();
    const asked = [...CHAPTER_DIRECTORY_KEY, "search", "kappa", null];
    queryClient.setQueryData(asked, []);
    const client = {
      POST: vi.fn().mockResolvedValue({ error: { statusCode: 500 } }),
    };
    const { result } = renderHook(() => useOnboardChapter(), {
      wrapper: createHookWrapper({ client, queryClient }),
    });

    await expect(result.current.mutateAsync(body)).rejects.toBeTruthy();
    expect(queryClient.getQueryState(asked)?.isInvalidated).toBe(false);
  });
});
