/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { useLocalSearchParams, useRouter } from "expo-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PHOTOS_COPY } from "@repo/validation";
import { describeLoadFailure } from "@repo/hooks/error-copy";
import { FrappThemeProvider } from "@/lib/theme";
import { drawnText, screenText } from "@/test/screen-text";

/**
 * Photos on the phone (#6263), rendered: the albums grid's states and its
 * long press for an album the viewer may edit, and an album's ⋯ and photo
 * menus, gated on `can_edit`. The screens live under `app/`, so their spec
 * lives here (`lib/routes.spec.ts`).
 */
type NameSheetProps = {
  title: string;
  initialName?: string;
  onSubmit: (name: string) => Promise<string | null>;
};

const h = vi.hoisted(() => ({
  albums: undefined as unknown,
  albumsError: null as unknown,
  album: undefined as unknown,
  albumError: null as unknown,
  offline: null as string | null,
  create: vi.fn<(title: string) => Promise<unknown>>(),
  update: vi.fn<(input: unknown) => Promise<unknown>>(),
  deleteAlbum: vi.fn<(id: string) => Promise<unknown>>(),
  removePhoto: vi.fn<(input: unknown) => Promise<unknown>>(),
  confirm: vi.fn<(input: unknown) => Promise<boolean>>(),
  nameSheets: new Map<string, NameSheetProps>(),
  present: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});

const query = (data: unknown, error: unknown = null) => ({
  data,
  isPending: data === undefined && !error,
  isSuccess: data !== undefined,
  isError: !!error,
  isFetching: false,
  error,
  refetch: vi.fn(async () => ({ data })),
});
const mutation = (mutateAsync: (input: never) => Promise<unknown>) => ({
  mutate: vi.fn(),
  mutateAsync,
  isPending: false,
});

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  usePhotoAlbums: (options?: { enabled?: boolean }) =>
    options?.enabled === false
      ? query(undefined)
      : query(h.albums, h.albumsError),
  usePhotoAlbum: () => query(h.album, h.albumError),
  useCreatePhotoAlbum: () => mutation(h.create),
  useUpdatePhotoAlbum: () => mutation(h.update),
  useDeletePhotoAlbum: () => mutation(h.deleteAlbum),
  useRemoveAlbumPhoto: () => mutation(h.removePhoto),
}));

vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({
    state: h.offline ? "OFFLINE" : "ONLINE",
    isOffline: !!h.offline,
    isDegraded: false,
    writeBlockedReason: h.offline,
  }),
}));
vi.mock("@/lib/minutes/meetings-on", () => ({
  confirmAlert: (input: unknown) => h.confirm(input),
}));
vi.mock("@/lib/chapter-branding", () => ({
  useChapterBranding: () => ({
    accent: "#CB9FFF",
    accentPrimary: "#8E4EC6",
    accentOnPrimary: "#FFFFFF",
    logoUrl: null,
    chapterName: null,
  }),
}));
vi.mock("@/components/roles/name-sheet", async () => {
  const React = await import("react");
  return {
    NameSheet: React.forwardRef(function NameSheet(
      props: NameSheetProps,
      ref: React.Ref<{ present: () => void }>,
    ) {
      h.nameSheets.set(props.title, props);
      React.useImperativeHandle(ref, () => ({ present: h.present }));
      return null;
    }),
  };
});
vi.mock("@/components/photos/add-photos-sheet", async () => {
  const React = await import("react");
  return {
    AddPhotosSheet: React.forwardRef(function AddPhotosSheet(
      _props: unknown,
      ref: React.Ref<{ present: () => void }>,
    ) {
      React.useImperativeHandle(ref, () => ({ present: h.present }));
      return null;
    }),
  };
});

import PhotosScreen from "@/app/(app)/photos";
import PhotoAlbumScreen from "@/app/(app)/photo-album";
import {
  currentItemMenu,
  dismissItemMenu,
  ItemActionsMenu,
} from "@/components/item-actions-menu";
import { InOverlayLayer } from "@/components/overlay-layer";
import { PlaceEmptyState } from "@/components/place-empty-state";
import { ErrorState } from "@/components/state-block";
import {
  AlbumGridSkeleton,
  PhotoGridSkeleton,
  albumCoverCacheKey,
} from "@/components/photos/photo-grids";
import { AlbumImage } from "@/components/photos/album-image";
import { ScreenShell } from "@/components/screen-shell";

const OFFLINE = "You're offline. This will work once you're back online.";

const mounted: ReactTestRenderer[] = [];
function render(element: React.ReactElement): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<FrappThemeProvider>{element}</FrappThemeProvider>);
  });
  mounted.push(tree);
  return tree;
}

const pressables = (tree: ReactTestRenderer, label: string) =>
  tree.root.findAll(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      node.props.accessibilityLabel === label,
  );

/** The labels of the glass menu a row's long press opens. */
function longPressMenu(tree: ReactTestRenderer, label: string): string[] {
  const row = pressables(tree, label)[0]!;
  act(() => row.props.onLongPress?.({ nativeEvent: { pageY: 200 } }));
  const menu = tree.root.findAllByType(ItemActionsMenu)[0];
  const target = menu?.props.target as
    { actions: { label: string }[] } | null | undefined;
  return target ? target.actions.map((action) => action.label) : [];
}

const image = {
  url: "https://signed/full.jpg",
  preview_url: "https://signed/preview.jpg",
  width: 1200,
  height: 800,
  thumbhash: null,
};
const summary = (over: Record<string, unknown> = {}) => ({
  id: "a-formal",
  title: "Spring formal",
  photo_count: 12,
  cover: image,
  cover_photo_id: "p-1",
  created_by: "u-me",
  can_edit: false,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
  ...over,
});
const photo = (id: string, over: Record<string, unknown> = {}) => ({
  ...image,
  id,
  source: "upload",
  added_by: "u-me",
  channel_id: null,
  message_id: null,
  created_at: "2026-11-01T00:00:00Z",
  ...over,
});
const album = (over: Record<string, unknown> = {}) => ({
  id: "a-formal",
  title: "Spring formal",
  cover_photo_id: "p-1",
  cover_chosen: false,
  created_by: "u-me",
  can_edit: false,
  photos: [photo("p-1"), photo("p-2", { source: "chat" }), photo("p-3")],
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  h.albums = [summary(), summary({ id: "a-rush", title: "Rush week" })];
  h.albumsError = null;
  h.album = album();
  h.albumError = null;
  h.offline = null;
  h.create.mockReset().mockResolvedValue({ id: "a-new", title: "Retreat" });
  h.update.mockReset().mockResolvedValue({});
  h.deleteAlbum.mockReset().mockResolvedValue("a-formal");
  h.removePhoto.mockReset().mockResolvedValue({});
  h.confirm.mockReset().mockResolvedValue(true);
  h.nameSheets.clear();
  vi.mocked(useLocalSearchParams).mockReturnValue({ id: "a-formal" });
});

afterEach(() => {
  act(() => {
    for (const tree of mounted.splice(0)) tree.unmount();
    dismissItemMenu();
  });
});

describe("Photos (#6263)", () => {
  it("draws each album with its title and photo count", () => {
    const text = screenText(render(<PhotosScreen />));
    expect(text).toContain("Spring formal");
    expect(text).toContain("Rush week");
    expect(text).toContain("12 photos");
  });

  it("draws the grid's shape while the albums load", () => {
    h.albums = undefined;
    const tree = render(<PhotosScreen />);
    expect(tree.root.findAllByType(AlbumGridSkeleton)).toHaveLength(1);
  });

  it("says No albums yet in one line pointing to the +, the screen's one New album", () => {
    h.albums = [];
    const tree = render(<PhotosScreen />);
    expect(tree.root.findAllByType(PlaceEmptyState)).toHaveLength(0);
    expect(screenText(tree)).toContain(
      `${PHOTOS_COPY.emptyChapter}. Tap + to make the first album.`,
    );
    const create = pressables(tree, PHOTOS_COPY.newAlbum);
    expect(create).toHaveLength(1);
    act(() => create[0]!.props.onPress());
    expect(h.present).toHaveBeenCalledTimes(1);
  });

  it("says what failed in plain words", () => {
    h.albums = undefined;
    h.albumsError = { statusCode: 500, message: "Internal server error" };
    const tree = render(<PhotosScreen />);
    const error = tree.root.findByType(ErrorState);
    expect(error.props.title).toBe(PHOTOS_COPY.loadFailed);
    expect(screenText(tree)).not.toContain("Internal server error");
  });

  it("opens an album with its id", () => {
    const tree = render(<PhotosScreen />);
    act(() => pressables(tree, "Spring formal, 12 photos")[0]!.props.onPress());
    expect(vi.mocked(useRouter().push)).toHaveBeenCalledWith({
      pathname: "/photo-album",
      params: { id: "a-formal" },
    });
  });

  it("makes a new album and opens it into Add photos", async () => {
    render(<PhotosScreen />);
    const sheet = h.nameSheets.get(PHOTOS_COPY.newAlbum)!;
    let result: string | null = "unsent";
    await act(async () => {
      result = await sheet.onSubmit("Retreat");
    });
    expect(result).toBeNull();
    expect(h.create).toHaveBeenCalledWith("Retreat");
    expect(vi.mocked(useRouter().push)).toHaveBeenCalledWith({
      pathname: "/photo-album",
      params: { id: "a-new", add: "1" },
    });
  });

  it("keys a cover on the phone by its cover photo, so a new cover is a new file", () => {
    h.albums = [summary({ cover_photo_id: "p-7" })];
    const tree = render(<PhotosScreen />);
    expect(tree.root.findByType(AlbumImage).props.cacheKey).toBe("p-7");
    expect(
      albumCoverCacheKey(summary({ cover_photo_id: "p-8" }) as never),
    ).not.toBe(albumCoverCacheKey(summary({ cover_photo_id: "p-7" }) as never));
  });

  it("offline, gives no long press and refuses New album with the reason", async () => {
    h.offline = OFFLINE;
    h.albums = [summary({ can_edit: true })];
    const tree = render(<PhotosScreen />);
    expect(longPressMenu(tree, "Spring formal, 12 photos")).toEqual([]);
    const sheet = h.nameSheets.get(PHOTOS_COPY.newAlbum)!;
    let result: string | null = null;
    await act(async () => {
      result = await sheet.onSubmit("Retreat");
    });
    expect(result).toBe(OFFLINE);
    expect(h.create).not.toHaveBeenCalled();
  });

  it("gives no long press on an album the viewer can't edit", () => {
    const tree = render(<PhotosScreen />);
    expect(longPressMenu(tree, "Spring formal, 12 photos")).toEqual([]);
  });

  it("gives its editor Rename, then Delete album, which asks first", async () => {
    h.albums = [summary({ can_edit: true })];
    const tree = render(<PhotosScreen />);
    expect(longPressMenu(tree, "Spring formal, 12 photos")).toEqual([
      PHOTOS_COPY.rename,
      PHOTOS_COPY.deleteAlbum,
    ]);
    const menu = tree.root.findAllByType(ItemActionsMenu)[0]!.props.target as {
      actions: { label: string; destructive?: boolean; run: () => void }[];
    };
    expect(menu.actions.at(-1)!.destructive).toBe(true);
    await act(async () => menu.actions.at(-1)!.run());
    expect(h.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ destructive: true }),
    );
    expect(h.deleteAlbum).toHaveBeenCalledWith("a-formal");
  });

  it("renames on a sheet that opens on the album's title", async () => {
    h.albums = [summary({ can_edit: true })];
    const tree = render(<PhotosScreen />);
    longPressMenu(tree, "Spring formal, 12 photos");
    const menu = tree.root.findAllByType(ItemActionsMenu)[0]!.props.target as {
      actions: { run: () => void }[];
    };
    act(() => menu.actions[0]!.run());
    const sheet = h.nameSheets.get(PHOTOS_COPY.rename)!;
    expect(sheet.initialName).toBe("Spring formal");
    await act(async () => {
      await sheet.onSubmit("Spring formal 2026");
    });
    expect(h.update).toHaveBeenCalledWith({
      id: "a-formal",
      title: "Spring formal 2026",
    });
  });
});

describe("an album (#6263)", () => {
  it("draws its title, its count and its photos", () => {
    const tree = render(<PhotoAlbumScreen />);
    const text = screenText(tree);
    expect(text).toContain("Spring formal");
    expect(text).toContain("3 photos");
    expect(pressables(tree, "Photo 1 of 3")).toHaveLength(1);
    expect(pressables(tree, "Photo 3 of 3")).toHaveLength(1);
  });

  it("draws the grid's shape while it loads", () => {
    h.album = undefined;
    const tree = render(<PhotoAlbumScreen />);
    expect(tree.root.findAllByType(PhotoGridSkeleton)).toHaveLength(1);
  });

  it("says it was deleted when the server has no such album", () => {
    h.album = undefined;
    h.albumError = { statusCode: 404, message: "Not Found" };
    const tree = render(<PhotoAlbumScreen />);
    expect(tree.root.findByType(PlaceEmptyState).props.title).toBe(
      PHOTOS_COPY.albumGone,
    );
    expect(screenText(tree)).not.toContain("Not Found");
  });

  it("says a refusal in its own words, never that the album was deleted", () => {
    h.album = undefined;
    h.albumError = { statusCode: 403, message: "Forbidden" };
    const tree = render(<PhotoAlbumScreen />);
    expect(tree.root.findAllByType(PlaceEmptyState)).toHaveLength(0);
    const error = tree.root.findByType(ErrorState);
    expect(error.props.title).toBe(PHOTOS_COPY.albumLoadFailed);
    expect(error.props.body).toBe(describeLoadFailure(h.albumError));
    expect(screenText(tree)).not.toContain(PHOTOS_COPY.albumGone);
  });

  it("opens a new album into Add photos once, then clears the ask", () => {
    vi.mocked(useLocalSearchParams).mockReturnValue({
      id: "a-formal",
      add: "1",
    });
    const tree = render(<PhotoAlbumScreen />);
    expect(h.present).toHaveBeenCalledTimes(1);
    expect(vi.mocked(useRouter().setParams)).toHaveBeenCalledWith({
      add: undefined,
    });
    // The param is gone: a refresh or a return draws the album, no sheet.
    vi.mocked(useLocalSearchParams).mockReturnValue({ id: "a-formal" });
    act(() =>
      tree.update(
        <FrappThemeProvider>
          <PhotoAlbumScreen />
        </FrappThemeProvider>,
      ),
    );
    expect(h.present).toHaveBeenCalledTimes(1);
  });

  it("opens an album without Add photos when it wasn't just made", () => {
    render(<PhotoAlbumScreen />);
    expect(h.present).not.toHaveBeenCalled();
  });

  it("offers Add photos to every member as the +, pointed to when empty", () => {
    h.album = album({ photos: [], cover_photo_id: null });
    const tree = render(<PhotoAlbumScreen />);
    expect(tree.root.findAllByType(PlaceEmptyState)).toHaveLength(0);
    expect(screenText(tree)).toContain(
      `${PHOTOS_COPY.emptyAlbum}. Tap + to add the first.`,
    );
    expect(pressables(tree, PHOTOS_COPY.addPhotos)).toHaveLength(1);
  });

  it("opens a photo full screen in the app's overlay layer, over the +", () => {
    const tree = render(<PhotoAlbumScreen />);
    expect(tree.root.findAllByType(InOverlayLayer)).toHaveLength(0);
    act(() => pressables(tree, "Photo 2 of 3")[0]!.props.onPress());
    const layer = tree.root.findByType(InOverlayLayer);
    expect(drawnText(layer)).toContain("2 of 3");
    // Each page is the original, letterboxed, not the grid's cropped copy.
    const list = layer.find((node) => (node.type as unknown) === "FlatList");
    const page = (
      list.props.renderItem as (info: {
        item: unknown;
        index: number;
      }) => React.ReactElement<{ children: React.ReactElement }>
    )({ item: photo("p-2"), index: 1 });
    expect(page.props.children.type).toBe(AlbumImage);
    expect(page.props.children.props).toMatchObject({
      cacheKey: "p-2",
      contentFit: "contain",
      full: true,
    });
    act(() => pressables(tree, "Close photo")[0]!.props.onPress());
    expect(tree.root.findAllByType(InOverlayLayer)).toHaveLength(0);
  });

  it("closes the viewer when the album's last photo goes under it", () => {
    const tree = render(<PhotoAlbumScreen />);
    act(() => pressables(tree, "Photo 2 of 3")[0]!.props.onPress());
    expect(tree.root.findByType(ScreenShell).props.overlay.open).toBe(true);
    h.album = album({ photos: [], cover_photo_id: null });
    act(() =>
      tree.update(
        <FrappThemeProvider>
          <PhotoAlbumScreen />
        </FrappThemeProvider>,
      ),
    );
    // Not just drawn away: the screen is no longer held behind an overlay.
    expect(tree.root.findByType(ScreenShell).props.overlay.open).toBe(false);
    expect(tree.root.findAllByType(InOverlayLayer)).toHaveLength(0);
  });

  it("moves the viewer onto the last photo when the one it showed goes", () => {
    const tree = render(<PhotoAlbumScreen />);
    act(() => pressables(tree, "Photo 3 of 3")[0]!.props.onPress());
    h.album = album({ photos: [photo("p-1"), photo("p-2")] });
    act(() =>
      tree.update(
        <FrappThemeProvider>
          <PhotoAlbumScreen />
        </FrappThemeProvider>,
      ),
    );
    expect(drawnText(tree.root.findByType(InOverlayLayer))).toContain("2 of 2");
  });

  it("offline, gives its editor a held ⋯ and no long press on a photo", () => {
    h.offline = OFFLINE;
    h.album = album({ can_edit: true });
    const tree = render(<PhotoAlbumScreen />);
    const more = tree.root.findAll(
      (node) =>
        node.props.label === "More for Spring formal" &&
        typeof node.type === "function",
    );
    expect(more.length).toBeGreaterThan(0);
    expect(more[0]!.props.disabled).toBe(true);
    expect(longPressMenu(tree, "Photo 2 of 3")).toEqual([]);
  });

  it("gives a member no ⋯ and no long press on a photo", () => {
    const tree = render(<PhotoAlbumScreen />);
    expect(pressables(tree, "More for Spring formal")).toHaveLength(0);
    expect(longPressMenu(tree, "Photo 2 of 3")).toEqual([]);
  });

  it("gives its editor Rename, Change cover and Delete album in the ⋯", () => {
    h.album = album({ can_edit: true });
    const tree = render(<PhotoAlbumScreen />);
    act(() => pressables(tree, "More for Spring formal")[0]!.props.onPress());
    expect(currentItemMenu()!.actions.map((action) => action.label)).toEqual([
      PHOTOS_COPY.rename,
      PHOTOS_COPY.changeCover,
      PHOTOS_COPY.deleteAlbum,
    ]);
  });

  it("gives its editor Make cover and Remove from album on a photo", async () => {
    h.album = album({ can_edit: true });
    const tree = render(<PhotoAlbumScreen />);
    // The cover already is one.
    expect(longPressMenu(tree, "Photo 1 of 3")).toEqual([
      PHOTOS_COPY.removeFromAlbum,
    ]);
    expect(longPressMenu(tree, "Photo 2 of 3")).toEqual([
      PHOTOS_COPY.makeCover,
      PHOTOS_COPY.removeFromAlbum,
    ]);
    const menu = tree.root.findAllByType(ItemActionsMenu)[0]!.props.target as {
      actions: { run: () => void }[];
    };
    await act(async () => menu.actions[1]!.run());
    // A chat photo stays in chat.
    expect(h.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ body: "It stays in chat." }),
    );
    expect(h.removePhoto).toHaveBeenCalledWith({
      albumId: "a-formal",
      photoId: "p-2",
    });
    await act(async () => menu.actions[0]!.run());
  });

  it("makes the tapped photo the cover after Change cover", async () => {
    h.album = album({ can_edit: true });
    const tree = render(<PhotoAlbumScreen />);
    act(() => pressables(tree, "More for Spring formal")[0]!.props.onPress());
    act(() =>
      currentItemMenu()!
        .actions.find((action) => action.label === PHOTOS_COPY.changeCover)!
        .run(),
    );
    expect(screenText(tree)).toContain(PHOTOS_COPY.changeCover);
    await act(async () => pressables(tree, "Photo 3 of 3")[0]!.props.onPress());
    expect(h.update).toHaveBeenCalledWith({
      id: "a-formal",
      cover_photo_id: "p-3",
    });
  });

  it("leaves for Photos once the album is deleted", async () => {
    h.album = album({ can_edit: true });
    const tree = render(<PhotoAlbumScreen />);
    act(() => pressables(tree, "More for Spring formal")[0]!.props.onPress());
    await act(async () =>
      currentItemMenu()!
        .actions.find((action) => action.label === PHOTOS_COPY.deleteAlbum)!
        .run(),
    );
    expect(h.deleteAlbum).toHaveBeenCalledWith("a-formal");
    const router = vi.mocked(useRouter)();
    expect(
      vi.mocked(router.back).mock.calls.length +
        vi.mocked(router.dismissTo).mock.calls.length +
        vi.mocked(router.navigate).mock.calls.length,
    ).toBeGreaterThan(0);
  });
});
