import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createHookWrapper } from "./test-utils";
import {
  useChapterDirectorySearch,
  type ChapterDirectoryResult,
} from "./use-chapter-directory";

const row = (id: string): ChapterDirectoryResult => ({
  id,
  org_letters: "",
  org_name: "Sample Fraternity",
  archetype: "fraternity",
  chapter_designation: id,
  university: "Sample University",
  university_short: "SU",
  founded_year: null,
  default_colors: null,
  website: null,
});

/*
 * Find your chapter keeps the last answer while the next loads (#3436): every
 * keystroke is a new query key, and with nothing kept the results fell back
 * to loading and back, moving everything under them.
 */
describe("useChapterDirectorySearch", () => {
  it("keeps the last answer, marked as an earlier query's, while the next loads", async () => {
    let answer!: (value: unknown) => void;
    const client = {
      GET: vi
        .fn()
        .mockResolvedValueOnce({ data: [row("alpha")] })
        .mockImplementationOnce(
          () => new Promise((resolve) => (answer = resolve)),
        ),
    };
    const wrapper = createHookWrapper({ client });
    const { result, rerender } = renderHook(
      ({ query }) => useChapterDirectorySearch(query),
      { wrapper, initialProps: { query: "sa" } },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    rerender({ query: "sam" });
    await waitFor(() => expect(client.GET).toHaveBeenCalledTimes(2));
    expect(result.current.isPending).toBe(false);
    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.isFetching).toBe(true);
    expect(result.current.data?.map((r) => r.id)).toEqual(["alpha"]);

    answer({ data: [row("beta")] });
    await waitFor(() =>
      expect(result.current.data?.map((r) => r.id)).toEqual(["beta"]),
    );
    expect(result.current.isPlaceholderData).toBe(false);
  });

  it("keeps no answer once the query is too short to ask", async () => {
    const client = {
      GET: vi.fn().mockResolvedValue({ data: [row("alpha")] }),
    };
    const wrapper = createHookWrapper({ client });
    const { result, rerender } = renderHook(
      ({ query }) => useChapterDirectorySearch(query),
      { wrapper, initialProps: { query: "sa" } },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    rerender({ query: "s" });
    expect(result.current.data).toBeUndefined();
    expect(client.GET).toHaveBeenCalledTimes(1);
  });

  it("keeps no answer from before the search switched off", async () => {
    let answer!: (value: unknown) => void;
    const client = {
      GET: vi
        .fn()
        .mockResolvedValueOnce({ data: [row("sigma")] })
        .mockImplementationOnce(
          () => new Promise((resolve) => (answer = resolve)),
        )
        .mockResolvedValue({ data: [row("kappa-2")] }),
    };
    const wrapper = createHookWrapper({ client });
    const { result, rerender } = renderHook(
      ({ query }) => useChapterDirectorySearch(query),
      { wrapper, initialProps: { query: "sigma" } },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    rerender({ query: "s" });
    rerender({ query: "kappa" });
    await waitFor(() => expect(client.GET).toHaveBeenCalledTimes(2));
    expect(result.current.isPending).toBe(true);
    expect(result.current.isPlaceholderData).toBe(false);
    expect(result.current.data).toBeUndefined();

    answer({ data: [row("kappa")] });
    await waitFor(() =>
      expect(result.current.data?.map((r) => r.id)).toEqual(["kappa"]),
    );

    // Searching on from a real answer keeps it again.
    rerender({ query: "kappas" });
    await waitFor(() => expect(client.GET).toHaveBeenCalledTimes(3));
    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.data?.map((r) => r.id)).toEqual(["kappa"]);
  });
});
