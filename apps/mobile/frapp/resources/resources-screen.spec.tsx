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
  /** The chapter's Drive connection, or none. */
  drive: null as unknown,
  backwork: [] as unknown[],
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
}));

vi.mock("@/frapp/shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: { permissions: state.permissions, enabledModules: {} },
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
// Backwork's reads, at their own path so the shared view's reads are these.
vi.mock("@repo/hooks/use-backwork", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-backwork")>()),
  useBackworkResources: () => ({ data: state.backwork, isError: false }),
  useDepartments: () => ({
    data: [{ id: "d-math", code: "MATH", name: "Mathematics" }],
    isError: false,
  }),
  useProfessors: () => ({ data: [], isError: false }),
  useBackworkCourses: () => ({ data: [], isError: false }),
  useBackworkDrafts: () => ({ data: state.drafts }),
  useFetchBackworkResource: () => state.fetchBackwork,
  useDeleteBackworkResource: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/more/document-file", () => ({
  shareDocumentFile: vi.fn(async () => true),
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
        available: true,
        service_account_email: null,
        picker: null,
        connection: state.drive,
      },
    }),
    useDocumentFolders: () => ({
      refetch: vi.fn(async () => ({ data: undefined })),
    }),
    useSyncGoogleDrive: () => mutation(vi.fn()),
    useConnectGoogleDrive: () => mutation(vi.fn()),
  };
});

import { router } from "expo-router";
import { shareDocumentFile } from "@/lib/more/document-file";
import {
  changedLatelyLibrary,
  documentRow,
  folderRow,
  houseLibraryDocuments,
  r7FindLibrary,
  r7FindMeetings,
  r7FindToWrite,
  resetResourceRowIds,
  resourcesDataFixture,
} from "@repo/hooks/resources-fixtures";
import { BACKWORK_WORDS } from "@repo/hooks/backwork-view";
import { ResourcesScreen } from "@/frapp/resources/resources-screen";
import type { BarSearch } from "@/frapp/ui/bar-middle";
import { FrappUi } from "@/frapp/ui/provider";
import { Screen } from "@/frapp/ui/screen";
import { keptList } from "@/test/kept-list";
import { screenText } from "@/test/screen-text";
import { drawnSymbols } from "@/test/symbols";
import { viewWord } from "@/test/view-word";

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
    state.drafts = [];
    state.backwork = [
      {
        id: "bw-1",
        title: "Midterm 2",
        department_id: "d-math",
        course_number: "1010",
        professor_id: null,
        year: 2025,
        semester: "Fall",
        assignment_type: "Midterm",
        assignment_number: 2,
        document_variant: "Student Copy",
        tags: null,
        is_redacted: true,
        storage_path: "chapters/c/backwork/bw-1/m.pdf",
        created_at: "2026-01-01T00:00:00Z",
      },
    ];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (
    folderKey: string | null = null,
    type: string | null = null,
  ) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <ResourcesScreen folder={folderKey} type={type} />
        </FrappUi>,
      );
    });
    return tree!;
  };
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

  const { pick, views, openFilter } = viewWord(() => tree!);

  it("keeps where each place was scrolled, and Backwork apart (#8669)", async () => {
    await draw();
    const top = keptList(tree!);
    expect(top).toMatch(/^resources:/);
    await pick("Backwork");
    expect(keptList(tree!)).toBe("backwork");
    await draw("House");
    expect(keptList(tree!)).toMatch(/^resources:House/);
    expect(keptList(tree!)).not.toBe(top);
  });

  it("opens on Pinned, Changed lately and the first level's folders", async () => {
    await draw();
    const text = screenText(tree!);
    expect(text).toContain("Documents");
    expect(text).toContain("Pinned");
    expect(text).toContain("Chapter bylaws");
    expect(text).toContain("Changed lately");
    expect(text).toContain("Minutes · November 20");
    expect(text).toContain("Committees");
    expect(text).toContain("Empty · Officers");
    expect(await views()).toEqual(["Documents", "Backwork"]);
    // A limited folder wears the lock; one open to everyone the open mark
    // (#7891), each beside its words.
    const marks = drawnSymbols(tree!.root).map((symbol) => symbol.name);
    expect(marks).toContain("lock");
    expect(marks).toContain("everyone");
  });

  it("comes back to the view and the search it was left on, each place its own (#8644)", async () => {
    const field = (label: string) =>
      tree!.root.findAll(
        (node) =>
          typeof node.props.onChangeText === "function" &&
          String(node.props.placeholder).startsWith(label),
      )[0]!;
    const reopen = async (folderKey: string | null = null) => {
      await act(async () => tree!.unmount());
      await draw(folderKey);
    };
    await draw();
    await act(async () => field("Search").props.onChangeText("bylaws"));
    await reopen("folder-3");
    expect(field("Search").props.value).toBe("");
    await reopen();
    expect(field("Search").props.value).toBe("bylaws");
    await pick("Backwork");
    await reopen();
    expect(field("Search 1 file")).toBeTruthy();
    // A folder's own address is Documents, whatever was open.
    await reopen("folder-3");
    expect(screenText(tree!)).toContain("2 files · Everyone");
  });

  it("searches Documents and Backwork from the bar, each keeping its own words", async () => {
    const search = () =>
      tree!.root.findByType(Screen).props.bar.search as BarSearch;
    const type = (words: string) => act(async () => search().onChange(words));
    await draw();
    expect(search().placeholder).toBe(
      RESOURCES_WORDS.searchAll(library().documents.length),
    );
    await type("bylaws");
    await pick(RESOURCES_WORDS.backwork);
    expect(search().placeholder).toBe(BACKWORK_WORDS.searchAll(1));
    expect(search().value).toBe("");
    await type("midterm");
    await pick("Documents");
    expect(search().value).toBe("bylaws");
    await pick(RESOURCES_WORDS.backwork);
    expect(search().value).toBe("midterm");
    expect(screenText(tree!)).toContain("Midterm 2");
    // A folder says it searches only itself.
    await draw("folder-3");
    expect(search().placeholder).toBe(RESOURCES_WORDS.searchIn("House"));
  });

  // Web's `/documents?view=backwork`, tapped on the phone (#6050).
  it("opens on Backwork for a link to it, over the view it was left on", async () => {
    await draw();
    await act(async () => tree!.unmount());
    await act(async () => {
      tree = create(
        <FrappUi>
          <ResourcesScreen folder={null} opensOn="backwork" />
        </FrappUi>,
      );
    });
    expect(keptList(tree!)).toBe("backwork");
  });

  it("steps into a folder, pushed so Back steps out", async () => {
    await draw();
    await press("House");
    expect(router.push).toHaveBeenCalledWith("/resources?folder=folder-3");
  });

  it("titles a folder by its name, with the path under it as links", async () => {
    await draw("folder-3");
    const text = screenText(tree!);
    expect(text).toContain("House");
    expect(text).toContain("2 files · Everyone");
    expect(text).toContain("Rush budget");
    expect(text).toContain("PDF · October 2025");
    await press("Documents");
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
    ["Drive folder unreachable", { status: "no_access" }, "lost"],
  ] as const)(
    "marks the Drive symbol's corner by its state: %s (#8631)",
    async (name, patch, mark) => {
      state.drive = {
        folder_id: "d-root",
        folder_name: "Chapter files",
        folder_url: "https://drive.google.com/drive/folders/d-root",
        status: "active",
        last_synced_at: null,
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
    expect(named("New folder")).toBeDefined();
  });

  it("offers no Backwork on a folder's page before its library is read", async () => {
    state.data = resources(library(), true, { index: null, failed: true });
    await draw("d-c");
    expect(await views()).toEqual([]);
    await draw();
    expect(await views()).toContain(RESOURCES_WORDS.backwork);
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

  it("opens a folder's sheet from the row's visible \"...\" (#7900)", async () => {
    await draw();
    await press("More for House");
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

  it("gives a manager New folder as its own button, never a menu of one (#7900)", async () => {
    await draw();
    expect(named("More for Resources")).toBeUndefined();
    await press("New folder");
    expect(screenText(tree!)).toContain("New folder");
  });

  it("offers no New minutes, which the phone can't start yet, so New folder stays one button (#7900)", async () => {
    state.permissions = ["meetings:record"];
    await draw();
    expect(named("More for Resources")).toBeUndefined();
    expect(named("New minutes")).toBeUndefined();
    expect(named("New folder")).toBeDefined();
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
    expect(router.push).toHaveBeenCalledWith("/resource-file?id=doc-8");
    expect(shareDocumentFile).not.toHaveBeenCalled();
  });

  it("shows three changed lately, then all of them", async () => {
    state.data = resources(changedLatelyLibrary());
    await draw();
    expect(screenText(tree!)).not.toContain("Budget 6");
    await press("Show all");
    expect(screenText(tree!)).toContain("Budget 6");
    expect(named("Show fewer")).toBeDefined();
  });

  it("opens on Read only, with no New folder, while the chapter is chat only (#8877)", async () => {
    state.chatOnly = true;
    await draw();
    expect(screenText(tree!)).toContain("Read only");
    expect(named("New folder")).toBeUndefined();
  });

  it("offers Upload in the bar, over the place it stands in (3C6)", async () => {
    await draw("folder-3");
    await press("Upload");
    expect(router.push).toHaveBeenCalledWith("/resource-upload?folder=House");
  });

  it("moves a file to the folder picked in the sheet (3C6)", async () => {
    await draw("folder-3");
    await longPress("Rush budget");
    await press("Move");
    expect(screenText(tree!)).toContain("Move to folder");
    await press("Top of Documents");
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

  it("opens a new top-level folder's Who can see and edit straight away (#7891)", async () => {
    await draw();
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

  it("opens a folder's Who can see and edit on its own screen (3C9)", async () => {
    await draw("folder-3");
    await press("More");
    await press("Who can see and edit");
    expect(router.push).toHaveBeenCalledWith("/resource-access?id=folder-3");
  });

  describe("Backwork (3C12)", () => {
    it("is offered only to a member who may browse it", async () => {
      state.permissions = [];
      await draw();
      expect(screenText(tree!)).not.toContain("Backwork");
    });

    it("lists the files, and a tap hands one to the share sheet", async () => {
      await draw();
      await pick("Backwork");
      const text = screenText(tree!);
      expect(text).toContain("1 file");
      expect(
        tree!.root.findAll((node) => node.props.placeholder === "Search 1 file")
          .length,
      ).toBeGreaterThan(0);
      expect(text).toContain("Midterm 2");
      expect(text).toContain(
        "MATH 1010 · Mathematics · Midterm 2 · Student Copy · Fall 2025",
      );
      await press("Midterm 2");
      expect(state.fetchBackwork).toHaveBeenCalledWith("bw-1");
      expect(shareDocumentFile).toHaveBeenCalledWith(
        "bw-1",
        expect.anything(),
        expect.any(Function),
      );
    });

    it("keeps its long press to saving, Details and an admin's Delete", async () => {
      await draw();
      await pick("Backwork");
      await longPress("Midterm 2");
      let text = screenText(tree!);
      expect(text).toContain("Save or share");
      expect(text).toContain("Details");
      expect(text).not.toContain("Delete");
      act(() => tree?.unmount());
      state.permissions = ["backwork:upload", "backwork:admin"];
      await draw();
      await pick("Backwork");
      await longPress("Midterm 2");
      text = screenText(tree!);
      expect(text).toContain("Delete");
      expect(text).not.toContain("Rename");
    });

    it("opens a file's sheet from the row's visible \"...\" too (#7900)", async () => {
      await draw();
      await pick("Backwork");
      await press("More for Midterm 2");
      const text = screenText(tree!);
      expect(text).toContain("Save or share");
      expect(text).toContain("Details");
    });

    it("presents only the latest tap's share sheet", async () => {
      state.backwork = [
        ...state.backwork,
        {
          ...(state.backwork[0] as object),
          id: "bw-2",
          title: "Final 1",
          storage_path: "chapters/c/backwork/bw-2/f.pdf",
        },
      ];
      const asked: Array<() => boolean> = [];
      vi.mocked(shareDocumentFile).mockImplementation(
        async (_id, _read, shouldPresent) => {
          asked.push(shouldPresent);
          return true;
        },
      );
      // The first file's link arrives only after the second tap.
      type Read = { id: string; downloadUrl: string };
      let release: (value: Read) => void = () => {};
      state.fetchBackwork.mockImplementationOnce(
        () => new Promise<Read>((resolve) => (release = resolve)),
      );
      await draw();
      await pick("Backwork");
      await press("Midterm 2");
      await press("Final 1");
      await act(async () =>
        release({ id: "bw-1", downloadUrl: "https://files.test/a" }),
      );
      expect(asked).toHaveLength(2);
      // The second's sheet was asked for first; the first, once its link
      // came, is not presented over it.
      expect(asked[1]!()).toBe(false);
    });

    it("greys an admin's Delete on a lapsed chapter", async () => {
      state.permissions = ["backwork:upload", "backwork:admin"];
      state.hold = "Read only";
      await draw();
      await pick("Backwork");
      await longPress("Midterm 2");
      const del = named("Delete");
      expect(del?.props.accessibilityState).toMatchObject({ disabled: true });
    });

    it("says drafts wait on the web", async () => {
      state.drafts = [{ id: "d1" }];
      await draw();
      await pick("Backwork");
      expect(screenText(tree!)).toContain(
        "1 of your uploads is a draft only you can see. Finish them on the web.",
      );
    });
  });

  describe("Minutes as one dated list (R7Find)", () => {
    beforeEach(() => {
      resetResourceRowIds();
      state.data = resources(r7FindLibrary());
      state.meetings = r7FindMeetings();
      state.toWrite = r7FindToWrite();
    });

    it("lists the minutes newest first in web's words, the series folder flattened", async () => {
      await draw("folder-1");
      const text = screenText(tree!);
      expect(text).toContain("Drafts");
      expect(text).toContain("Recruitment Committee, Tuesday, December 1");
      expect(text).toContain("Tess Vaughn is drafting");
      expect(text).toContain("Chapter, Sunday, November 29");
      expect(text).toContain("6 decisions · 18 action items");
      expect(text).toContain("3 decisions");
      expect(text).not.toContain("Posted by");
      expect(text.indexOf("November 29")).toBeLessThan(
        text.indexOf("November 23"),
      );
      expect(text).toContain("Spring minutes.pdf");
      expect(named("Chapter,")).toBeDefined();
      // The series folder keeps its row, and its menu, under Series.
      expect(text).toContain("Series");
    });

    // Today's Minutes view handed off from outside (3C13, #7305).
    it("stands in the Minutes folder for today's Minutes view, every series in its list", async () => {
      await draw(null, "minutes");
      const text = screenText(tree!);
      expect(text).toContain("Chapter, Sunday, November 29");
      expect(text).toContain("Cabinet Meeting, Monday, November 23");
      expect(text).toContain("Series");
    });

    it("shows what the minutes said under a posted or draft row, after its facts (#5680)", async () => {
      await draw("folder-1");
      const text = screenText(tree!);
      expect(text).toContain("Dues vote waits for the budget");
      expect(text.indexOf("6 decisions · 18 action items")).toBeLessThan(
        text.indexOf("Formal moved to the Saturday"),
      );
      expect(
        named(
          "Chapter, Sunday, November 29, 6 decisions · 18 action items, Formal moved to the Saturday",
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
      const text = screenText(tree!);
      expect(text).not.toContain("Chapter, Sunday, November 29");
      expect(text).toContain("Cabinet Meeting, Monday, November 23");
      expect(text).toContain("Meetings: Exec");
    });

    it("draws a series folder as the list for that series", async () => {
      await draw("folder-2");
      const text = screenText(tree!);
      expect(text).toContain("Chapter, Sunday, November 29");
      expect(text).not.toContain("November 23");
    });
  });
});
