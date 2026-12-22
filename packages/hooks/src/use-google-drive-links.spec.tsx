import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { documentRow } from "./resources-fixtures";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import {
  useAddGoogleDriveLink,
  useGoogleDriveLinkInfo,
  useSyncGoogleDriveLink,
  type GoogleDriveLinkInfo,
} from "./use-google-drive-links";

const ok = (data: unknown, status = 200) => ({
  data,
  error: undefined,
  response: { ok: true, status },
});
const refused = (status: number, message: string) => ({
  data: undefined,
  error: { statusCode: status, message },
  response: { ok: false, status },
});

function setup(client: unknown, chapterId: string | null = "chap-1") {
  const queryClient = createTestQueryClient();
  return {
    queryClient,
    wrapper: createHookWrapper({ client, queryClient, chapterId }),
  };
}

describe("useGoogleDriveLinkInfo", () => {
  it("reads whether a Drive file can be added by link, and the address to share with", async () => {
    const info: GoogleDriveLinkInfo = {
      available: true,
      service_account_email: "frapp@example.iam.gserviceaccount.com",
    };
    const GET = vi.fn().mockResolvedValue(ok(info));
    const { result } = renderHook(() => useGoogleDriveLinkInfo(), {
      wrapper: setup({ GET }).wrapper,
    });

    await waitFor(() => expect(result.current.data).toEqual(info));
    expect(GET).toHaveBeenCalledWith("/v1/google-drive-links", {
      signal: expect.any(AbortSignal),
    });
  });

  it("waits for a chapter, and for the caller's say", () => {
    const GET = vi.fn();
    renderHook(() => useGoogleDriveLinkInfo(), {
      wrapper: setup({ GET }, null).wrapper,
    });
    renderHook(() => useGoogleDriveLinkInfo({ enabled: false }), {
      wrapper: setup({ GET }).wrapper,
    });
    expect(GET).not.toHaveBeenCalled();
  });
});

describe("useAddGoogleDriveLink", () => {
  const link = "https://docs.google.com/document/d/1AbC/edit";

  it("adds the file into a folder by name and re-reads the documents", async () => {
    const added = documentRow("Rush plan", {
      folder: "Rush",
      drive_file_id: "1AbC",
      drive_link_status: "active",
    });
    const POST = vi.fn().mockResolvedValue(ok(added, 201));
    const { wrapper, queryClient } = setup({ POST });
    const listKey = ["documents", "chap-1", "list", undefined, undefined];
    queryClient.setQueryData(listKey, []);
    const { result } = renderHook(() => useAddGoogleDriveLink(), { wrapper });

    await expect(
      result.current.mutateAsync({
        link,
        folder: "Rush",
        whoCanSee: ["tier:officers"],
      }),
    ).resolves.toBe(added);

    expect(POST).toHaveBeenCalledWith("/v1/google-drive-links", {
      body: { link, folder: "Rush", who_can_see: ["tier:officers"] },
    });
    await waitFor(() =>
      expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true),
    );
  });

  it("leaves the folder and the list out for the top level and its folder's list", async () => {
    const POST = vi.fn().mockResolvedValue(ok(documentRow("Rush plan"), 201));
    const { result } = renderHook(() => useAddGoogleDriveLink(), {
      wrapper: setup({ POST }).wrapper,
    });

    await result.current.mutateAsync({ link, folder: null, whoCanSee: null });

    expect(POST).toHaveBeenCalledWith("/v1/google-drive-links", {
      body: { link },
    });
  });

  it("sends the add once, and re-reads the documents when no answer came back", async () => {
    // The file may have landed all the same: a second send would only read
    // "already in Documents".
    const POST = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const { queryClient, wrapper } = setup({ POST });
    queryClient.setDefaultOptions({ mutations: { retry: 2, retryDelay: 0 } });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useAddGoogleDriveLink(), { wrapper });
    await expect(
      result.current.mutateAsync({ link: "https://drive.google.com/x" }),
    ).rejects.toThrow("Failed to fetch");
    expect(POST).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["documents"] });
  });

  it("rejects with the API's reason when Frapp can't open the file", async () => {
    const POST = vi
      .fn()
      .mockResolvedValue(refused(403, "Share the file with Frapp first"));
    const { result } = renderHook(() => useAddGoogleDriveLink(), {
      wrapper: setup({ POST }).wrapper,
    });

    await expect(result.current.mutateAsync({ link })).rejects.toMatchObject({
      message: "Share the file with Frapp first",
    });
  });
});

describe("useSyncGoogleDriveLink", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("asks for the check, and re-reads the documents once the API's pass has had its minute", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const POST = vi.fn().mockResolvedValue(ok(undefined, 204));
    const { wrapper, queryClient } = setup({ POST });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useSyncGoogleDriveLink(), { wrapper });

    await result.current.mutateAsync("doc-1");

    expect(POST).toHaveBeenCalledWith(
      "/v1/google-drive-links/{documentId}/sync",
      { params: { path: { documentId: "doc-1" } } },
    );
    // The route only marks the link due: reading now would show the old state.
    expect(invalidate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(69_000);
    expect(invalidate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["documents"] });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["document-previews"],
    });
  });
});
