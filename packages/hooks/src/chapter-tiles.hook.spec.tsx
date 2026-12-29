/**
 * What the Chapter tab reads for Resources' tile (#7680): the summary, never
 * every file, which on a chapter's connected Drive is thousands of rows.
 */
import { renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useChapterTiles } from "./chapter-tiles";
import { documentRow } from "./resources-fixtures";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

it("names the last file from the summary alone", async () => {
  const GET = vi.fn(async (path: string) => ({
    data:
      path === "/v1/documents/summary"
        ? { folders: [], documents: [documentRow("Chapter bylaws")] }
        : [],
  }));
  const { result } = renderHook(
    () =>
      useChapterTiles({
        places: ["resources"],
        access: { permissions: [], enabledModules: { documents: true } },
      }),
    {
      wrapper: createHookWrapper({
        queryClient: createTestQueryClient(),
        client: { GET },
      }),
    },
  );
  await waitFor(() =>
    expect(result.current.resources.line).toBe("Chapter bylaws"),
  );
  expect(GET.mock.calls.map(([path]) => path)).toEqual([
    "/v1/documents/summary",
  ]);
});
