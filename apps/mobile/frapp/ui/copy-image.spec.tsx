import * as Clipboard from "expo-clipboard";
import * as FileSystem from "expo-file-system/legacy";
import { ImageManipulator } from "expo-image-manipulator";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PHOTO_MAX_EDGE, PHOTOS_COPY } from "@repo/validation";
import { copyImage, useCopyImage } from "./copy-image";
import type { PhotoAction } from "@repo/ui/phone/photo-viewer";
import { writeClipboard } from "@repo/ui/phone/copy";

/**
 * Copy Image on the phone (#8634). The download, the redraw and the clipboard
 * are native, so what these pin is what each is handed, what is said and what
 * is recorded; the picture itself is the phone's.
 */
const h = vi.hoisted(() => ({
  toasts: [] as string[],
  /** The last error toast's Try again. */
  retry: undefined as (() => void) | undefined,
  events: [] as [string, Record<string, unknown>][],
}));
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@repo/ui/phone/toast", () => ({
  toast: (message: { line: string }) => h.toasts.push(message.line),
  errorToast: (message: { line: string; retry?: () => void }) => {
    h.toasts.push(message.line);
    h.retry = message.retry;
  },
}));
vi.mock("@repo/observability/identified-posthog", () => ({
  captureUiEvent: (event: string, properties: Record<string, unknown>) =>
    h.events.push([event, properties]),
}));

const fs = vi.mocked(FileSystem);
const setImage = vi.mocked(Clipboard.setImageAsync);
const manipulate = vi.mocked(ImageManipulator.manipulate);

const PHOTO = {
  id: "a1",
  url: "https://storage.example.test/signed/a1?token=secret",
  contentType: "image/jpeg",
};

/** What the redraw was asked for. */
let resized: unknown[];
let saved: Record<string, unknown>[];

function pictureOf(width: number, height: number, base64 = "cGl4ZWxz") {
  manipulate.mockImplementation((() => {
    const context = {
      release: () => undefined,
      resize: (to: unknown) => {
        resized.push(to);
        return context;
      },
      renderAsync: async () => ({
        width,
        height,
        release: () => undefined,
        saveAsync: async (options: Record<string, unknown>) => {
          saved.push(options);
          return { uri: "file:///cache/drawn", base64 };
        },
      }),
    };
    return context;
  }) as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  h.toasts = [];
  h.events = [];
  resized = [];
  saved = [];
  pictureOf(1600, 1200);
  setImage.mockResolvedValue(undefined);
  fs.deleteAsync.mockResolvedValue(undefined);
  fs.downloadAsync.mockImplementation(async (_url, uri) => ({
    uri,
    status: 200,
    headers: { "Content-Type": "image/png" },
    mimeType: null,
  }));
});

describe("copyImage", () => {
  it("puts the photo on the clipboard as a picture, says so and records it", async () => {
    await copyImage(PHOTO);
    expect(fs.downloadAsync).toHaveBeenCalledWith(
      PHOTO.url,
      expect.stringContaining("photo-copy/a1-"),
      // A background session, iOS's default, waits for a signal and never fails.
      { sessionType: FileSystem.FileSystemSessionType.FOREGROUND },
    );
    expect(saved).toEqual([
      expect.objectContaining({ base64: true, format: "jpeg" }),
    ]);
    expect(resized).toEqual([]);
    expect(setImage).toHaveBeenCalledWith("cGl4ZWxz");
    expect(h.toasts).toEqual([PHOTOS_COPY.imageCopied]);
    expect(h.events).toEqual([["copied", { target: "Copy Image", ok: true }]]);
  });

  it("leaves no copy of the photo in the cache", async () => {
    await copyImage(PHOTO);
    expect(fs.deleteAsync.mock.calls.map(([uri]) => uri)).toEqual([
      "file:///cache/drawn",
      expect.stringContaining("photo-copy/a1-"),
    ]);
  });

  it("keeps a PNG's see-through parts, going by the sent type when none is declared", async () => {
    await copyImage({ id: "p1", url: PHOTO.url });
    expect(saved[0]).toMatchObject({ format: "png" });
  });

  it.each([
    [4032, 3024, { width: PHOTO_MAX_EDGE }],
    [3024, 4032, { height: PHOTO_MAX_EDGE }],
  ])(
    "brings a %i by %i photo down to the phone's photo size",
    async (width, height, to) => {
      pictureOf(width, height);
      await copyImage(PHOTO);
      expect(resized).toEqual([to]);
    },
  );

  it.each([
    [
      "download",
      () =>
        fs.downloadAsync.mockResolvedValue({
          uri: "file:///cache/x",
          status: 400,
          headers: {},
          mimeType: null,
        }),
    ],
    ["convert", () => pictureOf(10, 10, "")],
    ["refused", () => setImage.mockRejectedValue(new Error("no"))],
  ])("says so and records why when it fails: %s", async (why, breaks) => {
    breaks();
    await copyImage(PHOTO);
    expect(h.toasts).toEqual([PHOTOS_COPY.copyImageFailed]);
    expect(h.events).toEqual([
      ["copied", { target: "Copy Image", ok: false, why }],
    ]);
    expect(JSON.stringify(h.events)).not.toContain("token");
  });

  it("copies the photo again from the failure's Try again", async () => {
    setImage.mockRejectedValueOnce(new Error("no"));
    await copyImage(PHOTO);
    h.retry!();
    await vi.waitFor(() =>
      expect(h.toasts).toEqual([
        PHOTOS_COPY.copyImageFailed,
        PHOTOS_COPY.imageCopied,
      ]),
    );
  });

  it("copies once for two presses while the photo is on its way", async () => {
    await Promise.all([copyImage(PHOTO), copyImage(PHOTO)]);
    expect(setImage).toHaveBeenCalledTimes(1);
    expect(h.toasts).toHaveLength(1);
    await copyImage(PHOTO);
    expect(setImage).toHaveBeenCalledTimes(2);
  });
});

describe("a copy with something newer after it", () => {
  /** Holds the download until `land` is called. */
  function slowDownload() {
    let land = () => undefined as void;
    fs.downloadAsync.mockImplementationOnce(async (_url, uri) => {
      await new Promise<void>((done) => (land = done));
      return { uri, status: 200, headers: {}, mimeType: null };
    });
    return () => land();
  }

  it("never lands over words copied since, and leaves the word to them", async () => {
    const land = slowDownload();
    const copying = copyImage(PHOTO);
    await vi.waitFor(() => expect(fs.downloadAsync).toHaveBeenCalled());
    await writeClipboard("Friday at 7", "Copy text");
    land();
    await copying;
    expect(setImage).not.toHaveBeenCalled();
    expect(h.toasts).toEqual([]);
    expect(h.events.at(-1)).toEqual([
      "copied",
      { target: "Copy Image", ok: false, why: "replaced" },
    ]);
  });

  it("never lands over a photo pressed since, and copies that photo's own file", async () => {
    const land = slowDownload();
    const first = copyImage(PHOTO);
    await vi.waitFor(() => expect(fs.downloadAsync).toHaveBeenCalled());
    await copyImage({ ...PHOTO, id: "a2" });
    // Pressed again, the first photo is a new copy, not the one given up.
    await copyImage(PHOTO);
    land();
    await first;
    expect(setImage).toHaveBeenCalledTimes(2);
    expect(h.toasts).toEqual([
      PHOTOS_COPY.imageCopied,
      PHOTOS_COPY.imageCopied,
    ]);
    const files = fs.downloadAsync.mock.calls.map(([, uri]) => uri);
    expect(new Set(files).size).toBe(3);
  });
});

describe("the viewers' Copy Image", () => {
  let action: PhotoAction | null = null;
  function Probe({ photo }: { photo: typeof PHOTO | null }) {
    action = useCopyImage(photo);
    return null;
  }

  it("is busy while its photo is on the way, and none with no photo shown", async () => {
    let land = () => undefined as void;
    setImage.mockImplementationOnce(
      () => new Promise<void>((done) => (land = done)),
    );
    let tree: ReactTestRenderer;
    act(() => {
      tree = create(<Probe photo={PHOTO} />);
    });
    expect(action).toMatchObject({ label: "Copy Image", busy: false });
    await act(async () => action!.onPress());
    expect(action!.busy).toBe(true);
    act(() => tree.update(<Probe photo={{ ...PHOTO, id: "a2" }} />));
    expect(action!.busy).toBe(false);
    act(() => tree.update(<Probe photo={PHOTO} />));
    await act(async () => land());
    expect(action!.busy).toBe(false);
    act(() => tree.update(<Probe photo={null} />));
    expect(action).toBeNull();
    act(() => tree.unmount());
  });
});
