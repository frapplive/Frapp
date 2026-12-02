/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PHOTOS_COPY } from "@repo/validation";
import { FrappThemeProvider } from "@/lib/theme";

/**
 * Add photos (#6263), rendered with its hooks stood in: the commit's words
 * and gates, and what one add sends from each source.
 */
type Option = { value: string | null; label: string };

const h = vi.hoisted(() => ({
  offline: null as string | null,
  channels: [] as { id: string; name: string }[],
  channelPhotos: [] as Record<string, unknown>[],
  tickets: vi.fn<(files: unknown[]) => Promise<unknown[]>>(),
  add: vi.fn<(input: unknown) => Promise<unknown>>(),
  pick: vi.fn<(room: number) => Promise<unknown>>(),
  take: vi.fn<() => Promise<unknown>>(),
  offerSettings: vi.fn<(reason: string) => void>(),
  channelSheet: null as null | {
    options: Option[];
    onSelect: (value: string | null) => void;
  },
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});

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
  useAlbumSourceChannels: () => query(h.channels),
  useChannelPhotos: (channelId: string | null) =>
    query(
      channelId
        ? { pages: [{ photos: h.channelPhotos, next_before: null }] }
        : undefined,
    ),
  useAlbumUploadTickets: () => ({ mutateAsync: h.tickets, isPending: false }),
  useAddAlbumPhotos: () => ({ mutateAsync: h.add, isPending: false }),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ writeBlockedReason: h.offline }),
}));
vi.mock("@/lib/chapter-branding", () => ({
  useChapterBranding: () => ({ accent: "#CB9FFF" }),
}));
vi.mock("@/lib/chat/photo-preview", () => ({
  describeChatPhoto: vi.fn(async () => ({
    width: 800,
    height: 600,
    thumbhash: null,
    previewUri: null,
  })),
}));
vi.mock("@/lib/photos/add-photos", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/photos/add-photos")>()),
  pickAlbumPhotos: (room: number) => h.pick(room),
  takeAlbumPhoto: () => h.take(),
}));
vi.mock("@/lib/camera-settings", () => ({
  offerCameraSettings: (reason: string) => h.offerSettings(reason),
}));
vi.mock("@/components/option-sheet", async () => {
  const React = await import("react");
  return {
    OptionSheet: React.forwardRef(function OptionSheet(props: {
      options: Option[];
      onSelect: (value: string | null) => void;
    }) {
      h.channelSheet = props;
      return null;
    }),
  };
});

import { AddPhotosSheet } from "./add-photos-sheet";
import { ListRow } from "@/components/list-section";
import { TaskBarPill } from "@/components/tasks/task-action-bar";

function render(): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <AddPhotosSheet albumId="a-formal" />
      </FrappThemeProvider>,
    );
  });
  return tree;
}

/** A node the modal hands its parts as, drawn on its own. */
function draw(node: React.ReactNode): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<FrappThemeProvider>{node}</FrappThemeProvider>);
  });
  return tree;
}

/** The commit pill, drawn through the modal's footer. */
function pill(tree: ReactTestRenderer) {
  const modal = tree.root.findByType("BottomSheetModal" as never);
  const footer = draw(modal.props.footerComponent({}));
  return footer.root.findByType(TaskBarPill).props as {
    label: string;
    disabled: boolean;
    hint?: string;
    onPress: () => void;
  };
}

/** The grid's rows, drawn the way the list would. */
function gridCells(tree: ReactTestRenderer) {
  const list = tree.root.findByType("BottomSheetFlatList" as never);
  return (list.props.data as unknown[][]).flatMap((row) => {
    const drawn = draw(list.props.renderItem({ item: row }));
    return drawn.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityRole === "checkbox",
    );
  });
}

const header = (tree: ReactTestRenderer) => {
  const list = tree.root.findByType("BottomSheetFlatList" as never);
  return draw(list.props.ListHeaderComponent);
};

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

beforeEach(() => {
  vi.clearAllMocks();
  h.offline = null;
  h.channels = [{ id: "ch-general", name: "general" }];
  h.channelPhotos = [channelPhoto(1), channelPhoto(2)];
  h.tickets.mockReset().mockImplementation(async (files) =>
    files.map((_, n) => ({
      upload_url: `https://signed/put-${n}`,
      storage_path: `chapters/c/photos/${n}/photo.jpg`,
      preview_upload_url: null,
      preview_storage_path: null,
    })),
  );
  h.add.mockReset().mockResolvedValue({});
  h.pick.mockReset();
  h.take.mockReset();
  h.channelSheet = null;
});

describe("Add photos (#6263)", () => {
  it("reads Add photos and is off with nothing picked", () => {
    const commit = pill(render());
    expect(commit.label).toBe(PHOTOS_COPY.addPhotos);
    expect(commit.disabled).toBe(true);
  });

  it("offers Upload, Take photo and From a channel", () => {
    const labels = header(render())
      .root.findAllByType(ListRow)
      .map((row) => row.props.label);
    expect(labels).toEqual([
      PHOTOS_COPY.upload,
      PHOTOS_COPY.takePhoto,
      PHOTOS_COPY.fromChannel,
    ]);
  });

  const takeRow = (tree: ReactTestRenderer) =>
    header(tree)
      .root.findAllByType(ListRow)
      .find((row) => row.props.label === PHOTOS_COPY.takePhoto)!;

  it("picks a shot from the camera (#6464) beside the library's, and adds it", async () => {
    h.take.mockResolvedValue({
      status: "picked",
      image: {
        uri: "file:///shot.jpg",
        filename: "shot.jpg",
        contentType: "image/jpeg",
        byteSize: 2048,
      },
    });
    const tree = render();
    const take = takeRow(tree);
    await act(async () => take.props.onPress());
    expect(gridCells(tree)).toHaveLength(1);
    const commit = pill(tree);
    expect(commit.label).toBe("Add 1 photo");
    await act(async () => commit.onPress());
    expect(h.tickets).toHaveBeenCalledWith([
      expect.objectContaining({ filename: "shot.jpg", size_bytes: 2048 }),
    ]);
    expect(h.add).toHaveBeenCalledTimes(1);
  });

  it("offers Settings when the camera is off for good, and says the rest", async () => {
    h.take.mockResolvedValue({ status: "blocked", reason: "Off." });
    const tree = render();
    const take = takeRow(tree);
    await act(async () => take.props.onPress());
    expect(h.offerSettings).toHaveBeenCalledWith("Off.");

    h.take.mockResolvedValue({ status: "refused", reason: "Ask again." });
    const again = takeRow(tree);
    await act(async () => again.props.onPress());
    expect(JSON.stringify(header(tree).toJSON())).toContain("Ask again.");
  });

  it("sizes itself to its rows, and takes the height once a channel's photos show", () => {
    const tree = render();
    const modal = () => tree.root.findByType("BottomSheetModal" as never);
    const list = () => tree.root.findByType("BottomSheetFlatList" as never);
    // One flat object, never an array: the sheet library hands it to
    // `StyleSheet.compose`, which throws on a third style.
    const style = () =>
      list().props.contentContainerStyle as { minHeight?: number };
    const minHeight = () => {
      expect(Array.isArray(style())).toBe(false);
      return style().minHeight;
    };
    expect(modal().props.enableDynamicSizing).toBe(true);
    expect(modal().props.snapPoints).toBeUndefined();
    expect(minHeight()).toBeUndefined();
    act(() => h.channelSheet!.onSelect("ch-general"));
    expect(minHeight()).toBeGreaterThan(0);
  });

  it("adds the photos picked from a channel, in one add", async () => {
    const tree = render();
    act(() => h.channelSheet!.onSelect("ch-general"));
    const [first] = gridCells(tree);
    act(() => first!.props.onPress());
    const commit = pill(tree);
    expect(commit.label).toBe("Add 1 photo");
    expect(commit.disabled).toBe(false);
    await act(async () => commit.onPress());
    expect(h.tickets).not.toHaveBeenCalled();
    expect(h.add).toHaveBeenCalledWith({
      albumId: "a-formal",
      chat_attachment_ids: ["att-1"],
    });
  });

  it("uploads library picks, then adds them beside channel picks", async () => {
    h.pick.mockResolvedValue({
      status: "picked",
      images: [
        {
          uri: "file:///one.jpg",
          filename: "one.jpg",
          contentType: "image/jpeg",
          byteSize: 1024,
        },
      ],
      refused: null,
    });
    const tree = render();
    const upload = header(tree)
      .root.findAllByType(ListRow)
      .find((row) => row.props.label === PHOTOS_COPY.upload)!;
    await act(async () => upload.props.onPress());
    act(() => h.channelSheet!.onSelect("ch-general"));
    const cells = gridCells(tree);
    // The library pick, then the channel's two.
    expect(cells).toHaveLength(3);
    act(() => cells[2]!.props.onPress());
    const commit = pill(tree);
    expect(commit.label).toBe("Add 2 photos");
    await act(async () => commit.onPress());
    expect(h.tickets).toHaveBeenCalledWith([
      { filename: "one.jpg", content_type: "image/jpeg", size_bytes: 1024 },
    ]);
    expect(h.add).toHaveBeenCalledWith({
      albumId: "a-formal",
      uploads: [
        {
          storage_path: "chapters/c/photos/0/photo.jpg",
          preview_storage_path: null,
          width: 800,
          height: 600,
          thumbhash: null,
        },
      ],
      chat_attachment_ids: ["att-2"],
    });
  });

  it("is off offline, and says why to a screen reader", () => {
    h.offline = "You're offline.";
    const tree = render();
    act(() => h.channelSheet!.onSelect("ch-general"));
    const [cell] = gridCells(tree);
    act(() => cell!.props.onPress());
    const commit = pill(tree);
    expect(commit.disabled).toBe(true);
    expect(commit.hint).toBe("You're offline.");
  });
});
