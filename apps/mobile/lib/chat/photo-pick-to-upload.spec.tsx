/** @vitest-environment jsdom */
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { createFrappClient } from "@repo/api-sdk";
import { FrappClientProvider, useRequestChatUploadUrls } from "@repo/hooks";
import { pickUploadLinks } from "@repo/hooks/pick-upload-links";
import { waitOutRateLimit } from "@repo/hooks/rate-limit-waits";
import { createTickBatcher } from "@repo/hooks/tick-batch";
import { pickChatPhotos, uploadChatPick } from "./attachment-upload";
import { describeChatPhoto } from "./photo-preview";
import { failingOnline } from "@repo/chat-core/test/staged-file";
import { chatNetworkState } from "./chat-network-state";
import { dropAllStagedPhotos } from "./staged-photos";
import { useStagedPhotos } from "./use-staged-photos";

// One pick, from the picker to the photo ready to send, through every real
// piece between: the links hook and its wait for the upload limit, the pick's
// one request, and the composer's tray. Only the picker, the file system and
// the network are stood in. The pieces' own specs each stand in the next one,
// which is how a call no phone has reached members (#8708): it sat in the
// hook every one of them faked.

const NOT_DESCRIBED = {
  width: null,
  height: null,
  thumbhash: null,
  previewUri: null,
};
vi.mock("./photo-preview", () => ({
  describeChatPhoto: vi.fn(async () => NOT_DESCRIBED),
}));

vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ userId: "member-a" }),
}));

const picker = vi.mocked(ImagePicker);
const fs = vi.mocked(FileSystem);

type LinksCall = {
  body: { files: { filename: string }[]; for_thread?: boolean };
};

const POST = vi.fn(async (_path: string, { body }: LinksCall) => ({
  data: {
    tickets: body.files.map(({ filename }) => ({
      upload_url: `https://storage.example/put/${filename}`,
      storage_path: `chapters/c/chat/m/${filename}`,
    })),
  } as unknown,
  error: undefined as unknown,
}));

beforeEach(() => {
  dropAllStagedPhotos();
  POST.mockClear();
  fs.uploadAsync.mockClear();
  fs.getInfoAsync.mockResolvedValue({ exists: true, size: 2048 } as never);
  fs.uploadAsync.mockResolvedValue({ status: 200, body: "" } as never);
  picker.requestMediaLibraryPermissionsAsync.mockResolvedValue({
    granted: true,
    canAskAgain: true,
  } as never);
  picker.launchImageLibraryAsync.mockResolvedValue({
    canceled: false,
    assets: ["a.jpg", "b.jpg"].map((name) => ({
      uri: `file:///${name}`,
      fileName: name,
      mimeType: "image/jpeg",
      fileSize: 1024,
      width: 100,
      height: 100,
    })),
  } as never);
});

/** The composer's own wiring (`composer-attach.ts`), over a stand-in client. */
function renderTray() {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <FrappClientProvider
        client={{ POST } as unknown as ReturnType<typeof createFrappClient>}
        chapterId="c"
      >
        {children}
      </FrappClientProvider>
    </QueryClientProvider>
  );
  return renderHook(
    () => ({
      requestUrls: useRequestChatUploadUrls().mutateAsync,
      tray: useStagedPhotos("ch1"),
    }),
    { wrapper },
  );
}

async function pickInto(
  result: ReturnType<typeof renderTray>["result"],
  forThread = false,
) {
  const picked = await pickChatPhotos();
  if (picked.status !== "picked") throw new Error(picked.status);
  const removed = picked.photos.map(() => new AbortController());
  const uploads = uploadChatPick(
    "ch1",
    picked.photos,
    result.current.requestUrls,
    {
      net: chatNetworkState,
      forThread,
      removed: removed.map(({ signal }) => signal),
    },
  );
  act(() =>
    result.current.tray.addPhotos(
      picked.photos.map((photo, index) => ({
        ...photo,
        upload: uploads[index]!,
        cancel: () => removed[index]!.abort(),
      })),
    ),
  );
}

const statuses = (result: ReturnType<typeof renderTray>["result"]) =>
  result.current.tray.photos.map(({ status }) => status);

describe("a chat pick, from the picker to ready to send (#8708)", () => {
  it("runs on the phone's own AbortSignal, which has neither extra", () => {
    const { signal } = new AbortController();
    expect("throwIfAborted" in signal).toBe(false);
    expect("reason" in signal).toBe(false);
  });

  it.each([
    ["a channel", false],
    ["a thread", true],
  ])(
    "in %s, asks once for the pick's links and uploads every photo",
    async (_where, forThread) => {
      const { result } = renderTray();
      await pickInto(result, forThread);

      await waitFor(() => expect(statuses(result)).toEqual(["ready", "ready"]));
      expect(POST).toHaveBeenCalledTimes(1);
      expect(POST.mock.calls[0]![1].body.for_thread ?? false).toBe(forThread);
      expect(fs.uploadAsync).toHaveBeenCalledTimes(2);
    },
  );

  it("uploads on Try again after the links request failed", async () => {
    POST.mockResolvedValueOnce({
      data: undefined,
      error: { statusCode: 503, message: "Unavailable" },
    });
    const { result } = renderTray();
    await act(() => failingOnline(() => pickInto(result)));
    expect(statuses(result)).toEqual(["failed", "failed"]);

    const [first] = result.current.tray.photos;
    act(() => result.current.tray.retryPhoto(first!.key));

    await waitFor(() => expect(statuses(result)).toEqual(["ready", "failed"]));
  });

  it("drops a removed photo from the pick's request, and sends the other", async () => {
    const { result } = renderTray();
    // Hold the first photo's preparation, so the pick hasn't asked yet.
    let release: (() => void) | undefined;
    vi.mocked(describeChatPhoto).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve(NOT_DESCRIBED);
        }),
    );
    await pickInto(result);
    const [, second] = result.current.tray.photos;
    act(() => result.current.tray.removePhoto(second!.key));
    await waitFor(() => expect(release).toBeDefined());
    release!();

    await waitFor(() => expect(statuses(result)).toEqual(["ready"]));
    expect(POST.mock.calls.map(([, { body }]) => body.files.length)).toEqual([
      1,
    ]);
  });

  // A phone's signal keeps no reason, so these rejected with `undefined`,
  // which the error reporter can't tell from a failure.
  it("reads as a cancel when stopped, in every shared wait that takes a signal", async () => {
    const cancelled = expect.objectContaining({ name: "AbortError" });
    const forever = () => new Promise<never>(() => {});
    const waits: [string, (signal: AbortSignal) => Promise<unknown>][] = [
      [
        "a pick's links",
        (signal) => pickUploadLinks(1, forever).mint(0, {}, signal),
      ],
      [
        "the wait for the upload limit",
        (signal) =>
          waitOutRateLimit(() => Promise.reject({ statusCode: 429 }), {
            signal,
            sleep: forever,
          }),
      ],
      [
        "a batched read",
        (signal) =>
          createTickBatcher<object, string, string>({
            max: 10,
            keyOf: (key) => key,
            read: forever,
          })({}, "a", signal),
      ],
    ];
    for (const [name, wait] of waits) {
      const controller = new AbortController();
      const waiting = wait(controller.signal);
      // Past the batcher's own tick, so the read is out.
      await new Promise((resolve) => setTimeout(resolve, 5));
      controller.abort();
      await expect(waiting, name).rejects.toEqual(cancelled);
      await expect(wait(controller.signal), name).rejects.toEqual(cancelled);
    }
  });
});
