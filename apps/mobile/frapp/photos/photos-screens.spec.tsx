import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Photos and an album on the phone in the new Frapp (#7694; P3HPhonePhotos,
 * P3HPhoneAlbum): each screen's loading, failed, empty and populated states;
 * the menus an album's maker or an `albums:manage` holder gets (`can_edit`)
 * and a member doesn't; New album straight into Add photos; Rename; Change
 * cover's pick; Delete album and Remove from album asked first; and an
 * album deleted elsewhere. The reads are stand-ins; the rules are real.
 */
const h = vi.hoisted(() => ({
  albums: undefined as unknown,
  albumsError: null as unknown,
  album: undefined as unknown,
  albumError: null as unknown,
  offline: null as string | null,
  saveAvailable: true,
  create: vi.fn<(title: string) => Promise<unknown>>(),
  update: vi.fn<(input: unknown) => Promise<unknown>>(),
  deleteAlbum: vi.fn<(id: string) => Promise<unknown>>(),
  removePhoto: vi.fn<(input: unknown) => Promise<unknown>>(),
  save: vi.fn(),
  saving: new Set<string>(),
  copied: [] as string[],
  addSheet: vi.fn(),
}));

const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@repo/hooks/place-reads", () => ({
  useWarmPlace: () => () => {},
  useWarmRecord: () => () => {},
}));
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
  useChapterAccent: () => null,
  useCurrentChapter: () => ({ data: { name: "Northfield", kind: "chapter" } }),
  useMyPermissions: () => ({ data: { permissions: ["members:view"] } }),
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
vi.mock("@/frapp/ui/copy-image", () => ({
  copyImage: async (photo: { id: string }) => void h.copied.push(photo.id),
  useCopyImageAction: () => null,
}));
vi.mock("@/lib/use-save-photos", () => ({
  useSavePhotos: () => ({
    available: h.saveAvailable,
    save: h.save,
    saving: h.saving,
  }),
}));
// Add photos has its own spec; here it only says whether it is open.
vi.mock("@/frapp/photos/add-photos-sheet", () => ({
  AddPhotosSheet: (props: { open: boolean; albumId: string }) => {
    h.addSheet(props);
    return null;
  },
}));

import { useRouter } from "expo-router";
import {
  deleteAlbumConfirm,
  PHOTOS_COPY,
  removeAlbumPhotoConfirm,
  EMPTY_PLACES,
} from "@repo/validation";
import { AlbumScreen } from "@/frapp/photos/album-screen";
import { PhotosScreen } from "@/frapp/photos/photos-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { keptList } from "@/test/kept-list";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";

const OFFLINE = "You're offline. This will work once you're back online.";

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

let tree: ReactTestRenderer | undefined;
const draw = async (element: React.ReactElement) => {
  await act(async () => {
    tree = create(<FrappUi>{element}</FrappUi>);
  });
};
const text = () => screenText(tree!);
const { find, press, longPress } = pressByLabel(() => tree!);
const menuRows = () =>
  tree!.root
    .findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "menuitem",
    )
    .map((node) => node.props.accessibilityLabel as string);
const router = () => vi.mocked(useRouter)();

beforeEach(() => {
  vi.clearAllMocks();
  h.albums = [summary(), summary({ id: "a-rush", title: "Rush week" })];
  h.albumsError = null;
  h.album = album();
  h.albumError = null;
  h.offline = null;
  h.saveAvailable = true;
  h.saving = new Set();
  h.copied = [];
  h.create.mockResolvedValue(summary({ id: "a-new", title: "Homecoming" }));
  h.update.mockResolvedValue({});
  h.deleteAlbum.mockResolvedValue({});
  h.removePhoto.mockResolvedValue({});
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("Photos on the phone", () => {
  it("keeps where the albums, and each album, were scrolled (#8669)", async () => {
    await draw(<PhotosScreen />);
    expect(keptList(tree!)).toBe("photos");
    await draw(<AlbumScreen albumId="a-formal" addOnArrival={false} />);
    expect(keptList(tree!)).toBe("photos:a-formal");
  });

  it("lists the albums two to a line, each with its title and count", async () => {
    await draw(<PhotosScreen />);
    expect(text()).toContain("Spring formal");
    expect(text()).toContain("Rush week");
    expect(find("Spring formal, 12 photos")).toHaveLength(1);
  });

  it("opens an album when it is pressed", async () => {
    await draw(<PhotosScreen />);
    await press("Rush week, 12 photos");
    expect(router().push).toHaveBeenCalledWith("/photo-album?id=a-rush");
  });

  it("holds the grid's place while the albums load", async () => {
    h.albums = undefined;
    await draw(<PhotosScreen />);
    expect(
      tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityRole === "progressbar",
      ),
    ).not.toHaveLength(0);
  });

  it("says when there are no albums yet", async () => {
    h.albums = [];
    await draw(<PhotosScreen />);
    expect(text()).toContain(EMPTY_PLACES.photos.line);
  });

  it("says Photos didn't load, with a retry", async () => {
    h.albums = undefined;
    h.albumsError = { status: 500 };
    await draw(<PhotosScreen />);
    expect(text()).toContain(PHOTOS_COPY.loadFailed);
    expect(find("Try again")).toHaveLength(1);
  });

  it("gives a member no menu on an album they can't edit", async () => {
    await draw(<PhotosScreen />);
    expect(find("Spring formal, 12 photos", "onLongPress")).toHaveLength(0);
  });

  it("gives an editor Rename, then Delete album, on a long press", async () => {
    h.albums = [summary({ can_edit: true })];
    await draw(<PhotosScreen />);
    await longPress("Spring formal, 12 photos");
    expect(menuRows()).toEqual([PHOTOS_COPY.rename, PHOTOS_COPY.deleteAlbum]);
  });

  it("keeps an editor's rows offline, greyed, saying why", async () => {
    h.offline = OFFLINE;
    h.albums = [summary({ can_edit: true })];
    await draw(<PhotosScreen />);
    await longPress("Spring formal, 12 photos");
    expect(text()).toContain(OFFLINE);
  });

  it("asks before deleting an album, then deletes it", async () => {
    h.albums = [summary({ can_edit: true })];
    await draw(<PhotosScreen />);
    await longPress("Spring formal, 12 photos");
    await press(PHOTOS_COPY.deleteAlbum);
    const words = deleteAlbumConfirm("Spring formal");
    expect(text()).toContain(words.title);
    expect(text()).toContain(words.body);
    expect(h.deleteAlbum).not.toHaveBeenCalled();
    await press(words.action);
    expect(h.deleteAlbum).toHaveBeenCalledWith("a-formal");
  });

  it("makes a new album and opens it straight into Add photos", async () => {
    await draw(<PhotosScreen />);
    await press(PHOTOS_COPY.newAlbum);
    const field = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        typeof node.props.onChangeText === "function",
    )[0]!;
    await act(async () => field.props.onChangeText("Homecoming"));
    await press(PHOTOS_COPY.createAlbum);
    expect(h.create).toHaveBeenCalledWith("Homecoming");
    expect(router().push).toHaveBeenCalledWith("/photo-album?id=a-new&add=1");
  });

  it("says why a new album wasn't made in an error toast", async () => {
    h.create.mockRejectedValue({ status: 500 });
    await draw(<PhotosScreen />);
    await press(PHOTOS_COPY.newAlbum);
    const field = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        typeof node.props.onChangeText === "function",
    )[0]!;
    await act(async () => field.props.onChangeText("Homecoming"));
    await press(PHOTOS_COPY.createAlbum);
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: expect.stringContaining("Couldn't create the album."),
      }),
    );
    expect(router().push).not.toHaveBeenCalled();
  });

  it("renames an album from its long press", async () => {
    h.albums = [summary({ can_edit: true })];
    await draw(<PhotosScreen />);
    await longPress("Spring formal, 12 photos");
    await press(PHOTOS_COPY.rename);
    const field = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        typeof node.props.onChangeText === "function",
    )[0]!;
    expect(field.props.value).toBe("Spring formal");
    await act(async () => field.props.onChangeText("Spring formal 2026"));
    const [save] = find(PHOTOS_COPY.rename).slice(-1);
    await act(async () => save!.props.onPress());
    expect(h.update).toHaveBeenCalledWith({
      id: "a-formal",
      title: "Spring formal 2026",
    });
  });
});

describe("An album on the phone", () => {
  const drawAlbum = (addOnArrival = false) =>
    draw(<AlbumScreen albumId="a-formal" addOnArrival={addOnArrival} />);

  it("shows its photos three to a line, its count, and Add photos", async () => {
    await drawAlbum();
    expect(find(/^Photo \d of 3$/)).toHaveLength(3);
    expect(text()).toContain("3 photos");
    await press(PHOTOS_COPY.addPhotos);
    expect(h.addSheet).toHaveBeenLastCalledWith(
      expect.objectContaining({ open: true, albumId: "a-formal" }),
    );
  });

  it("opens into Add photos once when it was just made", async () => {
    await drawAlbum(true);
    expect(h.addSheet).toHaveBeenLastCalledWith(
      expect.objectContaining({ open: true }),
    );
    expect(router().setParams).toHaveBeenCalledWith({ add: undefined });
  });

  it("says an empty album has no photos yet", async () => {
    h.album = album({ photos: [], cover_photo_id: null });
    await drawAlbum();
    expect(text()).toContain(EMPTY_PLACES.album.line);
  });

  it("says an album deleted elsewhere is gone", async () => {
    h.album = undefined;
    h.albumError = { statusCode: 404 };
    await drawAlbum();
    expect(text()).toContain(PHOTOS_COPY.albumGone);
  });

  it("says another failure in its own words, never 'deleted'", async () => {
    h.album = undefined;
    h.albumError = { statusCode: 500 };
    await drawAlbum();
    expect(text()).toContain(PHOTOS_COPY.albumLoadFailed);
    expect(text()).not.toContain(PHOTOS_COPY.albumGone);
  });

  it("gives a member Save all photos, a photo's Copy Image and Save, and no edits", async () => {
    await drawAlbum();
    // The album's one row is its own button, never a "..." of one.
    expect(find(/^More for/)).toHaveLength(0);
    await press(PHOTOS_COPY.saveAll);
    expect(h.save).toHaveBeenCalledWith(
      "album:a-formal",
      expect.arrayContaining([expect.objectContaining({ id: "p-1" })]),
    );
    await longPress("Photo 2 of 3");
    expect(menuRows()).toEqual([
      PHOTOS_COPY.copyImage,
      expect.stringMatching(/^Save to /),
    ]);
    await press(PHOTOS_COPY.copyImage);
    expect(h.copied).toEqual(["p-2"]);
  });

  it("saves each photo under its own key, so a second save never waits on the first", async () => {
    await drawAlbum();
    await longPress("Photo 2 of 3");
    await press(/^Save to /);
    await longPress("Photo 3 of 3");
    await press(/^Save to /);
    const keys = h.save.mock.calls.map((call) => call[0]);
    expect(new Set(keys).size).toBe(2);
  });

  it("gives an editor Rename, Change cover and Delete album, last", async () => {
    h.album = album({ can_edit: true });
    await drawAlbum();
    await press(/^More for/);
    expect(menuRows()).toEqual([
      PHOTOS_COPY.saveAll,
      PHOTOS_COPY.rename,
      PHOTOS_COPY.changeCover,
      PHOTOS_COPY.deleteAlbum,
    ]);
  });

  it("gives an editor Make cover and Remove from album on a photo, but not Make cover on the cover", async () => {
    h.album = album({ can_edit: true });
    await drawAlbum();
    await longPress("Photo 1 of 3");
    expect(menuRows()).not.toContain(PHOTOS_COPY.makeCover);
    act(() => tree!.unmount());
    await drawAlbum();
    await longPress("Photo 2 of 3");
    expect(menuRows()).toEqual([
      PHOTOS_COPY.copyImage,
      expect.stringMatching(/^Save to /),
      PHOTOS_COPY.makeCover,
      PHOTOS_COPY.removeFromAlbum,
    ]);
    await press(PHOTOS_COPY.makeCover);
    expect(h.update).toHaveBeenCalledWith({
      id: "a-formal",
      cover_photo_id: "p-2",
    });
  });

  it("asks before removing a photo, saying a chat photo stays in chat", async () => {
    h.album = album({ can_edit: true });
    await drawAlbum();
    await longPress("Photo 2 of 3");
    await press(PHOTOS_COPY.removeFromAlbum);
    const words = removeAlbumPhotoConfirm(true);
    expect(text()).toContain(words.body);
    await press(words.action);
    expect(h.removePhoto).toHaveBeenCalledWith({
      albumId: "a-formal",
      photoId: "p-2",
    });
  });

  it("turns Change cover into a pick, and the next photo pressed is the cover", async () => {
    h.album = album({ can_edit: true });
    await drawAlbum();
    await press(/^More for/);
    await press(PHOTOS_COPY.changeCover);
    expect(text()).toContain(PHOTOS_COPY.pickCover);
    await press("Photo 3 of 3");
    expect(h.update).toHaveBeenCalledWith({
      id: "a-formal",
      cover_photo_id: "p-3",
    });
    expect(text()).not.toContain(PHOTOS_COPY.pickCover);
  });

  it("offers no photo menu while a cover is being picked", async () => {
    h.album = album({ can_edit: true });
    await drawAlbum();
    await press(/^More for/);
    await press(PHOTOS_COPY.changeCover);
    // A photo held during the pick opens nothing: only the pick is live.
    expect(find("Photo 2 of 3", "onLongPress")).toHaveLength(0);
  });

  it("offers no Change cover with only one photo to pick", async () => {
    h.album = album({ can_edit: true, photos: [photo("p-1")] });
    await drawAlbum();
    await press(/^More for/);
    expect(menuRows()).not.toContain(PHOTOS_COPY.changeCover);
  });

  it("deletes the album after asking, and goes back to Photos", async () => {
    h.album = album({ can_edit: true });
    await drawAlbum();
    await press(/^More for/);
    await press(PHOTOS_COPY.deleteAlbum);
    await press(deleteAlbumConfirm("Spring formal").action);
    expect(h.deleteAlbum).toHaveBeenCalledWith("a-formal");
    expect(router().back).toHaveBeenCalled();
  });

  it("opens a photo full screen, with its place and Save", async () => {
    await drawAlbum();
    await press("Photo 2 of 3");
    expect(text()).toContain("2 of 3");
    // The album's name, then its place: never the place twice.
    const pager = "onAccessibilityAction";
    expect(find("Spring formal, Photo 2 of 3", pager)).not.toHaveLength(0);
    expect(find("Photo 2 of 3, Photo 2 of 3", pager)).toHaveLength(0);
    expect(find(/^Save to /)).not.toHaveLength(0);
  });

  it("saves the photo shown from the viewer, and holds Save for that photo alone while it saves", async () => {
    await drawAlbum();
    await press("Photo 2 of 3");
    const [save] = find(/^Save to /).slice(-1);
    await act(async () => save!.props.onPress());
    const [key, photos] = h.save.mock.calls.at(-1)!;
    expect(photos).toHaveLength(1);
    expect(key).toBe(photos[0].id);
    const saveBusy = () =>
      tree!.root.findAll(
        (node) =>
          /^Save to /.test(String(node.props.accessibilityLabel)) &&
          node.props.accessibilityState?.busy === true,
      ).length > 0;
    expect(saveBusy()).toBe(false);
    h.saving = new Set([key]);
    await drawAlbum();
    await press("Photo 2 of 3");
    expect(saveBusy()).toBe(true);
    await press("Photo 1 of 3");
    expect(saveBusy()).toBe(false);
  });
});
