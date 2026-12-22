import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Add photos on the phone in the new Frapp (#7694): its three sources,
 * picks kept across them, the 50-a-time cap, the commit's words and gates,
 * and a failed send keeping what didn't go up. The send itself
 * (`lib/photos/add-photos.ts`) has its own spec; here it is stood in.
 */
const h = vi.hoisted(() => ({
  offline: null as string | null,
  channels: [] as { id: string; name: string }[],
  channelPhotos: [] as Record<string, unknown>[],
  pick: vi.fn<(room: number) => Promise<unknown>>(),
  take: vi.fn<() => Promise<unknown>>(),
  send: vi.fn<(input: unknown, deps: unknown) => Promise<unknown>>(),
  offerSettings: vi.fn<(reason: string) => void>(),
  onClose: vi.fn(),
}));

const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/frapp/ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

const query = (data: unknown) => ({
  data,
  isPending: data === undefined,
  isSuccess: data !== undefined,
  isError: false,
  isFetching: false,
  isFetchingNextPage: false,
  hasNextPage: false,
  fetchNextPage: vi.fn(),
  error: null,
  refetch: vi.fn(),
});

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useAlbumSourceChannels: () => query(h.channels),
  useChannelPhotos: (channelId: string | null) =>
    query(
      channelId
        ? { pages: [{ photos: h.channelPhotos, next_before: null }] }
        : undefined,
    ),
  useAlbumUploadTickets: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useAddAlbumPhotos: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ writeBlockedReason: h.offline }),
}));
vi.mock("@/lib/photos/add-photos", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/photos/add-photos")>()),
  pickAlbumPhotos: (room: number) => h.pick(room),
  takeAlbumPhoto: () => h.take(),
  sendAlbumPhotos: (input: unknown, deps: unknown) => h.send(input, deps),
}));
vi.mock("@/lib/camera-settings", () => ({
  offerCameraSettings: (reason: string) => h.offerSettings(reason),
}));

import { ALBUM_ADD_MAX, PHOTOS_COPY } from "@repo/validation";
import { AddPhotosSheet } from "@/frapp/photos/add-photos-sheet";
import { FrappUi } from "@/frapp/ui/provider";
import { Sheet } from "@/frapp/ui/sheet";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";

const image = (n: number) => ({
  uri: `file:///${n}.jpg`,
  filename: `${n}.jpg`,
  contentType: "image/jpeg",
  byteSize: 1024,
});
const channelPhoto = (n: number) => ({
  url: `https://signed/${n}.jpg`,
  preview_url: null,
  width: 800,
  height: 600,
  thumbhash: null,
  attachment_id: `att-${n}`,
  message_id: `m-${n}`,
  created_at: "2026-11-01T00:00:00Z",
});

let tree: ReactTestRenderer | undefined;
const draw = async () => {
  await act(async () => {
    tree = create(
      <FrappUi>
        <AddPhotosSheet open albumId="a-formal" onClose={h.onClose} />
      </FrappUi>,
    );
  });
};
const text = () => screenText(tree!);
const { find, press } = pressByLabel(() => tree!);
const checkboxes = () =>
  tree!.root.findAll(
    (node) =>
      typeof node.type === "string" &&
      typeof node.props.onPress === "function" &&
      node.props.accessibilityRole === "checkbox",
  );
/** The commit: the one button whose name starts "Add" or reads Uploading. */
const commit = () => find(/^(Add|Uploading)/)[0]!;

beforeEach(() => {
  vi.clearAllMocks();
  h.offline = null;
  h.channels = [
    { id: "ch-rush", name: "rush" },
    { id: "ch-general", name: "general" },
  ];
  h.channelPhotos = [channelPhoto(1), channelPhoto(2)];
  h.pick.mockResolvedValue({
    status: "picked",
    images: [image(1)],
    refused: null,
  });
  h.send.mockResolvedValue({ status: "added", count: 1 });
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("Add photos on the phone", () => {
  it("offers Upload, Take photo and From a channel, and reads Add photos with nothing picked", async () => {
    await draw();
    expect(text()).toContain(PHOTOS_COPY.upload);
    expect(text()).toContain(PHOTOS_COPY.takePhoto);
    expect(text()).toContain(PHOTOS_COPY.fromChannel);
    expect(commit().props.accessibilityLabel).toBe(PHOTOS_COPY.addPhotos);
    await press(PHOTOS_COPY.addPhotos);
    expect(h.send).not.toHaveBeenCalled();
  });

  it("keeps picks from the library, the camera and a channel together, and adds them in one go", async () => {
    h.take.mockResolvedValue({ status: "picked", image: image(2) });
    await draw();
    await press(PHOTOS_COPY.upload);
    expect(h.pick).toHaveBeenCalledWith(ALBUM_ADD_MAX);
    await press(PHOTOS_COPY.takePhoto);
    expect(tree!.root.findByType(Sheet).props.cancel).toBe(true);
    await press(new RegExp(`^${PHOTOS_COPY.fromChannel}`));
    // Choosing the channel is a step with its own Back, so no Cancel.
    expect(tree!.root.findByType(Sheet).props.cancel).toBe(false);
    // The channels, in name order.
    expect(text().indexOf("#general")).toBeLessThan(text().indexOf("#rush"));
    await press("#general");
    // The two uploads, then the channel's two photos.
    expect(checkboxes()).toHaveLength(4);
    await act(async () => checkboxes()[3]!.props.onPress());
    expect(commit().props.accessibilityLabel).toBe("Add 3 photos");
    await act(async () => commit().props.onPress());
    expect(h.send).toHaveBeenCalledWith(
      {
        albumId: "a-formal",
        images: [image(1), image(2)],
        chatAttachmentIds: ["att-2"],
      },
      expect.anything(),
    );
    expect(h.onClose).toHaveBeenCalled();
  });

  it("asks the library for only the room left, and says so at the cap", async () => {
    h.pick.mockResolvedValue({
      status: "picked",
      images: Array.from({ length: ALBUM_ADD_MAX }, (_, n) => image(n)),
      refused: null,
    });
    await draw();
    await press(PHOTOS_COPY.upload);
    expect(text()).toContain(PHOTOS_COPY.tooMany);
    // Full: Upload and Take photo can't add more.
    expect(find(PHOTOS_COPY.upload)).toHaveLength(0);
  });

  it("says why some library photos weren't picked", async () => {
    h.pick.mockResolvedValue({
      status: "picked",
      images: [image(1)],
      refused: PHOTOS_COPY.skipped,
    });
    await draw();
    await press(PHOTOS_COPY.upload);
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error", line: PHOTOS_COPY.skipped }),
    );
  });

  it("offers Settings when the camera is off for good", async () => {
    h.take.mockResolvedValue({ status: "blocked", reason: "Camera is off" });
    await draw();
    await press(PHOTOS_COPY.takePhoto);
    expect(h.offerSettings).toHaveBeenCalledWith("Camera is off");
  });

  it("keeps the photos that didn't go up, with why, to try again", async () => {
    h.pick.mockResolvedValue({
      status: "picked",
      images: [image(1), image(2)],
      refused: null,
    });
    h.send.mockResolvedValue({
      status: "partial",
      count: 1,
      failed: [image(2)],
      reason: "That photo didn't upload.",
      retryable: true,
    });
    await draw();
    await press(PHOTOS_COPY.upload);
    await act(async () => commit().props.onPress());
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: "That photo didn't upload.",
      }),
    );
    expect(commit().props.accessibilityLabel).toBe("Add 1 photo");
    expect(h.onClose).not.toHaveBeenCalled();
  });

  it("says a refused add, and keeps every pick", async () => {
    h.send.mockRejectedValue({ status: 500 });
    await draw();
    await press(PHOTOS_COPY.upload);
    await act(async () => commit().props.onPress());
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: expect.stringContaining("Couldn't add the photos."),
      }),
    );
    expect(commit().props.accessibilityLabel).toBe("Add 1 photo");
  });

  it("doesn't send offline", async () => {
    h.offline = "Offline";
    await draw();
    await press(PHOTOS_COPY.upload);
    await act(async () => commit().props.onPress());
    expect(h.send).not.toHaveBeenCalled();
  });

  it("says when a channel has no photos, or there's no channel to pull from", async () => {
    h.channelPhotos = [];
    await draw();
    await press(new RegExp(`^${PHOTOS_COPY.fromChannel}`));
    await press("#general");
    expect(text()).toContain(PHOTOS_COPY.noChannelPhotos);
    act(() => tree!.unmount());
    h.channels = [];
    await draw();
    expect(text()).toContain(PHOTOS_COPY.noChannels);
  });
});
