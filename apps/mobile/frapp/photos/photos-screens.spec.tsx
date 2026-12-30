import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Photos and an album on the phone in the new Frapp (#7694;
 * `spec/behavior/photos.md` § Screens): each screen's loading, failed, empty
 * and populated states; what an album's cover and its tile say (the lock,
 * the dates, who added the photos); the menus an album's maker or an
 * `albums:manage` holder gets (`can_edit`) and a member doesn't; New album
 * straight into Add photos; Rename; Change cover's pick and place; Save all;
 * Delete album and Remove from album asked first; and an album deleted
 * elsewhere. The reads are stand-ins; the rules are real. Which photos are
 * drawn of a long album is `album-grid.spec.tsx`'s.
 */
const h = vi.hoisted(() => ({
  albums: undefined as unknown,
  listed: undefined as unknown,
  albumsError: null as unknown,
  album: undefined as unknown,
  albumError: null as unknown,
  /** The album has photos not read yet, which `readMore` reads. */
  hasMore: false,
  readMore: vi.fn<() => Promise<unknown>>(),
  scrollTo: vi.fn<(to: { y?: number; animated: boolean }) => void>(),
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
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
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

// Where the album reads live, so the shared Change cover gets these too.
vi.mock("@repo/hooks/use-photo-albums", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-photo-albums")>()),
  usePhotoAlbums: () => query(h.albums, h.albumsError),
  useListedAlbum: () => h.listed,
  usePhotoAlbum: () => ({
    ...query(h.album, h.albumError),
    hasNextPage: h.hasMore,
    isFetchingNextPage: false,
    fetchNextPage: h.readMore,
  }),
  useCreatePhotoAlbum: () => mutation(h.create),
  useUpdatePhotoAlbum: () => mutation(h.update),
  useDeletePhotoAlbum: () => mutation(h.deleteAlbum),
  useRemoveAlbumPhoto: () => mutation(h.removePhoto),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useCurrentChapter: () => ({ data: { name: "Northfield", kind: "chapter" } }),
  useMyPermissions: () => ({ data: { permissions: ["members:view"] } }),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => id,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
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
  useCopyImage: () => null,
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
import { NavigationContext } from "expo-router/react-navigation";
import { albumFromList } from "@repo/hooks";
import {
  KeptShellContextProvider,
  type KeptShell,
} from "@repo/hooks/kept-shell";
import {
  CONTROL_WORDS,
  deleteAlbumConfirm,
  OFFLINE_WORD,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
  removeAlbumPhotoConfirm,
  EMPTY_PLACES,
} from "@repo/validation";
import { writeBlockedReason } from "@/lib/connection/state";
import { AlbumScreen } from "@/frapp/photos/album-screen";
import { PhotosScreen } from "@/frapp/photos/photos-screen";
import { Face } from "@repo/ui/phone/face";
import { Poster } from "@/frapp/ui/poster";
import { FrappUi } from "@/frapp/ui/provider";
import { androidBack } from "@/test/android-back";
import { fakeScreen } from "@/test/fake-screen";
import { flatStyle } from "@/test/flat-style";
import { keptList } from "@/test/kept-list";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { drawnSymbols } from "@/test/symbols";

const OFFLINE = writeBlockedReason("OFFLINE")!;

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
  cover_focus: null,
  cover_first: true,
  limited_to: null,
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
const THREE = [photo("p-1"), photo("p-2", { source: "chat" }), photo("p-3")];
const album = ({
  photos = THREE,
  ...over
}: { photos?: ReturnType<typeof photo>[] } & Record<string, unknown> = {}) => ({
  ...summary({ photo_count: photos.length }),
  cover_chosen: false,
  can_limit: false,
  first_posted_at: "2026-11-01T00:00:00Z",
  last_posted_at: "2026-11-01T00:00:00Z",
  contributors: { user_ids: ["u-me"], count: 1 },
  photos,
  next_after: null,
  ...over,
});
/** An album with nothing in it, as the API answers it. */
const emptyAlbum = (over: Record<string, unknown> = {}) =>
  album({
    photos: [],
    cover: null,
    cover_photo_id: null,
    cover_first: false,
    can_limit: true,
    first_posted_at: null,
    last_posted_at: null,
    contributors: { user_ids: [], count: 0 },
    ...over,
  });
const LIMITED = { id: "ch-officers", name: "officers" };

let tree: ReactTestRenderer | undefined;
const draw = async (element: React.ReactElement) => {
  await act(async () => {
    tree = create(<FrappUi>{element}</FrappUi>, {
      createNodeMock: ({ type }) =>
        (type as unknown) === "ScrollView" ? { scrollTo: h.scrollTo } : null,
    });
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
/** Whether `node` is drawn inside `within`. */
const isUnder = (node: ReactTestInstance, within: ReactTestInstance) => {
  for (let at = node.parent; at; at = at.parent) if (at === within) return true;
  return false;
};
/** The drawn elements a screen reader hears as `label`. */
const named = (label: string) =>
  tree!.root.findAll(
    (node) =>
      typeof node.type === "string" && node.props.accessibilityLabel === label,
  );

/** The page's own scroll view, not the viewer's pager. */
const page = () =>
  tree!.root.find(
    (node) => (node.type as unknown) === "ScrollView" && !node.props.horizontal,
  );
const scrollPage = (y: number) =>
  act(() =>
    page().props.onScroll({
      nativeEvent: {
        contentOffset: { y },
        layoutMeasurement: { height: 874 },
        contentSize: { height: 3000 },
      },
    }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  h.albums = [summary(), summary({ id: "a-rush", title: "Rush week" })];
  h.albumsError = null;
  h.album = album();
  h.albumError = null;
  h.listed = undefined;
  h.hasMore = false;
  h.offline = null;
  h.saveAvailable = true;
  h.saving = new Set();
  h.copied = [];
  h.readMore.mockReset().mockResolvedValue({});
  h.create.mockResolvedValue(summary({ id: "a-new", title: "Homecoming" }));
  h.update.mockResolvedValue({});
  h.deleteAlbum.mockResolvedValue({});
  h.removePhoto.mockResolvedValue({});
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("Photos from the names this phone kept", () => {
  const KEPT = {
    albums: [
      {
        id: "a-formal",
        title: "Spring formal",
        photo_count: 12,
        limited_to: null,
        covered: true,
      },
    ],
  } as unknown as KeptShell;
  const kept = () =>
    draw(
      <KeptShellContextProvider value={KEPT}>
        <PhotosScreen />
      </KeptShellContextProvider>,
    );

  it("draws them while the albums are out, each cover still to come", async () => {
    h.albums = undefined;
    h.albumsError = null;
    await kept();
    expect(text()).toContain("Spring formal");
    expect(drawnSymbols(tree!.root)).not.toContain("photo");
  });

  it("keeps them up when the read fails, and takes them down when it is refused", async () => {
    h.albums = undefined;
    h.albumsError = { statusCode: 503 };
    await kept();
    expect(text()).toContain("Spring formal");
    act(() => tree?.unmount());
    h.albumsError = { statusCode: 403 };
    await kept();
    expect(text()).not.toContain("Spring formal");
  });
});

describe("Photos on the phone", () => {
  it("keeps where the albums, and each album, were scrolled (#8669)", async () => {
    await draw(<PhotosScreen />);
    expect(keptList(tree!)).toBe("photos");
    await draw(<AlbumScreen albumId="a-formal" addOnArrival={false} />);
    expect(keptList(tree!)).toBe("photos:a-formal");
  });

  it("draws the newest across the page and the rest two to a line, each with its title and count", async () => {
    h.albums = [
      summary(),
      summary({ id: "a-rush", title: "Rush week" }),
      summary({ id: "a-lake", title: "Lake day", photo_count: 1 }),
      summary({ id: "a-old", title: "Homecoming", photo_count: 2432 }),
    ];
    await draw(<PhotosScreen />);
    expect(text()).toContain("Spring formal\n12 photos");
    const tiles = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        /photos?$/.test(node.props.accessibilityLabel),
    );
    expect(tiles.map((tile) => tile.props.accessibilityLabel)).toEqual([
      "Spring formal, 12 photos",
      "Rush week, 12 photos",
      "Lake day, 1 photo",
      "Homecoming, 2,432 photos",
    ]);
    const shapes = tiles.map((tile) => flatStyle(tile.props.style));
    // Across the page and wider than tall; the rest share a line, upright.
    expect(shapes[0]!.flex).toBeUndefined();
    expect(shapes[0]!.aspectRatio).toBeGreaterThan(1);
    for (const shape of shapes.slice(1)) {
      expect(shape.flex).toBe(1);
      expect(shape.aspectRatio).toBeLessThan(1);
    }
    const lines = tree!.root
      .findAll(
        (node) =>
          (node.type as unknown) === "View" &&
          flatStyle(node.props.style).flexDirection === "row",
      )
      .map((line) => tiles.filter((tile) => isUnder(tile, line)).length)
      .filter((held) => held > 0);
    expect(lines).toEqual([2, 1]);
  });

  it("keeps the wide place for a cover: an album just made is no bigger than the rest", async () => {
    h.albums = [
      summary({
        title: "Winter trip",
        photo_count: 0,
        cover: null,
        cover_photo_id: null,
      }),
      summary({ id: "a-rush", title: "Rush week" }),
    ];
    await draw(<PhotosScreen />);
    const tiles = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        /photos$/.test(node.props.accessibilityLabel),
    );
    expect(tiles).toHaveLength(2);
    for (const tile of tiles)
      expect(flatStyle(tile.props.style).aspectRatio).toBeLessThan(1);
  });

  it("holds a cover where it was dragged to, and draws the photo symbol for an album with none", async () => {
    h.albums = [
      summary({ cover_focus: { x: 20, y: 70 } }),
      summary({
        id: "a-new",
        title: "Rush week",
        photo_count: 0,
        cover: null,
        cover_photo_id: null,
      }),
    ];
    await draw(<PhotosScreen />);
    const covers = tree!.root.findAllByType("ExpoImage" as never);
    expect(covers).toHaveLength(1);
    expect(covers[0]!.props.contentPosition).toEqual({
      left: "20%",
      top: "70%",
    });
    const [none] = find("Rush week, 0 photos");
    expect(drawnSymbols(none!).map((symbol) => symbol.name)).toEqual(["photo"]);
  });

  it("puts a lock on an album only a locked channel's people see, and says whose it is", async () => {
    h.albums = [
      summary({ limited_to: LIMITED }),
      summary({ id: "a-rush", title: "Rush week" }),
    ];
    await draw(<PhotosScreen />);
    const [locked] = find("Spring formal, 12 photos, Only people in officers");
    expect(drawnSymbols(locked!).map((symbol) => symbol.name)).toEqual([
      "lock",
    ]);
    const [open] = find("Rush week, 12 photos");
    expect(drawnSymbols(open!)).toEqual([]);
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
    const save = () => find(PHOTOS_COPY.rename).at(-1)!;
    // The title it has is no new one.
    expect(save().props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () => field.props.onChangeText("Spring formal 2026"));
    expect(save().props.accessibilityState).toMatchObject({ disabled: false });
    await act(async () => save().props.onPress());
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

  it("has its name on its cover, held where it was dragged to, with when it was", async () => {
    // The year is said outside this one.
    const october = (day: number) =>
      new Date(new Date().getFullYear(), 9, day, 12).toISOString();
    h.album = album({
      cover_focus: { x: 20, y: 70 },
      first_posted_at: october(10),
      last_posted_at: october(12),
    });
    await drawAlbum();
    expect(text()).toContain("Spring formal\nOctober 10 to 12");
    const [cover] = tree!.root.findAllByType("ExpoImage" as never);
    // As wide as the screen, so the original, over the copy the grid holds.
    expect(cover!.props.source.cacheKey).toBe("album-photo:p-1");
    expect(cover!.props.placeholder.cacheKey).toBe("album-photo:p-1:preview");
    expect(cover!.props.contentPosition).toEqual({ left: "20%", top: "70%" });
  });

  it("shows the faces of who added the most, and counts the rest", async () => {
    h.album = album({
      contributors: {
        user_ids: ["u-a", "u-b", "u-c", "u-d", "u-e", "u-f"],
        count: 36,
      },
    });
    await drawAlbum();
    const [people] = named("Photos from 36 people");
    expect(people!.findAllByType(Face).map((face) => face.props.name)).toEqual([
      "u-a",
      "u-b",
      "u-c",
      "u-d",
    ]);
    expect(text()).toContain("+32");
    act(() => tree!.unmount());
    h.album = album({ contributors: { user_ids: ["u-a", "u-b"], count: 2 } });
    await drawAlbum();
    expect(named("Photos from 2 people")[0]!.findAllByType(Face)).toHaveLength(
      2,
    );
    expect(text()).not.toContain("+");
  });

  it("wears a lock saying whose album it is, with photos in it or none", async () => {
    await drawAlbum();
    expect(find(/^Only people in/)).toHaveLength(0);
    for (const locked of [
      album({ limited_to: LIMITED }),
      emptyAlbum({ limited_to: LIMITED }),
    ]) {
      act(() => tree!.unmount());
      h.album = locked;
      await drawAlbum();
      const [lock] = find("Only people in officers");
      expect(drawnSymbols(lock!).map((symbol) => symbol.name)).toEqual([
        "lock",
      ]);
    }
  });

  it("holds the place of its cover and its photos while it loads", async () => {
    h.album = undefined;
    await drawAlbum();
    const [loading] = named(PHOTOS_COPY.loadingAlbum);
    expect(loading!.props.accessibilityState).toEqual({ busy: true });
    expect(loading!.findAllByType(Poster)).toHaveLength(1);
  });

  it("opens on what Photos listed while its photos are read", async () => {
    h.album = albumFromList(summary({ can_edit: true, photo_count: 12 }));
    await drawAlbum();
    expect(text()).toContain("Spring formal");
    expect(text()).toContain("12 photos");
    expect(text()).not.toContain(EMPTY_PLACES.album.line);
    // Nothing to save or to pick a cover from yet.
    await press(/^More for/);
    expect(menuRows()).toEqual([PHOTOS_COPY.rename, PHOTOS_COPY.deleteAlbum]);
  });

  it("opens into Add photos once when it was just made", async () => {
    await drawAlbum(true);
    expect(h.addSheet).toHaveBeenLastCalledWith(
      expect.objectContaining({ open: true }),
    );
    expect(router().setParams).toHaveBeenCalledWith({ add: undefined });
  });

  it("draws the photos of a long album where the page is scrolled to, each by its own place", async () => {
    h.album = album({
      photos: Array.from({ length: 2000 }, (_, at) => photo(`p-${at + 1}`)),
    });
    await drawAlbum();
    expect(text()).toContain("2,000 photos");
    expect(find("Photo 1 of 2,000")).toHaveLength(1);
    expect(find("Photo 1,000 of 2,000")).toHaveLength(0);
    // Half of its 900 or so lines down.
    scrollPage(56_000);
    expect(find("Photo 1,000 of 2,000")).toHaveLength(1);
    expect(find("Photo 1 of 2,000")).toHaveLength(0);
  });

  it("says an empty album has no photos yet", async () => {
    h.album = emptyAlbum();
    await drawAlbum();
    expect(text()).toContain(EMPTY_PLACES.album.line);
  });

  it("says an album deleted, or no longer theirs to see, isn't available", async () => {
    h.album = undefined;
    h.albumError = { statusCode: 404 };
    await drawAlbum();
    expect(text()).toContain(PHOTOS_COPY.albumGone);
  });

  it("says the same of an album it had already read, and keeps one that only failed to read again", async () => {
    h.album = album();
    h.albumError = { statusCode: 404 };
    await drawAlbum();
    expect(text()).toContain(PHOTOS_COPY.albumGone);
    expect(text()).not.toContain("Spring formal");
    act(() => tree!.unmount());
    h.albumError = { statusCode: 500 };
    await drawAlbum();
    expect(text()).toContain("Spring formal");
    expect(text()).not.toContain(PHOTOS_COPY.albumGone);
  });

  it("says another failure in its own words under the album's name, never that the album isn't available", async () => {
    h.album = undefined;
    h.listed = summary();
    h.albumError = { statusCode: 500 };
    await drawAlbum();
    expect(text()).toContain(PHOTOS_COPY.albumLoadFailed);
    expect(text()).toContain("Spring formal");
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

  it("reads every page before it saves them all", async () => {
    const whole = [...THREE, photo("p-4"), photo("p-5")];
    h.album = album({ photo_count: 5, next_after: "p-3" });
    h.hasMore = true;
    await drawAlbum();
    h.readMore
      .mockClear()
      .mockResolvedValueOnce({
        data: album({ photos: whole.slice(0, 4), next_after: "p-4" }),
        hasNextPage: true,
        error: null,
      })
      .mockResolvedValueOnce({
        data: album({ photos: whole }),
        hasNextPage: false,
        error: null,
      });
    await press(PHOTOS_COPY.saveAll);
    expect(h.readMore).toHaveBeenCalledTimes(2);
    expect(h.save).toHaveBeenCalledOnce();
    expect(h.save).toHaveBeenCalledWith("album:a-formal", whole);
  });

  it("saves nothing and says so when a page of it can't be read", async () => {
    h.album = album({ photo_count: 5, next_after: "p-3" });
    h.hasMore = true;
    await drawAlbum();
    h.readMore.mockResolvedValueOnce({
      data: h.album,
      hasNextPage: true,
      error: { statusCode: 500 },
    });
    await press(PHOTOS_COPY.saveAll);
    expect(h.save).not.toHaveBeenCalled();
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: expect.stringContaining(PHOTOS_COPY.morePhotosFailed),
      }),
    );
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

  it("counts the photos not read yet in the viewer, and reads on as a member nears the last one read", async () => {
    h.album = album({
      photos: Array.from({ length: 90 }, (_, at) => photo(`p-${at + 1}`)),
      photo_count: 2000,
      next_after: "p-90",
    });
    h.hasMore = true;
    await drawAlbum();
    await press("Photo 3 of 2,000");
    const pager = tree!.root
      .findByProps({ testID: "photo-viewer" })
      .find((node) => (node.type as unknown) === "ScrollView");
    const swipeTo = (index: number) =>
      act(async () =>
        pager.props.onMomentumScrollEnd({
          nativeEvent: { contentOffset: { x: index * 402 } },
        }),
      );
    await swipeTo(79);
    expect(text()).toContain("80 of 2,000");
    expect(h.readMore).not.toHaveBeenCalled();
    h.readMore.mockResolvedValueOnce({
      isFetchNextPageError: true,
      error: { statusCode: 500 },
    });
    await swipeTo(80);
    expect(h.readMore).toHaveBeenCalledOnce();
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: expect.stringContaining(PHOTOS_COPY.morePhotosFailed),
      }),
    );
  });
});

describe("Change cover on the phone", () => {
  const screen = () => (
    <FrappUi>
      <AlbumScreen albumId="a-formal" addOnArrival={false} />
    </FrappUi>
  );
  /** The album, for someone who may change its cover. */
  const drawEditable = async (over: Record<string, unknown> = {}) => {
    h.album = album({ can_edit: true, ...over });
    await draw(<AlbumScreen albumId="a-formal" addOnArrival={false} />);
  };
  const startPicking = async () => {
    await press(/^More for/);
    await press(PHOTOS_COPY.changeCover);
  };
  /** The photo up to be placed: none while nothing is. */
  const placing = () =>
    tree!.root.findAll((node) => node.props.testID === "cover-drag")[0];
  const held = () => placing()?.props.accessibilityValue?.now;
  const drag = (by: { x?: number; y?: number }) => {
    const { handlers } = placing()!.parent!.props.gesture;
    act(() => {
      handlers.onBegin({});
      handlers.onUpdate({
        translationX: by.x ?? 0,
        translationY: by.y ?? 0,
      });
      handlers.onFinalize({});
    });
  };
  const step = (actionName: "increment" | "decrement") =>
    act(() =>
      placing()!.props.onAccessibilityAction({ nativeEvent: { actionName } }),
    );
  /** How far the photo is slid in the poster, across and down. */
  const slidTo = () => {
    const [photoView] = placing()!.children as ReactTestInstance[];
    const [across, down] = flatStyle(photoView!.props.style).transform as [
      { translateX: number },
      { translateY: number },
    ];
    return [across.translateX, down.translateY].map(Math.abs);
  };

  // A photo of 1200 by 800 fills the poster (402 by 442) at 663 across, so
  // it runs 261 past it, and 1% of the way is 2.61.
  const PAST = 261;

  it("asks for a photo first, and brings the one pressed up at the page's top to be placed", async () => {
    await drawEditable();
    await startPicking();
    expect(text()).toContain(PHOTOS_COPY.pickCover);
    expect(placing()).toBeUndefined();
    scrollPage(900);
    h.scrollTo.mockClear();
    await press("Photo 3 of 3");
    expect(h.scrollTo).toHaveBeenLastCalledWith({ y: 0, animated: false });
    expect(text()).not.toContain(PHOTOS_COPY.pickCover);
    expect(text()).toContain(PHOTOS_COPY.dragCover);
    expect(
      placing()!.findByType("ExpoImage" as never).props.source.cacheKey,
    ).toBe("album-photo:p-3");
    // Nothing is written until Make cover.
    expect(h.update).not.toHaveBeenCalled();
  });

  it("opens no photo and no photo's menu while one is being picked", async () => {
    await drawEditable();
    await startPicking();
    expect(find("Photo 2 of 3", "onLongPress")).toHaveLength(0);
    expect(find(/^More for/)).toHaveLength(0);
    await press("Photo 2 of 3");
    expect(
      tree!.root.findAll((node) => node.props.testID === "photo-viewer"),
    ).toHaveLength(0);
  });

  it("holds the page still while a photo is placed, its other photos out of reach", async () => {
    await drawEditable();
    const outOfReach = () => {
      const [cell] = find("Photo 1 of 3");
      for (let at = cell!.parent; at; at = at.parent) {
        if (at.props.accessibilityElementsHidden) {
          return at.props.pointerEvents === "none";
        }
      }
      return false;
    };
    await startPicking();
    expect(page().props.scrollEnabled).toBe(true);
    expect(outOfReach()).toBe(false);
    await press("Photo 3 of 3");
    expect(page().props.scrollEnabled).toBe(false);
    expect(outOfReach()).toBe(true);
    await press(CONTROL_WORDS.cancel);
    expect(page().props.scrollEnabled).toBe(true);
    expect(outOfReach()).toBe(false);
  });

  it("goes back a step with Cancel, to where the page was, and then out with Back", async () => {
    await drawEditable();
    await startPicking();
    scrollPage(900);
    await press("Photo 3 of 3");
    scrollPage(0);
    await press(CONTROL_WORDS.cancel);
    expect(h.scrollTo).toHaveBeenLastCalledWith({ y: 900, animated: false });
    expect(placing()).toBeUndefined();
    expect(text()).toContain(PHOTOS_COPY.pickCover);
    await press(CONTROL_WORDS.back);
    expect(text()).not.toContain(PHOTOS_COPY.pickCover);
    expect(find(/^More for/)).not.toHaveLength(0);
    expect(router().back).not.toHaveBeenCalled();
    expect(h.update).not.toHaveBeenCalled();
  });

  it("goes back a step with the phone's own back too, and holds the swipe from its edge", async () => {
    const phone = androidBack();
    const setOptions = vi.fn();
    h.album = album({ can_edit: true });
    await draw(
      <NavigationContext
        value={{ ...fakeScreen().navigation, setOptions } as never}
      >
        <AlbumScreen albumId="a-formal" addOnArrival={false} />
      </NavigationContext>,
    );
    // Nothing in hand yet: the press and the swipe pop the page.
    expect(phone.press()).toBe(false);
    expect(setOptions).not.toHaveBeenCalled();
    await startPicking();
    await press("Photo 3 of 3");
    expect(setOptions).toHaveBeenLastCalledWith({ gestureEnabled: false });
    expect(phone.press()).toBe(true);
    expect(text()).toContain(PHOTOS_COPY.pickCover);
    expect(phone.press()).toBe(true);
    expect(text()).not.toContain(PHOTOS_COPY.pickCover);
    expect(setOptions).toHaveBeenLastCalledWith({ gestureEnabled: true });
    expect(phone.press()).toBe(false);
  });

  it("makes the picked photo the cover, held in its middle until it is moved", async () => {
    await drawEditable();
    await startPicking();
    await press("Photo 3 of 3");
    await press(PHOTOS_COPY.makeCover);
    expect(h.update).toHaveBeenCalledWith({
      id: "a-formal",
      cover_photo_id: "p-3",
      cover_focus: { x: 50, y: 50 },
    });
    expect(placing()).toBeUndefined();
    expect(text()).not.toContain(PHOTOS_COPY.pickCover);
  });

  it("follows the finger the way the photo runs past the poster, stops at its edges, and sends whole percents", async () => {
    await drawEditable();
    await startPicking();
    await press("Photo 3 of 3");
    drag({ x: -50, y: 80 });
    expect(slidTo()).toEqual([PAST / 2 + 50, 0]);
    expect(held()).toBe(69);
    // The next drag starts where that one rested.
    drag({ x: -1000 });
    expect(slidTo()).toEqual([PAST, 0]);
    expect(held()).toBe(100);
    drag({ x: 100 });
    await press(PHOTOS_COPY.makeCover);
    expect(h.update).toHaveBeenCalledWith({
      id: "a-formal",
      cover_photo_id: "p-3",
      cover_focus: { x: 62, y: 50 },
    });
  });

  it("moves a tall photo up and down", async () => {
    const tall = photo("p-3", { width: 800, height: 1600 });
    await drawEditable({ photos: [...THREE.slice(0, 2), tall] });
    await startPicking();
    await press("Photo 3 of 3");
    expect(drawnSymbols(placing()!).map((symbol) => symbol.name)).toEqual([
      "dragUpDown",
    ]);
    // 804 tall in the 442: 362 to move in.
    drag({ x: 90, y: -36.2 });
    await press(PHOTOS_COPY.makeCover);
    expect(h.update).toHaveBeenCalledWith(
      expect.objectContaining({ cover_focus: { x: 50, y: 60 } }),
    );
  });

  it("is moved a step at a time by a screen reader", async () => {
    await drawEditable();
    await startPicking();
    await press("Photo 3 of 3");
    expect(placing()!.props).toMatchObject({
      accessible: true,
      accessibilityRole: "adjustable",
      accessibilityLabel: PHOTOS_COPY.dragCover,
      accessibilityValue: { min: 0, max: 100, now: 50 },
      accessibilityActions: [{ name: "increment" }, { name: "decrement" }],
    });
    step("increment");
    expect(held()).toBe(60);
    expect(slidTo()).toEqual([PAST * 0.6, 0]);
    step("decrement");
    step("decrement");
    expect(held()).toBe(40);
    await press(PHOTOS_COPY.makeCover);
    expect(h.update).toHaveBeenCalledWith(
      expect.objectContaining({ cover_focus: { x: 40, y: 50 } }),
    );
  });

  it("starts at placing from a photo's own Make cover, and Cancel leaves it there", async () => {
    await drawEditable();
    scrollPage(900);
    await longPress("Photo 2 of 3");
    await press(PHOTOS_COPY.makeCover);
    expect(h.scrollTo).toHaveBeenLastCalledWith({ y: 0, animated: false });
    expect(held()).toBe(50);
    scrollPage(0);
    await press(CONTROL_WORDS.cancel);
    expect(h.scrollTo).toHaveBeenLastCalledWith({ y: 900, animated: false });
    expect(placing()).toBeUndefined();
    // Out altogether: no pick came before it.
    expect(text()).not.toContain(PHOTOS_COPY.pickCover);
    expect(h.update).not.toHaveBeenCalled();
  });

  it("starts the cover there is where it is held, and another photo in its middle", async () => {
    await drawEditable({ cover_focus: { x: 20, y: 50 } });
    await startPicking();
    await press("Photo 1 of 3");
    expect(held()).toBe(20);
    expect(slidTo()).toEqual([PAST * 0.2, 0]);
    await press(CONTROL_WORDS.cancel);
    await press("Photo 2 of 3");
    expect(held()).toBe(50);
  });

  it("lets the one photo of an album be moved as its cover", async () => {
    await drawEditable({ photos: [photo("p-1")] });
    await startPicking();
    await press("Photo 1 of 1");
    expect(held()).toBe(50);
  });

  it("waits for a photo of no known size to load before it can be dragged", async () => {
    const older = photo("p-3", { width: null, height: null });
    await drawEditable({ photos: [...THREE.slice(0, 2), older] });
    await startPicking();
    await press("Photo 3 of 3");
    expect(placing()).toBeUndefined();
    const [cover] = tree!.root.findAllByType("ExpoImage" as never);
    expect(cover!.props.source.cacheKey).toBe("album-photo:p-3");
    act(() => cover!.props.onLoad({ source: { width: 1200, height: 800 } }));
    drag({ x: -PAST / 10 });
    expect(held()).toBe(60);
  });

  it("asks for no drag of a photo that fits the poster", async () => {
    const fits = photo("p-3", { width: 402, height: 442 });
    await drawEditable({ photos: [...THREE.slice(0, 2), fits] });
    await startPicking();
    await press("Photo 3 of 3");
    expect(placing()!.props.accessibilityRole).toBe("image");
    expect(placing()!.props.accessibilityActions).toBeUndefined();
    expect(text()).not.toContain(PHOTOS_COPY.dragCover);
    await press(PHOTOS_COPY.makeCover);
    expect(h.update).toHaveBeenCalledWith(
      expect.objectContaining({ cover_photo_id: "p-3" }),
    );
  });

  it("keeps the photo where it was dragged when the cover can't be changed, and says so", async () => {
    h.update.mockRejectedValue({ statusCode: 500 });
    await drawEditable();
    await startPicking();
    await press("Photo 3 of 3");
    step("increment");
    await press(PHOTOS_COPY.makeCover);
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: expect.stringContaining(PHOTOS_WRITE_FAILED.cover),
      }),
    );
    expect(held()).toBe(60);
    h.update.mockResolvedValue({});
    await press(PHOTOS_COPY.makeCover);
    expect(h.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ cover_focus: { x: 60, y: 50 } }),
    );
    expect(placing()).toBeUndefined();
  });

  it("greys Make cover offline, saying why, and sends nothing", async () => {
    await drawEditable();
    await startPicking();
    await press("Photo 3 of 3");
    h.offline = OFFLINE;
    await act(async () => tree!.update(screen()));
    const [make] = find(PHOTOS_COPY.makeCover);
    expect(make!.props.accessibilityState).toMatchObject({ disabled: true });
    expect(make!.props.accessibilityHint).toBe(OFFLINE_WORD);
    await press(PHOTOS_COPY.makeCover);
    expect(h.update).not.toHaveBeenCalled();
    expect(placing()).toBeDefined();
  });

  it("greys Change cover offline, saying why", async () => {
    h.offline = OFFLINE;
    await drawEditable();
    await press(/^More for/);
    const [row] = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "menuitem" &&
        String(node.props.accessibilityLabel).startsWith(
          PHOTOS_COPY.changeCover,
        ),
    );
    expect(row!.props.accessibilityState).toMatchObject({ disabled: true });
    expect(text()).toContain(OFFLINE);
  });
});
