import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";
import {
  DRIVE_STATE_MARK,
  RESOURCES_WORDS,
  type ActivityMinutesToWrite,
  type MeetingSummary,
  type ResourceDocumentRow,
  type ResourceFolderRow,
  type ResourcesData,
} from "@repo/hooks";

// Tuesday, December 8, at noon, built from local parts so the days hold in
// any time zone (CI runs them in Tokyo too).
const NOW = new Date(2026, 11, 8, 12, 0);

const state = vi.hoisted(() => ({
  data: null as unknown,
  pin: vi.fn(),
  star: vi.fn(),
  stars: { folder_ids: [], document_ids: [] } as {
    folder_ids: string[];
    document_ids: string[];
  },
  deleteFile: vi.fn(),
  move: vi.fn(),
  createFolder: vi.fn(),
  permissions: ["backwork:upload"] as string[],
  hold: null as string | null,
  chatOnly: false,
  /** The chapter's Drive connection, or none, and whether Drive is there. */
  drive: null as unknown,
  driveAvailable: true,
  backwork: [] as unknown[],
  backworkReads: undefined as "waiting" | "failed" | undefined,
  drafts: [] as unknown[],
  fetchBackwork: vi.fn(async (id: string) => ({
    id,
    downloadUrl: "https://files.test/a",
  })),
  /** `GET /v1/meetings`, and Activity's meetings with no minutes. */
  meetings: [] as MeetingSummary[],
  toWrite: [] as ActivityMinutesToWrite[],
  startMinutes: vi.fn(),
  rereadMinutes: vi.fn(),
  minutesReads: "read" as "waiting" | "failed" | "read",
  /** Every file, where the page holds only some; how its reads stand. */
  files: undefined as ResourceDocumentRow[] | undefined,
  fileReads: undefined as "waiting" | "failed" | undefined,
  keepLastMeeting: vi.fn(),
}));

vi.mock("@repo/hooks/shell-look", async () => ({
  useShellLook: (await import("@/frapp/shell/use-shell-access")).useShellAccess,
}));
vi.mock("@/lib/launch/kept-shell-provider", () => ({
  useKeepLastMeeting: () => state.keepLastMeeting,
}));
vi.mock("@/frapp/shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: {
      permissions: state.permissions,
      enabledModules: {},
      chatOnly: state.chatOnly,
    },
    // New's list (`useNewActionKeys`) reads these.
    chapter: null,
    permissions: state.permissions,
    council: false,
    places: new Set(),
  }),
}));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/chapter-gates")>()),
  useChatOnly: () => state.chatOnly,
  useMeetingsOn: () => true,
}));
vi.mock("@/frapp/shell/read-only-row", async () => {
  const { Text } = await import("react-native");
  return {
    ReadOnlyRow: () => (state.chatOnly ? <Text>Read only</Text> : null),
  };
});
vi.mock("@/frapp/chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({
    hold: state.hold,
    loading: false,
    chatOnly: state.chatOnly,
  }),
}));
// What a search of the meetings reads (`useMinutesFound`).
vi.mock("@repo/hooks/use-meetings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-meetings")>()),
  useMeetings: () => ({
    data: state.meetings,
    isError: false,
    fetchStatus: "idle",
    refetch: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/use-event-types", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-event-types")>()),
  useEventTypeColours: () => ({ colourOf: () => "plain", settled: true }),
}));
vi.mock("@repo/hooks/use-documents", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-documents")>()),
  ...(await import("@repo/hooks/test-document-reads")).documentReadMocks(state),
}));
vi.mock("@repo/hooks/use-backwork", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-backwork")>()),
  ...(await import("@repo/hooks/resources-fixtures")).backworkMocks(state),
  useBackworkDrafts: () => ({ data: state.drafts }),
  useFetchBackworkResource: () => state.fetchBackwork,
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/more/document-file", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/more/document-file")>()),
  shareDocumentFile: vi.fn(async () => true),
}));
vi.mock("@/lib/settings/sign-in-link", () => ({
  useSignInMethodLinking: () => ({ link: vi.fn(), busy: null }),
}));
vi.mock("@/lib/more/document-upload", () => ({
  canPickFiles: () => true,
  pickDocumentFile: vi.fn(async () => ({ status: "cancelled" })),
  pickDocumentPhoto: vi.fn(async () => ({ status: "cancelled" })),
  uploadDocumentVersion: vi.fn(async () => ({ status: "uploaded" })),
}));
const mutation = (mutate: (...args: unknown[]) => void) => ({
  mutate,
  mutateAsync: vi.fn(async () => ({})),
  isPending: false,
});
vi.mock("@repo/hooks/start-minutes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/start-minutes")>()),
  useStartMinutes: () => ({ start: state.startMinutes, isPending: false }),
}));

const MEMBER_NAMES: Record<string, string> = { "user-tess": "Tess Vaughn" };

// The Minutes list's reads are this spec's own; its rule is the real one.
vi.mock("@repo/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@repo/hooks")>();
  const { minutesListMocks } = await import("@repo/hooks/resources-fixtures");
  return {
    ...actual,
    ...minutesListMocks(state, (id) => MEMBER_NAMES[id] ?? null),
    useChapterAccent: () => null,
    useNow: () => NOW.getTime(),
    useNowDate: () => NOW,
    useResourcesData: () => state.data,
    useDocumentDownloadUrl: () => mutation(vi.fn()),
    useSetDocumentPin: () => mutation(state.pin),
    useSetDocumentStar: () => mutation(state.star),
    useDocumentStars: () => ({ data: state.stars }),
    useUpdateDocument: () => mutation(vi.fn()),
    useUpdateDocumentFolder: () => mutation(vi.fn()),
    useDeleteDocument: () => mutation(state.deleteFile),
    useDeleteDocumentFolder: () => mutation(vi.fn()),
    useRequestDocumentVersionUploadUrl: () => mutation(vi.fn()),
    useReplaceDocumentFile: () => mutation(vi.fn()),
    useMoveDocuments: () => mutation(state.move),
    useCreateDocumentFolder: () => mutation(state.createFolder),
    useGoogleDriveStatus: () => ({
      data: {
        available: state.driveAvailable,
        service_account_email: null,
        picker: null,
        connection: state.drive,
      },
    }),
    useSyncGoogleDrive: () => mutation(vi.fn()),
    useConnectGoogleDrive: () => mutation(vi.fn()),
  };
});

import { router } from "expo-router";
import { shareDocumentFile } from "@/lib/more/document-file";
import {
  BACKWORK_MIDTERM,
  longFolderLibrary,
  documentRow,
  folderRow,
  houseLibraryDocuments,
  meetingRow,
  r7FindLibrary,
  r7FindMeetings,
  r7FindToWrite,
  resetResourceRowIds,
  resourcesDataFixture,
} from "@repo/hooks/resources-fixtures";
import {
  KeptShellContextProvider,
  type KeptShell,
} from "@repo/hooks/kept-shell";
import { keptDocuments, stillDocuments } from "@repo/hooks/kept-lists";
import { buildResourceIndex } from "@repo/hooks/resources-browse";
import { BACKWORK_WORDS } from "@repo/hooks/backwork-view";
import { ResourcesScreen } from "@/frapp/resources/resources-screen";
import type { BarSearch } from "@repo/ui/phone/bar-middle";
import { FrappUi } from "@/frapp/ui/provider";
import { Screen } from "@/frapp/ui/screen";
import { keptList } from "@/test/kept-list";
import { screenText } from "@/test/screen-text";
import { drawnSymbols } from "@/test/symbols";
import { viewWord } from "@/test/view-word";

/** By the real clock, which the Drive symbol reads. */
const hoursAgo = (hours: number) =>
  new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

function library() {
  const folders = [
    folderRow("Chapter files", {
      drive_folder_id: "d",
      who_can_see: ["tier:officers"],
    }),
    folderRow("Chapter files / Committees", {
      drive_folder_id: "d-c",
      who_can_see: ["tier:officers"],
    }),
    folderRow("House", { my_level: "manage", my_can_add: true }),
    folderRow("Minutes", { minutes_series_key: "root" }),
  ];
  return { folders, documents: houseLibraryDocuments() };
}

function resources(
  rows: { folders: ResourceFolderRow[]; documents: ResourceDocumentRow[] },
  manages = true,
  over: Partial<ResourcesData> = {},
): ResourcesData {
  return resourcesDataFixture({
    ...rows,
    viewer: { manages, uploads: manages },
    over: { error: undefined, ...over },
  });
}

/**
 * Resources on the phone (3C3, #7295; R4Phones, R4Phones2, R4Phones3): the
 * same places and words as web, from `@repo/hooks/resources-view`.
 */
describe("the phone's Resources", () => {
  let tree: ReactTestRenderer | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    resetResourceRowIds();
    state.data = resources(library());
    state.permissions = ["backwork:upload"];
    state.hold = null;
    state.chatOnly = false;
    state.drive = null;
    state.driveAvailable = true;
    state.meetings = [];
    state.minutesReads = "read";
    state.drafts = [];
    state.backwork = [BACKWORK_MIDTERM];
    state.backworkReads = undefined;
    state.files = undefined;
    state.fileReads = undefined;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const drawPage = async (
    props: Parameters<typeof ResourcesScreen>[0],
    kept: object = { lastMeeting: 96 },
  ) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <KeptShellContextProvider value={kept as KeptShell}>
            <ResourcesScreen {...props} />
          </KeptShellContextProvider>
        </FrappUi>,
      );
    });
    return tree!;
  };
  const draw = (folder: string | null = null, type: string | null = null) =>
    drawPage({ folder, type });
  const drawBackwork = (classKey?: string) =>
    drawPage({ folder: null, backwork: true, classKey });
  const search = () =>
    tree!.root.findByType(Screen).props.bar.search as BarSearch;
  const type = (words: string) => act(async () => search().onChange(words));
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const named = (start: string) =>
    pressables().find((node) =>
      (node.props.accessibilityLabel as string | undefined)?.startsWith(start),
    );
  const press = async (start: string) => {
    const node = named(start);
    if (!node) throw new Error(`Nothing to press named "${start}"`);
    await act(async () =>
      node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };
  const longPress = async (start: string) => {
    const node = named(start);
    if (!node) throw new Error(`Nothing to hold named "${start}"`);
    await act(async () =>
      node.props.onLongPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };

  const { openFilter } = viewWord(() => tree!);

  it("keeps where each place was scrolled, and Backwork apart (#8669)", async () => {
    await draw();
    const top = keptList(tree!);
    expect(top).toMatch(/^resources:/);
    await draw("House");
    expect(keptList(tree!)).toMatch(/^resources:House/);
    expect(keptList(tree!)).not.toBe(top);
    await drawBackwork();
    expect(keptList(tree!)).toBe("backwork");
    await drawBackwork("MATH 1010");
    expect(keptList(tree!)).toBe("backwork:MATH 1010");
  });

  /** The page's data while the library is out, from the names kept of it. */
  const keptLibrary = (over: Partial<ResourcesData> = {}) => {
    const { folders, documents } = stillDocuments(keptDocuments(library())!);
    return resources(library(), true, {
      index: null,
      folderRows: null,
      loading: true,
      still: buildResourceIndex(folders, documents),
      viewer: { userId: "u", manages: true, uploads: true, still: true },
      ...over,
    });
  };

  it("draws the kept names with no last meeting's height kept, once the read fails", async () => {
    const page = { folder: null, type: null };
    state.data = keptLibrary();
    await drawPage(page, {});
    expect(named("Chapter bylaws")).toBeUndefined();
    act(() => tree?.unmount());
    state.data = keptLibrary({ stuck: true });
    await drawPage(page, {});
    expect(named("Chapter bylaws")).toBeDefined();
  });

  it("opens a kept folder under its own name", async () => {
    const rows = library();
    const house = rows.folders.find((one) => one.name === "House")!;
    state.data = keptLibrary();
    await drawPage(
      { folder: house.id, type: null },
      { lastMeeting: 96, documents: keptDocuments(rows) },
    );
    expect(screenText(tree!)).toContain("House");
    expect(screenText(tree!)).not.toContain("Resources");
  });

  it("has the plus beside Files from the first draw, by what the member held last time", async () => {
    const viewer = { userId: "u", manages: false, uploads: false, still: true };
    state.data = keptLibrary({
      viewer,
      buttonsFor: { ...viewer, uploads: true },
    });
    await draw();
    expect(named(RESOURCES_WORDS.addFiles)).toBeDefined();
  });

  it("searches only once the library is here, or says it isn't coming", async () => {
    state.data = keptLibrary();
    await draw();
    await type("bylaws");
    expect(named("Chapter bylaws")).toBeUndefined();
    expect(search().value).toBe("bylaws");
    act(() => tree?.unmount());
    state.data = keptLibrary({
      failed: true,
      error: { statusCode: 503 },
      unread: {
        error: { statusCode: 503 },
        retrying: false,
        retry: vi.fn(),
      },
    });
    await draw();
    await type("bylaws");
    expect(screenText(tree!)).toContain(RESOURCES_WORDS.cantLoad);
    await type("");
  });

  it("waits for a folder just made, and says one isn't here once the list is read", async () => {
    state.data = resources(library(), true, { retrying: true });
    await draw("folder-made");
    expect(screenText(tree!)).not.toContain(RESOURCES_WORDS.noSuchFolder);
    act(() => tree?.unmount());
    state.data = resources(library(), true);
    await draw("folder-made");
    expect(screenText(tree!)).toContain(RESOURCES_WORDS.noSuchFolder);
  });

  it("draws its first page from the names this phone kept, and an open folder's bars", async () => {
    state.data = keptLibrary();
    await draw();
    expect(
      named("Chapter bylaws, PDF, House, November 1, Pinned"),
    ).toBeDefined();
    expect(named("Committees")).toBeDefined();
    act(() => tree?.unmount());
    await draw("House");
    expect(named("Chapter bylaws")).toBeUndefined();
  });

  it("opens on the last meeting, the classes and the files, pinned first then each folder", async () => {
    await draw();
    const text = screenText(tree!);
    const order = [
      "Last meeting",
      "Recording Committee Meeting",
      "Backwork",
      "MATH 1010",
      "Files",
      "Chapter bylaws",
      "Committees",
      "House\n",
      "Rush budget",
    ].map((words) => text.indexOf(words));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // The pinned file says so, and isn't listed again under its folder.
    expect(
      named("Chapter bylaws, PDF, House, November 1, Pinned"),
    ).toBeDefined();
    expect(text.split("Chapter bylaws")).toHaveLength(2);
    // A folder not everyone sees says who does, beside the lock; one they
    // all can has the open mark, and says so aloud.
    expect(named("Committees, Empty · Officers")).toBeDefined();
    const marks = drawnSymbols(tree!.root).map((symbol) => symbol.name);
    expect(marks).toContain("lock");
    expect(marks).toContain("everyone");
    expect(named("House, 2 files · Everyone in the chapter")).toBeDefined();
  });

  it("goes to all the meetings, all the classes and one class, each its own page", async () => {
    await draw();
    await press("All meetings");
    expect(router.push).toHaveBeenCalledWith("/resources?folder=folder-4");
    await press("All classes");
    expect(router.push).toHaveBeenCalledWith("/resources?view=backwork");
    await press("MATH 1010, Mathematics, 1 file");
    expect(router.push).toHaveBeenCalledWith(
      "/resources?view=backwork&class=MATH%201010",
    );
  });

  it("comes back to the search each place was left on (#8644)", async () => {
    const reopen = async (folderKey: string | null = null) => {
      await act(async () => tree!.unmount());
      await draw(folderKey);
    };
    await draw();
    await type("bylaws");
    await reopen("folder-3");
    expect(search().value).toBe("");
    await reopen();
    expect(search().value).toBe("bylaws");
  });

  it("searches files, meetings and backwork at once, and a folder only itself", async () => {
    await draw();
    expect(search().placeholder).toBe(RESOURCES_WORDS.search);
    await type("m");
    const text = screenText(tree!);
    expect(text).toContain("Recording Committee Meeting");
    expect(text).toContain("Midterm 2");
    expect(text).not.toContain("Last meeting");
    await type("bylaws");
    expect(screenText(tree!)).toContain("House · November 1");
    expect(screenText(tree!)).not.toContain("Midterm 2");
    await draw("folder-3");
    expect(search().placeholder).toBe(RESOURCES_WORDS.searchIn("House"));
    await type("midterm");
    expect(screenText(tree!)).not.toContain("Midterm 2");
  });

  it("holds the classes' shape while Backwork reads, and says when it didn't load", async () => {
    state.backworkReads = "waiting";
    await draw();
    expect(screenText(tree!)).toContain("Backwork");
    expect(screenText(tree!)).not.toContain("MATH 1010");
    act(() => tree!.unmount());
    state.backworkReads = "failed";
    await draw();
    expect(screenText(tree!)).toContain(BACKWORK_WORDS.cantLoad);
    expect(screenText(tree!)).toContain("Files");
    // A search says so too, never that nothing matches.
    await type("midterm");
    expect(screenText(tree!)).toContain(BACKWORK_WORDS.cantLoad);
    expect(screenText(tree!)).not.toContain("Nothing for");
  });

  it("reads Backwork wherever the page is drawn, `type=minutes` with no Minutes folder too", async () => {
    const { folders, documents } = library();
    state.data = resources({
      folders: folders.filter((row) => row.name !== "Minutes"),
      documents: documents.filter((row) => row.folder !== "Minutes"),
    });
    await draw(null, "minutes");
    expect(screenText(tree!)).toContain("MATH 1010");
  });

  it("lists the Minutes folder with the others while no meeting leads to it", async () => {
    const { folders, documents } = library();
    state.data = resources({
      folders,
      documents: [
        ...documents.filter((row) => row.folder !== "Minutes"),
        documentRow("Fall minutes.pdf", { folder: "Minutes" }),
      ],
    });
    await draw();
    expect(screenText(tree!)).not.toContain("Last meeting");
    expect(named("Minutes, 1 file")).toBeDefined();
  });

  it("steps into a folder, pushed so Back steps out", async () => {
    await draw();
    await press("House");
    expect(router.push).toHaveBeenCalledWith("/resources?folder=folder-3");
  });

  it("holds a folder's place while its files load, then lists them all (#7680)", async () => {
    const { folders, documents } = library();
    state.files = [
      ...documents,
      documentRow("Chore chart", { folder: "House" }),
    ];
    state.data = resources({
      folders: folders.map((row) =>
        row.name === "House" ? { ...row, files: 3, changed_at: null } : row,
      ),
      documents,
    });
    state.fileReads = "waiting";
    await draw("House");
    expect(screenText(tree!)).toContain("3 files");
    expect(screenText(tree!)).not.toContain("Rush budget");
    act(() => tree!.unmount());

    state.fileReads = "failed";
    await draw("House");
    expect(screenText(tree!)).toContain(RESOURCES_WORDS.cantLoadFiles);
    act(() => tree!.unmount());

    state.fileReads = undefined;
    await draw("House");
    expect(screenText(tree!)).toContain("Chore chart");
    expect(screenText(tree!)).toContain("Rush budget");
  });

  it("titles a folder by its name, with the path under it as links", async () => {
    await draw("folder-3");
    const text = screenText(tree!);
    expect(text).toContain("House");
    expect(text).toContain("2 files · Everyone");
    expect(named("Rush budget, PDF, October 2025")).toBeDefined();
    await press("Resources");
    expect(router.dismissTo).toHaveBeenCalledWith("/resources");
  });

  it("offers a member nothing on day one", async () => {
    state.data = resources({ folders: [], documents: [] }, false);
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(EMPTY_PLACES.documents.line);
    expect(named("Connect Google Drive")).toBeUndefined();
  });

  it.each([
    ["Drive up to date", {}, "current"],
    ["Copying from Drive", { syncing: true }, "copying"],
    [
      "Copying from Drive",
      { connected_at: hoursAgo(1), last_synced_at: null },
      "copying",
    ],
    ["Drive folder unreachable", { status: "no_access" }, "lost"],
    ["Drive stopped syncing", { last_synced_at: hoursAgo(50) }, "stopped"],
    [
      "Drive stopped syncing",
      { last_synced_at: hoursAgo(50), syncing: true },
      "stopped",
    ],
    ["Drive stopped syncing", {}, "stopped", false],
  ] as const)(
    "marks the Drive symbol's corner by its state: %s %o (#8631)",
    async (name, patch, mark, available: boolean = true) => {
      state.driveAvailable = available;
      state.drive = {
        folder_id: "d-root",
        folder_name: "Chapter files",
        folder_url: "https://drive.google.com/drive/folders/d-root",
        status: "active",
        connected_at: hoursAgo(900),
        last_synced_at: hoursAgo(1),
        synced_count: 494,
        skipped_count: 0,
        folders_left_out: 0,
        syncing: false,
        who_can_see: null,
        ...patch,
      };
      await draw();
      const drawn = named(name)!
        .findAll((node) => typeof node.props.d === "string")
        .map((node) => node.props.d as string);
      expect(drawn).toContain(DRIVE_STATE_MARK.paths[mark]);
    },
  );

  it("offers an officer the ways in on day one", async () => {
    state.data = resources({ folders: [], documents: [] });
    await draw();
    expect(named("Connect")).toBeDefined();
    expect(named("Add files")).toBeDefined();
  });

  it("says it didn't load, with Try again", async () => {
    const retry = vi.fn();
    state.data = resources(library(), true, {
      index: null,
      failed: true,
      retry,
    });
    await draw();
    expect(screenText(tree!)).toContain("Resources didn't load");
    // Backwork is its own read, so the way to it stays.
    expect(named("All classes")).toBeDefined();
    await press("Try again");
    expect(retry).toHaveBeenCalled();
  });

  it("opens a file's menu as a sheet with no Open, and asks before Delete", async () => {
    await draw("folder-3");
    await longPress("Rush budget");
    const text = screenText(tree!);
    expect(text).toContain("Save or share");
    expect(text).toContain("Pin for the chapter");
    expect(text).not.toMatch(/\bOpen\b(?! in)/);
    await press("Delete");
    expect(screenText(tree!)).toContain("Delete Rush budget?");
    expect(state.deleteFile).not.toHaveBeenCalled();
  });

  it('shows a file\'s "...", which opens the same sheet as a long press (#7900)', async () => {
    await draw("folder-3");
    await press("More for Rush budget");
    const text = screenText(tree!);
    expect(text).toContain("Save or share");
    expect(text).toContain("Pin for the chapter");
  });

  it.each([
    ["the ⋯ beside its name", () => press("More for House")],
    ["holding its name", () => longPress("House, 2 files")],
  ])("opens a folder's menu by %s (#7900)", async (_how, open) => {
    await draw();
    await open();
    expect(
      tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityRole === "menuitem",
      ).length,
    ).toBeGreaterThan(0);
  });

  it("stars a file for the member from its sheet (#7900)", async () => {
    await draw("folder-3");
    await longPress("Rush budget");
    await press("Star");
    expect(state.star).toHaveBeenCalledWith(
      { target: { kind: "document", id: expect.any(String) }, starred: true },
      expect.anything(),
    );
  });

  it("adds to each kind from the plus beside its heading, and has nothing in the bar", async () => {
    state.permissions = ["backwork:upload", "meetings:record"];
    await draw();
    expect(tree!.root.findByType(Screen).props.bar.main).toBeNull();
    await press("Add to Backwork");
    expect(router.push).toHaveBeenLastCalledWith("/backwork-upload");
    await press("New minutes");
    expect(router.push).toHaveBeenLastCalledWith("/minutes-new");
    await press("Add files");
    await press("Upload files");
    expect(router.push).toHaveBeenLastCalledWith("/resource-upload");
  });

  it("has New minutes in the bar of All meetings, for whoever records them", async () => {
    state.permissions = ["meetings:record"];
    await draw(null, "minutes");
    await press("New minutes");
    expect(router.push).toHaveBeenLastCalledWith("/minutes-new");
    act(() => tree?.unmount());
    state.permissions = [];
    await draw(null, "minutes");
    expect(named("New minutes")).toBeUndefined();
  });

  it("shows a draft as the last meeting of a library with no minutes, to whoever records them", async () => {
    state.data = resources({ folders: [folderRow("House")], documents: [] });
    state.meetings = [
      meetingRow("m-draft", {
        event_name: "Chapter",
        event_start_time: hoursAgo(24),
        status: "draft",
        created_by: "user-viewer",
      }),
    ];
    state.permissions = ["meetings:record"];
    await draw();
    expect(screenText(tree!)).not.toContain(EMPTY_PLACES.minutes.line);
    expect(named("Chapter")).toBeDefined();
  });

  it("says the last meeting didn't load, never that there is none", async () => {
    state.data = resources({ folders: [folderRow("House")], documents: [] });
    state.permissions = ["meetings:record"];
    state.minutesReads = "failed";
    await draw();
    const text = screenText(tree!);
    expect(text).toContain("Minutes didn't load");
    expect(text).not.toContain(EMPTY_PLACES.minutes.line);
    await press("Try again");
    expect(state.rereadMinutes).toHaveBeenCalled();
  });

  it("has a plus only where a member may add", async () => {
    state.permissions = ["backwork:upload"];
    state.data = resources(library(), false);
    await draw();
    expect(named("Add to Backwork")).toBeDefined();
    expect(named("Add files")).toBeUndefined();
    expect(named("New minutes")).toBeUndefined();
    // A folder's own list says who may add to it, so the role doesn't.
    expect(named("Upload to House")).toBeDefined();
    expect(named("Upload to Committees")).toBeUndefined();
  });

  it("uploads to a folder from the plus beside its name", async () => {
    await draw();
    await press("Upload to House");
    expect(router.push).toHaveBeenLastCalledWith(
      "/resource-upload?folder=House",
    );
  });

  // A PDF opens in the viewer only on a build with the WebView (3C8); the
  // spec runs without one, as an older store build does.
  it("hands a tapped file to the share sheet, never shows it as a page", async () => {
    await draw("folder-3");
    await press("Rush budget");
    expect(shareDocumentFile).toHaveBeenCalledWith(
      "doc-6",
      expect.anything(),
      expect.any(Function),
      expect.any(AbortSignal),
    );
  });

  it("opens a tapped photo in the viewer (3C8)", async () => {
    resetResourceRowIds();
    const { folders } = library();
    state.data = resources({
      folders,
      documents: [
        documentRow("Formal photo", {
          folder: "House",
          content_type: "image/jpeg",
          storage_path: "chapter-1/photo.jpg",
        }),
      ],
    });
    await draw("folder-3");
    await press("Formal photo");
    expect(router.push).toHaveBeenCalledWith(
      "/resource-file?id=doc-8&opened=documents",
    );
    expect(shareDocumentFile).not.toHaveBeenCalled();
  });

  it("shows a folder's three newest files, then opens it for all of them", async () => {
    resetResourceRowIds();
    state.data = resources(longFolderLibrary());
    await draw();
    const text = screenText(tree!);
    expect(text).toContain("Budget 9");
    expect(text).toContain("Budget 7");
    expect(text).not.toContain("Budget 6");
    await press("Show all 9");
    expect(router.push).toHaveBeenCalledWith("/resources?folder=folder-1");
  });

  it("opens on Read only, with nothing to add, while the chapter is chat only (#8877)", async () => {
    state.permissions = ["backwork:upload", "meetings:record"];
    state.chatOnly = true;
    const readOnly = {
      userId: "u",
      manages: true,
      uploads: true,
      readOnly: true,
    };
    state.data = resources(library(), true, {
      viewer: readOnly,
      buttonsFor: readOnly,
    });
    await draw();
    expect(screenText(tree!)).toContain("Read only");
    for (const name of ["Add files", "Add to Backwork", "New minutes"]) {
      expect(named(name)).toBeUndefined();
    }
  });

  it("offers Upload in the bar, over the place it stands in (3C6)", async () => {
    await draw("folder-3");
    await press("Upload");
    expect(router.push).toHaveBeenCalledWith("/resource-upload?folder=House");
  });

  it("uploads to the folder it stands in before the library is here", async () => {
    const kept = keptLibrary();
    state.data = kept;
    await draw(kept.still!.byFolderName.get("House")!.folder!.id);
    await press("Upload");
    expect(router.push).toHaveBeenCalledWith("/resource-upload?folder=House");
    act(() => tree?.unmount());
    // With no names kept either, by the id in its own address.
    state.data = keptLibrary({ still: null });
    await draw("folder-9");
    await press("Upload");
    expect(router.push).toHaveBeenCalledWith(
      "/resource-upload?folder=folder-9",
    );
  });

  it("moves a file to the folder picked in the sheet (3C6)", async () => {
    await draw("folder-3");
    await longPress("Rush budget");
    await press("Move");
    expect(screenText(tree!)).toContain("Move to folder");
    await press(RESOURCES_WORDS.top);
    expect(state.move).toHaveBeenCalledWith(
      { document_ids: ["doc-6"], folder: null },
      expect.anything(),
    );
  });

  const makeFolder = async (name: string, made: Record<string, unknown>) => {
    state.createFolder.mockImplementation(
      (_body: unknown, options?: { onSuccess?: (made: unknown) => void }) =>
        options?.onSuccess?.(made),
    );
    // The dialog's name field, drawn after the screen's own search line.
    const field = tree!.root
      .findAll(
        (node) =>
          (node.type as unknown) === "TextInput" &&
          typeof node.props.onChangeText === "function",
      )
      .at(-1)!;
    await act(async () => field.props.onChangeText(name));
    const buttons = pressables().filter(
      (node) => node.props.accessibilityLabel === "New folder",
    );
    await act(async () => buttons.at(-1)!.props.onPress());
  };

  it("opens a new top-level folder's Permissions straight away (#7891)", async () => {
    await draw();
    await press("Add files");
    await press("New folder");
    await makeFolder("Rush", {
      id: "folder-new",
      name: "Rush",
      my_level: "manage",
    });
    expect(state.createFolder).toHaveBeenCalledWith(
      { name: "Rush" },
      expect.anything(),
    );
    expect(router.push).toHaveBeenCalledWith("/resource-access?id=folder-new");
  });

  it("opens no access editor for a top-level folder its maker doesn't manage (#7891)", async () => {
    await draw();
    await press("Add files");
    await press("New folder");
    await makeFolder("Rush", {
      id: "folder-new",
      name: "Rush",
      my_level: "edit",
    });
    expect(state.createFolder).toHaveBeenCalledWith(
      { name: "Rush" },
      expect.anything(),
    );
    expect(router.push).not.toHaveBeenCalledWith(
      "/resource-access?id=folder-new",
    );
  });

  it("opens nothing after a folder made inside another, which keeps its lists (#7891)", async () => {
    await draw("folder-3");
    await press("More");
    await press("New folder");
    await makeFolder("Flyers", {
      id: "folder-new",
      name: "House / Flyers",
      my_level: "manage",
    });
    expect(state.createFolder).toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalledWith(
      "/resource-access?id=folder-new",
    );
  });

  it("makes a folder inside the one it stands in (3C6)", async () => {
    await draw("folder-3");
    await press("More");
    await press("New folder");
    expect(screenText(tree!)).toContain("New folder in House");
  });

  it("opens a folder's Permissions on its own screen (3C9)", async () => {
    await draw("folder-3");
    await press("More");
    await press("Permissions");
    expect(router.push).toHaveBeenCalledWith("/resource-access?id=folder-3");
  });

  describe("Backwork (3C12)", () => {
    it("is offered only to a member who may browse it", async () => {
      state.permissions = [];
      await draw();
      expect(screenText(tree!)).not.toContain("Backwork");
      await drawBackwork();
      expect(screenText(tree!)).not.toContain("Midterm 2");
    });

    it("draws each class as a card over the files added last, and a tap on a file shares it", async () => {
      await drawBackwork();
      expect(named("MATH 1010, Mathematics, 1 file")).toBeDefined();
      expect(screenText(tree!)).toContain("Added lately");
      await press("Midterm 2, MATH 1010 · Fall 2025 · Student Copy, Redacted");
      expect(state.fetchBackwork).toHaveBeenCalledWith("bw-1");
      expect(shareDocumentFile).toHaveBeenCalledWith(
        "bw-1",
        expect.anything(),
        expect.any(Function),
        expect.any(AbortSignal),
      );
    });

    it("lists only the files a search finds, and says when there are none", async () => {
      await drawBackwork();
      await type("midterm");
      expect(screenText(tree!)).toContain("Midterm 2");
      expect(screenText(tree!)).not.toContain("Added lately");
      await type("biology");
      expect(screenText(tree!)).toContain(BACKWORK_WORDS.noMatch);
    });

    it("opens one class as its card and its files by kind", async () => {
      await drawBackwork("MATH 1010");
      const text = screenText(tree!);
      expect(text).toContain("MATH 1010");
      expect(text).toContain("Midterms");
      // The class is named by the heading, so its rows don't say it again.
      expect(text).toContain("Fall 2025 · Student Copy");
      expect(text).not.toContain("MATH 1010 · Fall 2025");
      expect(search().placeholder).toBe("Search MATH 1010");
    });

    it("says a class that isn't there isn't, with the way to the rest", async () => {
      await drawBackwork("ART 100");
      expect(screenText(tree!)).toContain(BACKWORK_WORDS.noSuchClass);
      expect(search()).toBeNull();
      await press("All classes");
      expect(router.dismissTo).toHaveBeenCalledWith("/resources?view=backwork");
    });

    it("keeps its long press to saving, Details and an admin's Delete", async () => {
      await drawBackwork();
      await longPress("Midterm 2");
      let text = screenText(tree!);
      expect(text).toContain("Save or share");
      expect(text).toContain("Details");
      expect(text).not.toContain("Delete");
      act(() => tree?.unmount());
      state.permissions = ["backwork:upload", "backwork:admin"];
      await drawBackwork();
      await longPress("Midterm 2");
      text = screenText(tree!);
      expect(text).toContain("Delete");
      expect(text).not.toContain("Rename");
    });

    it("opens a file's sheet from the row's visible \"...\" too (#7900)", async () => {
      await drawBackwork();
      await press("More for Midterm 2");
      const text = screenText(tree!);
      expect(text).toContain("Save or share");
      expect(text).toContain("Details");
    });

    it("greys an admin's Delete on a lapsed chapter", async () => {
      state.permissions = ["backwork:upload", "backwork:admin"];
      state.hold = "Read only";
      await drawBackwork();
      await longPress("Midterm 2");
      const del = named("Delete");
      expect(del?.props.accessibilityState).toMatchObject({ disabled: true });
    });

    it("uploads from the bar, into the class it stands in, for whoever may", async () => {
      await drawBackwork();
      await press("Upload");
      expect(router.push).toHaveBeenLastCalledWith("/backwork-upload");
      act(() => tree?.unmount());
      await drawBackwork("MATH 1010");
      await press("Upload");
      expect(router.push).toHaveBeenLastCalledWith(
        "/backwork-upload?department=MATH&number=1010",
      );
      act(() => tree?.unmount());
      state.permissions = ["backwork:admin"];
      await drawBackwork("MATH 1010");
      expect(screenText(tree!)).toContain("MATH 1010");
      expect(named("Upload")).toBeUndefined();
    });

    it("greys Upload on a lapsed chapter", async () => {
      state.hold = "Read only";
      await drawBackwork();
      expect(tree!.root.findByType(Screen).props.bar.main).toMatchObject({
        label: "Upload",
        unmet: "Read only",
      });
    });

    it("says drafts wait, and opens them", async () => {
      state.drafts = [{ id: "d1" }];
      await drawBackwork();
      expect(screenText(tree!)).toContain(
        "1 of your uploads is a draft only you can see",
      );
      await press("Review and publish");
      expect(router.push).toHaveBeenLastCalledWith("/backwork-upload");
    });
  });

  describe("the meetings", () => {
    beforeEach(() => {
      resetResourceRowIds();
      state.data = resources(r7FindLibrary());
      state.meetings = r7FindMeetings();
      state.toWrite = r7FindToWrite();
    });

    it("lists what is being written, then each month's posted minutes, the series folder flattened", async () => {
      await draw("folder-1");
      const text = screenText(tree!);
      expect(text).toMatch(/^Meetings/);
      const order = [
        "Being written",
        "Recruitment Committee",
        "Tess Vaughn is drafting",
        "November\n",
        "Formal moved to the Saturday",
        "3 decisions · 9 action items",
        "Series",
        "Files",
      ].map((words) => text.indexOf(words));
      expect(order).not.toContain(-1);
      expect(order).toEqual([...order].sort((a, b) => a - b));
      expect(text).not.toContain("Posted by");
    });

    // Today's Minutes view handed off from outside (3C13, #7305).
    it("stands in the Minutes folder for a link to the minutes", async () => {
      await draw(null, "minutes");
      expect(named("Chapter, Sunday, November 29")).toBeDefined();
      expect(named("Cabinet Meeting, Monday, November 23")).toBeDefined();
      expect(screenText(tree!)).toContain("Series");
    });

    it("shows what a meeting decided in short on its ticket, or its counts where nothing is (#5680)", async () => {
      await draw("folder-1");
      expect(
        named("Chapter, Sunday, November 29, Formal moved to the Saturday"),
      ).toBeDefined();
      expect(
        named(
          "Cabinet Meeting, Monday, November 23, 3 decisions · 9 action items",
        ),
      ).toBeDefined();
    });

    it("opens posted minutes at their meeting and a draft in the editor", async () => {
      await draw("folder-1");
      await press("Chapter, Sunday, November 29");
      expect(router.push).toHaveBeenCalledWith("/event?id=event-m-29");
      await press("Cabinet Meeting, Monday, November 30");
      expect(router.push).toHaveBeenCalledWith("/minutes?id=m-30");
    });

    it("opens posted minutes' sheet from the row's visible \"...\" (#7900)", async () => {
      await draw("folder-1");
      expect(named("More for Chapter, Sunday, November 29")).toBeDefined();
      await press("More for Chapter, Sunday, November 29");
      expect(
        tree!.root.findAll(
          (node) =>
            typeof node.type === "string" &&
            node.props.accessibilityRole === "menuitem",
        ).length,
      ).toBeGreaterThan(0);
    });

    it("starts minutes on a meeting with none with Write minutes", async () => {
      state.startMinutes.mockResolvedValue({
        id: "m-new",
        eventName: "x",
        existing: false,
      });
      await draw("folder-1");
      await press("Write minutes");
      expect(state.startMinutes).toHaveBeenCalledWith({
        kind: "event",
        event: { id: "event-dec-1", name: "Recruitment Committee" },
      });
      expect(router.push).toHaveBeenCalledWith("/minutes?id=m-new");
    });

    it("filters by meeting type from the header's Filter", async () => {
      await draw("folder-1");
      await openFilter();
      // Its one filter opens on its choices, each type with its count.
      expect(
        pressables()
          .filter((node) => node.props.accessibilityRole === "radio")
          .map((node) => node.props.accessibilityLabel),
      ).toEqual(["All 4", "Chapter 1", "Exec 2", "Committees 1"]);
      await press("Exec 2");
      expect(named("Chapter, Sunday, November 29")).toBeUndefined();
      expect(named("Cabinet Meeting, Monday, November 23")).toBeDefined();
      expect(screenText(tree!)).toContain("Meetings\nExec");
    });

    it("draws a series folder as the list for that series", async () => {
      await draw("folder-2");
      expect(named("Chapter, Sunday, November 29")).toBeDefined();
      expect(named("Cabinet Meeting")).toBeUndefined();
    });
  });
});
