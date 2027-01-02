import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import {
  googleDriveStatusQuery,
  useGoogleDriveStatus,
  type GoogleDriveStatus,
} from "./use-google-drive";
import type { FrappClient } from "./use-frapp-client";

const status = (
  over: Partial<NonNullable<GoogleDriveStatus["connection"]>>,
): GoogleDriveStatus => ({
  available: true,
  picker: null,
  service_account_email: "docs@frapp.example",
  connection: {
    folder_id: "drive-1",
    folder_name: "Chapter files",
    folder_url: "https://drive.google.com/drive/folders/drive-1",
    status: "active",
    connected_at: "2026-11-01T12:00:00Z",
    last_synced_at: null,
    synced_count: 0,
    skipped_count: 0,
    folders_left_out: 0,
    who_can_see: null,
    syncing: true,
    ...over,
  },
  access: null,
});

describe("useGoogleDriveStatus", () => {
  it("re-reads the documents as a pass says more files are in, and when it ends", async () => {
    const client = {
      GET: vi.fn().mockResolvedValue({
        data: status({}),
        error: undefined,
        response: { ok: true, status: 200 },
      }),
    } as unknown as FrappClient;
    const queryClient = createTestQueryClient();
    const reread = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useGoogleDriveStatus(), {
      wrapper: createHookWrapper({ client, queryClient, chapterId: "chap-1" }),
    });
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(reread).not.toHaveBeenCalled();

    const { queryKey } = googleDriveStatusQuery(client, "chap-1");
    const answers: [GoogleDriveStatus, number][] = [
      [status({ synced_count: 40 }), 1],
      // The same answer again reads nothing.
      [status({ synced_count: 40, skipped_count: 1 }), 1],
      [status({ synced_count: 90 }), 2],
      [status({ synced_count: 90, syncing: false }), 3],
    ];
    for (const [answer, times] of answers) {
      act(() => void queryClient.setQueryData(queryKey, answer));
      await waitFor(() => expect(result.current.data).toEqual(answer));
      expect(reread).toHaveBeenCalledTimes(times);
    }
    expect(reread).toHaveBeenLastCalledWith({ queryKey: ["documents"] });
  });
});
