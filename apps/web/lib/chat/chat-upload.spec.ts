import { describe, expect, it, vi } from "vitest";
import { uploadChatVideo } from "./chat-upload";

const mocks = vi.hoisted(() => ({
  uploadResumable: vi.fn(),
}));

vi.mock("@repo/hooks/resumable-upload", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/resumable-upload")>()),
  uploadResumable: mocks.uploadResumable,
}));

describe("uploadChatVideo", () => {
  it("sends for_thread: true in the mint body when forThread is set, and omits it otherwise", async () => {
    mocks.uploadResumable.mockResolvedValue(undefined);
    const mint = vi.fn(async () => ({
      upload_url: "https://storage.test/upload?token=t1",
      storage_path: "chapters/ch1/chat/c1/u1/clip.mp4",
      resumable: {
        bucket: "chat",
        path: "chapters/ch1/chat/c1/u1/clip.mp4",
        token: "t1",
      },
    }));
    const put = vi.fn(async () => undefined);
    const file = new File(["x"], "clip.mp4", { type: "video/mp4" });
    const prepared = {
      blob: new Blob(["stripped"], { type: "video/mp4" }),
      seconds: 42,
      width: 1280,
      height: 720,
      poster: null,
      thumbhash: null,
    };

    await uploadChatVideo({
      file,
      prepared,
      contentType: "video/mp4",
      channelId: "c1",
      mint,
      put,
      supabaseUrl: "https://supabase.test",
      forThread: true,
    });

    expect(mint).toHaveBeenLastCalledWith({
      id: "c1",
      body: {
        filename: "clip.mp4",
        content_type: "video/mp4",
        size_bytes: prepared.blob.size,
        duration_seconds: 42,
        for_thread: true,
      },
    });

    await uploadChatVideo({
      file,
      prepared,
      contentType: "video/mp4",
      channelId: "c1",
      mint,
      put,
      supabaseUrl: "https://supabase.test",
    });

    expect(mint).toHaveBeenLastCalledWith({
      id: "c1",
      body: {
        filename: "clip.mp4",
        content_type: "video/mp4",
        size_bytes: prepared.blob.size,
        duration_seconds: 42,
      },
    });
  });
});
