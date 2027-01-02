import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";
import {
  ACCESS_WORDS,
  DRIVE_STATE_MARK,
  DRIVE_STATUS_WORDS,
  RESOURCES_WORDS,
  type ResourceDocumentRow,
  type ActivityMinutesToWrite,
  type MeetingSummary,
  type ResourceFolderRow,
  type ResourcesData,
} from "@repo/hooks";
import {
  BACKWORK_MIDTERM,
  documentRow,
  folderRow,
  houseLibraryDocuments,
  longFolderLibrary,
  meetingDay,
  minutesDocument,
  r7FindLibrary,
  r7FindMeetings,
  r7FindToWrite,
  resetResourceRowIds,
  resourcesDataFixture,
} from "@repo/hooks/resources-fixtures";
import { keptDocuments, stillDocuments } from "@repo/hooks/kept-lists";
import { GateOpenProvider } from "@repo/hooks/kept-gate";
import {
  KeptShellContextProvider,
  type KeptShell,
} from "@repo/hooks/kept-shell";
import { buildResourceIndex } from "@repo/hooks/resources-browse";
import { BACKWORK_WORDS } from "@repo/hooks/backwork-view";
import { ResourcesPage } from "./resources-page";

/**
 * Resources on web: its own page of the last meeting, the classes and the
 * files, stepping into a folder and back, a member's view, day one for an
 * officer and a member, loading and error, a search at the top and in a
 * place, the meetings as tickets, and the one menu with Delete asking first.
 */

// Tuesday, December 8, at noon, built from local parts so the days hold in
// any time zone.
const NOW = new Date(2026, 11, 8, 12, 0);

const state = vi.hoisted(() => ({
  permissionList: [] as string[],
  keepLastMeeting: vi.fn(),
  keptStars: undefined as unknown,
  data: null as unknown,
  params: new URLSearchParams(),
  push: vi.fn(),
  replace: vi.fn(),
  pin: vi.fn(),
  star: vi.fn(),
  stars: { folder_ids: [], document_ids: [] } as {
    folder_ids: string[];
    document_ids: string[];
  },
  /** The page a form was opened over, where one was. */
  over: null as string | null,
  deleteFile: vi.fn(),
  deleteFolder: vi.fn(),
  rename: vi.fn(),
  move: vi.fn(),
  createFolder: vi.fn(),
  setLevels: vi.fn(),
  setFileAccess: vi.fn(),
  accessOptions: undefined as unknown,
  drive: undefined as unknown,
  sync: vi.fn(),
  connect: vi.fn(),
  reread: vi.fn(),
  /** Every file, where the page holds only some; how its reads stand. */
  files: undefined as ResourceDocumentRow[] | undefined,
  fileReads: undefined as "waiting" | "failed" | undefined,
  rereadFiles: vi.fn(),
  replaceFile: vi.fn(),
  permissions: [] as string[],
  enabledModules: {} as Record<string, boolean>,
  hold: null as string | null,
  chatOnly: false,
  /** `GET /v1/meetings`, and Activity's meetings with no minutes. */
  meetings: [] as MeetingSummary[],
  toWrite: [] as ActivityMinutesToWrite[],
  /** Backwork's files, for a member with it. */
  backwork: [] as unknown[],
  backworkReads: undefined as "waiting" | "failed" | undefined,
  minutesReads: "read" as "waiting" | "failed" | "read",
  startMinutes: vi.fn(),
  rereadMinutes: vi.fn(),
  /** The chapter's document types (#7900), and what Upload filed. */
  docTypes: [] as { id: string; name: string; sort_order: number }[],
  confirmUpload: vi.fn(),
}));

// Who has which view, and whether a paid write can be made: the shell's
// read and the chapter's plan, held here so each case says what it needs.
const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/chapter-gates")>()),
  useChatOnly: () => state.chatOnly,
  useMeetingsOn: () => true,
  useReadOnlyNotice: () =>
    state.chatOnly
      ? { title: "Read only", meta: "Northfield's plan ended October 31" }
      : null,
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@/lib/shell-cache/use-kept-copy", () => ({
  useKeepLastMeeting: () => state.keepLastMeeting,
}));
vi.mock("@repo/hooks/shell-look", async () => ({
  useShellLook: (await import("../shell/use-shell-access")).useShellAccess,
}));
vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: {
      permissions: state.permissions,
      enabledModules: state.enabledModules,
      chatOnly: state.chatOnly,
    },
    places: new Set(),
  }),
}));
vi.mock("../shell/read-only-row", () => ({
  ReadOnlyRow: () => (state.chatOnly ? "Read only" : null),
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({
    hold: state.hold,
    loading: false,
    chatOnly: state.chatOnly,
  }),
}));
// New minutes and the clean-up list have their own specs
// (`new-minutes.spec.tsx`, `backwork/backwork-cleanup.spec.tsx`): here,
// only which address opens them, and where Back goes.
vi.mock("./new-minutes", () => ({
  NewMinutesPane: ({ back }: { back: { to: string; onBack: () => void } }) => (
    <button type="button" onClick={back.onBack}>
      {`New minutes pane, back to ${back.to}`}
    </button>
  ),
}));
vi.mock("../shell/place-address", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../shell/place-address")>()),
  useOpenedOver: () => state.over,
}));
// Import a folder has its own spec (`folder-import.spec.tsx`): here, only
// which address opens it, for whom, and where Back goes.
vi.mock("./folder-import", () => ({
  FolderImportPane: ({ onBack }: { onBack: () => void }) => (
    <button type="button" onClick={onBack}>
      Import pane
    </button>
  ),
}));
// Access in Drive has its own spec (`drive-access.spec.tsx`): here, only
// which address opens the review, and for whom.
vi.mock("@repo/hooks/use-drive-access", () => ({
  useDriveAccessSwitch: () => ({ shown: false, askingForEditor: false }),
}));
vi.mock("./drive-access-review", () => ({
  DriveAccessReview: () => <p>The review</p>,
}));
vi.mock("./backwork/backwork-cleanup", () => ({
  BackworkCleanupPane: ({
    onBack,
    hold,
  }: {
    onBack: () => void;
    hold: string | null;
  }) => (
    <button type="button" onClick={onBack}>
      {`Clean-up pane${hold ? `, held: ${hold}` : ""}`}
    </button>
  ),
}));
vi.mock("./backwork/backwork-page", () => ({
  BackworkPage: ({
    classKey,
    inResources,
  }: {
    classKey: string | null;
    inResources: boolean;
  }) => (
    <p>{`Backwork's page, ${classKey ?? "every class"}${inResources ? "" : ", alone"}`}</p>
  ),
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
  useRereadFolders: () => state.reread,
}));
vi.mock("@repo/hooks/use-backwork", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-backwork")>()),
  ...(await import("@repo/hooks/resources-fixtures")).backworkMocks(state),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: state.replace }),
  useSearchParams: () => state.params,
  usePathname: () => "/documents",
}));

const mutation = (mutate: (...args: unknown[]) => void) => ({
  mutate,
  mutateAsync: vi.fn(async () => ({})),
  isPending: false,
});

vi.mock("@repo/hooks/document-file-upload", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/hooks/document-file-upload")
  >()),
  putDocumentFile: vi.fn(async () => "chapter-1/new.pdf"),
}));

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
    // Drive's Settings link reads who holds the chapter's config permissions.
    useMyPermissions: () => ({ data: { permissions: state.permissionList } }),
    ...minutesListMocks(state, (id) => MEMBER_NAMES[id] ?? null),
    useNow: () => NOW.getTime(),
    useNowDate: () => NOW,
    useResourcesData: () => state.data,
    useDocumentDownloadUrl: () => mutation(vi.fn()),
    useSetDocumentPin: () => mutation(state.pin),
    useSetDocumentStar: () => mutation(state.star),
    useDocumentStars: () => ({ data: state.stars }),
    useUpdateDocument: () => mutation(state.rename),
    useUpdateDocumentFolder: () => mutation(state.rename),
    useDeleteDocument: () => mutation(state.deleteFile),
    useDeleteDocumentFolder: () => mutation(state.deleteFolder),
    useRequestDocumentVersionUploadUrl: () => mutation(vi.fn()),
    useReplaceDocumentFile: () => ({
      ...mutation(vi.fn()),
      mutateAsync: state.replaceFile,
    }),
    useRequestDocumentUploadUrl: () => mutation(vi.fn()),
    useConfirmDocumentUpload: () => ({
      ...mutation(vi.fn()),
      mutateAsync: state.confirmUpload,
    }),
    useDocumentTypes: () => ({ data: state.docTypes }),
    useMoveDocuments: () => mutation(state.move),
    useCreateDocumentFolder: () => mutation(state.createFolder),
    useSetFolderLevels: () => mutation(state.setLevels),
    useSetDocumentAccess: () => mutation(state.setFileAccess),
    useDocumentAccessOptions: () => ({
      data: state.accessOptions,
      isSuccess: state.accessOptions !== undefined,
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    }),
    useGoogleDriveStatus: () => ({ data: state.drive }),
    useSyncGoogleDrive: () => mutation(state.sync),
    useConnectGoogleDrive: () => mutation(state.connect),
    useConnectPickedGoogleDrive: () => mutation(vi.fn()),
    useGoogleDriveLinkInfo: () => ({ data: { available: false } }),
    useAddGoogleDriveLink: () => mutation(vi.fn()),
    // Drive's settings over Resources (3C13): its own spec is Settings'.
    useDriveSettings: () => ({
      manages: true,
      rootFolder: null,
      status: { isPending: false, isError: false },
      available: true,
      connection:
        (state.drive as { connection?: unknown } | undefined)?.connection ??
        null,
      value: null,
      stateLine: "Synced today",
      disconnecting: false,
      disconnect: vi.fn(),
    }),
  };
});
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: false }),
}));

/** A library like R4Docs': Committees from Drive, a Frapp folder, Minutes. */
function officerLibrary() {
  const folders = [
    folderRow("Chapter files", {
      drive_folder_id: "d-root",
      who_can_see: ["tier:officers"],
    }),
    folderRow("Chapter files / Committees", {
      drive_folder_id: "d-committees",
      who_can_see: ["tier:officers"],
      my_level: "manage",
    }),
    folderRow("Chapter files / Committees / Stewardship", {
      drive_folder_id: "d-stewardship",
      who_can_see: ["tier:officers"],
      my_level: "manage",
    }),
    folderRow("House", { my_level: "manage", my_can_add: true }),
    folderRow("Minutes", { minutes_series_key: "root" }),
  ];
  const documents = [
    documentRow("F26 Stewardship Transactions", {
      folder: "Chapter files / Committees / Stewardship",
      uploaded_by: null,
      drive_file_id: "drive-f26",
      drive_url: "https://drive.google.com/file/d/f26/view",
      drive_modified_at: new Date(2026, 11, 7, 12).toISOString(),
      content_type: "application/vnd.ms-excel",
    }),
    ...houseLibraryDocuments(),
  ];
  return { folders, documents };
}

function resources({
  manages = true,
  uploads = true,
  readOnly,
  ...rows
}: {
  folders: ResourceFolderRow[];
  documents: ResourceDocumentRow[];
  manages?: boolean;
  uploads?: boolean;
  /** The chapter is chat only. */
  readOnly?: boolean;
  over?: Partial<ResourcesData>;
}): ResourcesData {
  return resourcesDataFixture({
    ...rows,
    viewer: { manages, uploads, readOnly },
  });
}

beforeEach(() => {
  resetResourceRowIds();
  state.files = undefined;
  state.fileReads = undefined;
  state.params = new URLSearchParams();
  state.push.mockReset();
  state.replace.mockReset();
  state.move.mockReset();
  state.createFolder.mockReset();
  state.setLevels.mockReset();
  state.accessOptions = undefined;
  state.drive = {
    available: true,
    service_account_email: "files@frapp.test",
    picker: null,
    connection: null,
  };
  said.toast.mockReset();
  state.sync.mockReset();
  state.connect.mockReset();
  state.replaceFile.mockReset();
  state.star.mockReset();
  state.stars = { folder_ids: [], document_ids: [] };
  state.rereadFiles.mockReset();
  state.reread.mockReset();
  state.reread.mockImplementation(async () => ({
    data: (state.data as ResourcesData | null)?.folderRows ?? undefined,
  }));
  state.pin.mockReset();
  state.deleteFile.mockReset();
  state.rename.mockReset();
  state.deleteFolder.mockReset();
  state.data = resources(officerLibrary());
  state.permissions = [];
  state.enabledModules = {};
  state.hold = null;
  state.chatOnly = false;
});

afterEach(cleanup);

beforeEach(() => {
  state.meetings = [];
  state.toWrite = [];
  state.backwork = [BACKWORK_MIDTERM];
  state.minutesReads = "read";
  state.backworkReads = undefined;
  state.startMinutes.mockReset();
});

/** What is under a heading. */
const section = (title: string) =>
  screen.getByRole("heading", { name: title }).closest("section")!;

const names = (list: HTMLElement[]) =>
  list.map((one) => one.getAttribute("aria-label"));

/** The names a device kept of `officerLibrary`, while the library is out. */
function keptLibrary(over: Partial<ResourcesData> = {}): ResourcesData {
  const { folders, documents } = stillDocuments(
    keptDocuments(officerLibrary())!,
  );
  return {
    ...resources(officerLibrary()),
    index: null,
    folderRows: null,
    loading: true,
    still: buildResourceIndex(folders, documents),
    viewer: {
      userId: "user-me",
      manages: true,
      uploads: true,
      still: true,
    },
    ...over,
  };
}

describe("Resources from the names this device kept", () => {
  const draw = (open = true, lastMeeting: number | undefined = 96) =>
    render(
      <GateOpenProvider value={open}>
        <KeptShellContextProvider
          value={
            { lastMeeting, stars: state.keptStars } as unknown as KeptShell
          }
        >
          <ResourcesPage />
        </KeptShellContextProvider>
      </GateOpenProvider>,
    );

  it("draws its first page while the library is out, access check or not", () => {
    for (const open of [true, false]) {
      state.data = keptLibrary();
      draw(open);
      expect(
        screen.getByRole("button", { name: /^Chapter bylaws/ }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: /^Committees/ }),
      ).toBeInTheDocument();
      cleanup();
    }
  });

  it("holds the last meeting's place at the height it had", () => {
    state.data = keptLibrary();
    draw();
    const held =
      section("Last meeting").querySelector<HTMLElement>("[style*=height]");
    expect(held).toHaveStyle({ height: "96px" });
  });

  it("opens nothing an address names until the access check passes", () => {
    state.data = keptLibrary();
    state.params = new URLSearchParams("folder=House");
    draw(false);
    expect(screen.queryByText("Chapter bylaws")).toBeNull();
    expect(screen.queryByRole("heading", { name: "House" })).toBeNull();
  });

  it("keeps the names up when the read fails, and says so with Try again", async () => {
    const retry = vi.fn();
    state.data = keptLibrary({
      loading: false,
      failed: true,
      unread: { error: { statusCode: 503 }, retrying: false, retry },
    });
    draw();
    expect(
      screen.getByRole("button", { name: /^Chapter bylaws/ }),
    ).toBeInTheDocument();
    await waitFor(() => expect(said.toast).toHaveBeenCalled());
    const [notice] = said.toast.mock.lastCall as [{ retry?: () => void }];
    notice.retry!();
    expect(retry).toHaveBeenCalledOnce();
  });

  it("draws them with no last meeting's height kept, once the read fails", () => {
    state.data = keptLibrary();
    render(
      <GateOpenProvider value>
        <ResourcesPage />
      </GateOpenProvider>,
    );
    expect(
      screen.queryByRole("button", { name: /^Chapter bylaws/ }),
    ).toBeNull();
    cleanup();
    state.data = keptLibrary({ stuck: true });
    render(
      <GateOpenProvider value>
        <ResourcesPage />
      </GateOpenProvider>,
    );
    expect(
      screen.getByRole("button", { name: /^Chapter bylaws/ }),
    ).toBeInTheDocument();
  });

  it("holds a row for a starred folder whose name wasn't kept", () => {
    state.stars = undefined as never;
    state.keptStars = { folder_ids: ["inside"], document_ids: [] };
    state.data = keptLibrary();
    draw();
    expect(section("Starred")).toBeInTheDocument();
  });

  it("has the plus beside Files from the first draw, by what the member held last time", () => {
    state.data = keptLibrary({
      viewer: {
        userId: "user-me",
        manages: false,
        uploads: false,
        still: true,
      },
      buttonsFor: {
        userId: "user-me",
        manages: false,
        uploads: true,
        still: true,
      },
    });
    draw();
    expect(
      screen.getByRole("button", { name: RESOURCES_WORDS.addFiles }),
    ).toBeInTheDocument();
  });

  it("searches only once the library is here, or says it isn't coming", async () => {
    state.data = keptLibrary();
    draw();
    await userEvent.type(
      screen.getByPlaceholderText(RESOURCES_WORDS.search),
      "bylaws",
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: /^Chapter bylaws/ }),
      ).toBeNull(),
    );
    expect(screen.getByPlaceholderText(RESOURCES_WORDS.search)).toHaveValue(
      "bylaws",
    );
    cleanup();
    const retry = vi.fn();
    state.data = keptLibrary({
      failed: true,
      retry,
      error: { statusCode: 503 },
      unread: { error: { statusCode: 503 }, retrying: false, retry },
    });
    draw();
    const field = screen.getByPlaceholderText(RESOURCES_WORDS.search);
    await userEvent.clear(field);
    await userEvent.type(field, "bylaws");
    expect(await screen.findByText(RESOURCES_WORDS.cantLoad)).toBeVisible();
  });

  it("shows an open folder's bars, never its kept names", () => {
    state.data = keptLibrary();
    state.params = new URLSearchParams("folder=House");
    draw();
    expect(screen.queryByText("Chapter bylaws")).toBeNull();
  });
});

describe("Resources' own page", () => {
  it("opens on the last meeting, the classes and the files, pinned first then each folder", () => {
    state.permissions = ["backwork:upload"];
    render(<ResourcesPage />);
    expect(
      screen.getAllByRole("heading").map((heading) => heading.textContent),
    ).toEqual([
      "Resources",
      "Last meeting",
      "Backwork",
      "Files",
      "Committees1Officers",
      "House2",
    ]);
    const files = within(section("Files"));
    // The pinned file says so, and isn't listed again under its folder.
    expect(names(files.getAllByRole("button", { name: /^Chapter/ }))).toEqual([
      "Chapter bylaws, PDF, House, November 1, Pinned",
    ]);
    expect(screen.getAllByText("Chapter bylaws")).toHaveLength(1);
    // A folder not everyone sees says who does, beside the lock.
    const committees = screen.getByRole("link", { name: /^Committees/ });
    expect(committees).toHaveTextContent("Officers");
    expect(committees.querySelector("[data-symbol=lock]")).not.toBeNull();
    // One everyone can see has the open mark alone, and says so aloud.
    const house = screen.getByRole("link", {
      name: "House, 2 files · Everyone in the chapter",
    });
    expect(house.querySelector("[data-symbol=everyone]")).not.toBeNull();
    expect(house).not.toHaveTextContent("Everyone");
  });

  it("goes to all the meetings, all the classes, one class and a folder, each its own page", () => {
    state.permissions = ["backwork:upload"];
    render(<ResourcesPage />);
    for (const [name, href] of [
      ["All meetings", "/documents?folder=Minutes"],
      ["All classes", "/documents?view=backwork"],
      [
        "MATH 1010, Mathematics, 1 file",
        "/documents?view=backwork&class=MATH%201010",
      ],
      // By name, so an older link lands here too.
      [/^House/, "/documents?folder=House"],
    ] as const) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
    }
  });

  it("opens a folder's menu from the ⋯ beside its name (#7900)", async () => {
    render(<ResourcesPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "More for House" }),
    );
    expect(
      screen.getByRole("menuitem", { name: "Pin for the chapter" }),
    ).toBeInTheDocument();
  });

  it("lists the Minutes folder with the others while no meeting leads to it", () => {
    const { folders, documents } = officerLibrary();
    state.data = resources({
      folders,
      documents: [
        ...documents.filter((row) => row.folder !== "Minutes"),
        documentRow("Fall minutes.pdf", { folder: "Minutes" }),
      ],
    });
    render(<ResourcesPage />);
    expect(screen.queryByRole("heading", { name: "Last meeting" })).toBeNull();
    expect(screen.getByRole("link", { name: /^Minutes/ })).toHaveAttribute(
      "href",
      "/documents?folder=Minutes",
    );
  });

  it("shows starred minutes when they are all the library holds", () => {
    const { folders, documents } = officerLibrary();
    const minutes = documents.filter((row) => row.folder === "Minutes");
    state.data = resources({
      folders: folders.filter((row) => row.name === "Minutes"),
      documents: minutes,
    });
    state.stars = { folder_ids: [], document_ids: [minutes[0]!.id] };
    render(<ResourcesPage />);
    expect(section("Starred")).toHaveTextContent(minutes[0]!.title);
  });

  it("holds the classes' shape while Backwork reads, and says when it didn't load", () => {
    state.permissions = ["backwork:upload"];
    state.backworkReads = "waiting";
    render(<ResourcesPage />);
    const reading = section("Backwork");
    expect(reading).not.toHaveTextContent("MATH 1010");
    expect(reading.querySelector("[aria-busy], [aria-hidden]")).not.toBeNull();
    cleanup();
    state.backworkReads = "failed";
    render(<ResourcesPage />);
    expect(section("Backwork")).toHaveTextContent(BACKWORK_WORDS.cantLoad);
    expect(section("Files")).toBeInTheDocument();
  });

  it("reads Backwork wherever the page is drawn, `type=minutes` with no Minutes folder too", () => {
    state.permissions = ["backwork:upload"];
    const { folders, documents } = officerLibrary();
    state.data = resources({
      folders: folders.filter((row) => row.name !== "Minutes"),
      documents: documents.filter((row) => row.folder !== "Minutes"),
    });
    state.params = new URLSearchParams("type=minutes");
    render(<ResourcesPage />);
    expect(
      screen.getByRole("link", { name: /^MATH 1010/ }),
    ).toBeInTheDocument();
  });

  it("draws no Backwork, nor reads it, for a member without it", () => {
    render(<ResourcesPage />);
    expect(screen.queryByRole("heading", { name: "Backwork" })).toBeNull();
    expect(screen.queryByRole("link", { name: "All classes" })).toBeNull();
  });

  it("adds to each kind from the plus beside its heading, and has no Upload on top", async () => {
    state.permissions = ["backwork:upload", "meetings:record"];
    render(<ResourcesPage />);
    expect(screen.queryByRole("button", { name: "Upload" })).toBeNull();
    await userEvent.click(
      within(section("Backwork")).getByRole("button", {
        name: "Add to Backwork",
      }),
    );
    expect(state.push).toHaveBeenLastCalledWith("/backwork/upload");
    await userEvent.click(
      within(section("Last meeting")).getByRole("button", {
        name: "New minutes",
      }),
    );
    expect(state.push).toHaveBeenLastCalledWith(
      "/documents?type=minutes&new=minutes",
    );
    await userEvent.click(
      within(section("Files")).getByRole("button", { name: "Add files" }),
    );
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Upload files", "New folder"]);
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Upload files" }),
    );
    expect(state.push).toHaveBeenLastCalledWith("/documents?panel=upload");
  });

  it("shows a draft as the last meeting of a library with no minutes, and says when it can't tell", async () => {
    state.data = resources({ folders: [folderRow("House")], documents: [] });
    state.permissions = ["meetings:record"];
    state.meetings = r7FindMeetings().filter(
      ({ status }) => status === "draft",
    );
    const { rerender } = render(<ResourcesPage />);
    const last = () => within(section("Last meeting"));
    expect(
      last().getByRole("link", { name: /^Cabinet Meeting/ }),
    ).toBeInTheDocument();
    state.meetings = [];
    state.minutesReads = "failed";
    rerender(<ResourcesPage />);
    expect(last().queryByText(EMPTY_PLACES.minutes.line)).toBeNull();
    expect(last().getByText("Minutes didn't load")).toBeInTheDocument();
    await userEvent.click(last().getByRole("button", { name: "Try again" }));
    expect(state.rereadMinutes).toHaveBeenCalled();
    state.minutesReads = "read";
    rerender(<ResourcesPage />);
    expect(last().getByText(EMPTY_PLACES.minutes.line)).toBeInTheDocument();
  });

  it("uploads from the plus at one press for who only uploads, and shows a member none", async () => {
    state.data = resources({ ...officerLibrary(), manages: false });
    render(<ResourcesPage />);
    await userEvent.click(
      within(section("Files")).getByRole("button", { name: "Add files" }),
    );
    expect(state.push).toHaveBeenLastCalledWith("/documents?panel=upload");
    cleanup();
    state.data = resources({
      ...officerLibrary(),
      manages: false,
      uploads: false,
    });
    render(<ResourcesPage />);
    expect(screen.queryByRole("button", { name: "Add files" })).toBeNull();
  });

  it("opens on Read only, with nothing to add, while the chapter is chat only (#8877)", () => {
    state.permissions = ["backwork:upload", "meetings:record"];
    state.chatOnly = true;
    state.data = resources({ ...officerLibrary(), readOnly: true });
    render(<ResourcesPage />);
    expect(screen.getByText("Read only")).toBeInTheDocument();
    for (const name of ["Add files", "Add to Backwork", "New minutes"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
  });
});

describe("inside a folder (R4Folder, R4Inside)", () => {
  it("draws the path as links, who sees it once, and its folders then files", async () => {
    state.params = new URLSearchParams("folder=folder-2");
    render(<ResourcesPage />);
    const path = screen.getByRole("navigation", { name: "Resources" });
    expect(path).toHaveTextContent("Resources/Committees");
    const who = screen.getByText("Officers");
    expect(
      who.parentElement!.querySelector("[data-symbol=lock]"),
    ).not.toBeNull();
    expect(
      screen.getByPlaceholderText("Search in Committees"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Stewardship/ })).toHaveAttribute(
      "href",
      "/documents?folder=Chapter%20files%20%2F%20Committees%20%2F%20Stewardship",
    );
    expect(
      within(path).getByRole("link", { name: "Resources" }),
    ).toHaveAttribute("href", "/documents");
  });

  // A Drive folder can sit many levels down. Cut off at the line's end, the
  // path lost the one name that says where you are.
  it("wraps a long path, each divider with the step before it and the folder's own name last", () => {
    state.params = new URLSearchParams(
      "folder=Chapter files / Committees / Stewardship",
    );
    render(<ResourcesPage />);
    const path = within(screen.getByRole("navigation", { name: "Resources" }));
    expect(path.getByRole("list")).toHaveClass("fr:flex-wrap");
    expect(
      path.getAllByRole("listitem").map((step) => step.textContent),
    ).toEqual(["Resources/", "Committees/", "Stewardship"]);
    expect(path.getByText("Stewardship")).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("opens an old link that names the folder in full", () => {
    state.params = new URLSearchParams("folder=House");
    render(<ResourcesPage />);
    expect(
      screen.getByRole("button", { name: "Rush budget, PDF, October 2025" }),
    ).toBeInTheDocument();
  });

  it("says so when the folder isn't there, with the way back", async () => {
    state.params = new URLSearchParams("folder=folder-gone");
    render(<ResourcesPage />);
    expect(
      screen.getByText("This folder isn't here, or you can't see it"),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Back to Resources" }),
    );
    expect(state.push).toHaveBeenCalledWith("/documents");
  });
});

describe("a folder the page holds only some files of (#7680)", () => {
  beforeEach(() => {
    const { folders, documents } = officerLibrary();
    const more = Array.from({ length: 3 }, (_, row) =>
      documentRow(`Chore chart ${row + 1}`, { folder: "House" }),
    );
    state.files = [...documents, ...more];
    state.data = resources({
      folders: folders.map((row) =>
        row.name === "House"
          ? { ...row, files: 5, changed_at: "2026-11-20T10:00:00Z" }
          : row,
      ),
      documents,
    });
  });

  it("says how many it holds on the way in, and lists them once inside", () => {
    const { unmount } = render(<ResourcesPage />);
    expect(
      screen.getByRole("link", { name: /^House, 5 files/ }),
    ).toBeInTheDocument();
    unmount();
    state.params = new URLSearchParams("folder=House");
    render(<ResourcesPage />);
    expect(screen.getByText("Chore chart 3")).toBeInTheDocument();
    expect(screen.getByText("Chapter bylaws")).toBeInTheDocument();
  });

  it("holds a bar for each file while they load, its name and search in place", () => {
    state.fileReads = "waiting";
    state.params = new URLSearchParams("folder=House");
    render(<ResourcesPage />);
    const bars = screen.getByRole("status", { name: RESOURCES_WORDS.loading });
    expect(
      within(bars).getAllByRole("listitem", { hidden: true }),
    ).toHaveLength(5);
    expect(screen.getByPlaceholderText("Search in House")).toBeInTheDocument();
    expect(screen.queryByText("Chapter bylaws")).toBeNull();
  });

  it("says its files didn't load, never that it is empty", async () => {
    state.fileReads = "failed";
    state.params = new URLSearchParams("folder=House");
    render(<ResourcesPage />);
    expect(screen.getByText(RESOURCES_WORDS.cantLoadFiles)).toBeInTheDocument();
    expect(screen.queryByText(EMPTY_PLACES.folder.line)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.rereadFiles).toHaveBeenCalledOnce();
  });

  it("searches every file, and never says nothing matches while they load", async () => {
    render(<ResourcesPage />);
    await userEvent.type(screen.getByPlaceholderText("Search"), "chore");
    expect(await screen.findByText("Chore chart 2")).toBeInTheDocument();
    cleanup();

    state.fileReads = "waiting";
    render(<ResourcesPage />);
    const field = screen.getByPlaceholderText("Search");
    await userEvent.clear(field);
    await userEvent.type(field, "chore");
    expect(
      await screen.findByRole("status", { name: RESOURCES_WORDS.loading }),
    ).toBeInTheDocument();
  });

  it("says a search's files didn't load", async () => {
    state.fileReads = "failed";
    render(<ResourcesPage />);
    await userEvent.type(screen.getByPlaceholderText("Search"), "chore");
    expect(
      await screen.findByText(RESOURCES_WORDS.cantLoadFiles),
    ).toBeInTheDocument();
  });

  it("offers Select only once every file is here, and never ticks some of them", async () => {
    state.data = {
      ...(state.data as ResourcesData),
      viewer: { ...(state.data as ResourcesData).viewer, manages: true },
    };
    state.params = new URLSearchParams("folder=House");
    const more = async () => {
      await userEvent.click(
        screen.getAllByRole("button", { name: "More for House" })[0]!,
      );
      return screen.queryByRole("menuitem", { name: RESOURCES_WORDS.select });
    };
    state.fileReads = "waiting";
    render(<ResourcesPage />);
    expect(await more()).toBeNull();
    cleanup();
    state.fileReads = undefined;
    render(<ResourcesPage />);
    expect(await more()).not.toBeNull();
  });

  it("says who can see a file didn't load, where its read failed", async () => {
    state.fileReads = "failed";
    state.params = new URLSearchParams("access=d-elsewhere");
    render(<ResourcesPage />);
    expect(screen.getByText(ACCESS_WORDS.cantLoad)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.rereadFiles).toHaveBeenCalledOnce();
  });
});

describe("a member's view", () => {
  it("lists only the Minutes they can see, and offers nothing to add", () => {
    const { folders, documents } = officerLibrary();
    state.data = resources({
      folders: folders.filter((row) => row.name === "Minutes"),
      documents: documents.filter((row) => row.folder === "Minutes"),
      manages: false,
      uploads: false,
    });
    render(<ResourcesPage />);
    expect(section("Last meeting")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^Files/ })).toBeNull();
    expect(screen.queryByText(EMPTY_PLACES.documents.line)).toBeNull();
  });
});

describe("Backwork, inside Resources", () => {
  it("opens from its address, and one class from its own", () => {
    state.permissions = ["backwork:upload"];
    state.params = new URLSearchParams("view=backwork");
    render(<ResourcesPage />);
    expect(
      screen.getByText("Backwork's page, every class"),
    ).toBeInTheDocument();
    cleanup();
    state.params = new URLSearchParams("view=backwork&class=MATH 1010");
    render(<ResourcesPage />);
    expect(screen.getByText("Backwork's page, MATH 1010")).toBeInTheDocument();
  });

  it("keeps Resources for a member the address names Backwork to who can't browse it", () => {
    state.params = new URLSearchParams("view=backwork");
    render(<ResourcesPage />);
    expect(screen.queryByText(/Backwork's page/)).toBeNull();
    expect(section("Files")).toBeInTheDocument();
  });

  it("opens on Backwork alone when documents and minutes are off", () => {
    state.permissions = ["backwork:admin"];
    state.enabledModules = { documents: false, meetings: false };
    render(<ResourcesPage />);
    expect(
      screen.getByText("Backwork's page, every class, alone"),
    ).toBeInTheDocument();
  });

  it("draws the clean-up list from `view=backwork&panel=cleanup`, and Back to Backwork", async () => {
    state.permissions = ["backwork:admin"];
    state.hold = "Read only";
    state.params = new URLSearchParams("view=backwork&panel=cleanup");
    render(<ResourcesPage />);
    await userEvent.click(
      screen.getByRole("button", {
        name: "Clean-up pane, held: Read only",
      }),
    );
    expect(state.push).toHaveBeenCalledWith("/documents?view=backwork");
  });

  it("keeps the clean-up list from a member who isn't a backwork admin", () => {
    state.permissions = ["backwork:upload"];
    state.params = new URLSearchParams("view=backwork&panel=cleanup");
    render(<ResourcesPage />);
    expect(screen.queryByText(/Clean-up pane/)).toBeNull();
    expect(screen.getByText(/Backwork's page/)).toBeInTheDocument();
  });

  it("never reads `panel=cleanup` as Upload, nor `panel=upload` as the clean-up list", () => {
    state.permissions = ["backwork:admin", "chapter_docs:upload"];
    state.params = new URLSearchParams("panel=cleanup");
    const view = render(<ResourcesPage />);
    expect(screen.queryByText(/Clean-up pane/)).toBeNull();
    expect(section("Files")).toBeInTheDocument();
    view.unmount();
    state.params = new URLSearchParams("view=backwork&panel=upload");
    render(<ResourcesPage />);
    expect(screen.queryByText(/Clean-up pane/)).toBeNull();
    expect(screen.getByText(/Backwork's page/)).toBeInTheDocument();
  });
});

describe("day one (R4Empty, R4Phones3)", () => {
  it("offers an officer Upload and Google Drive", () => {
    state.data = resources({ folders: [], documents: [] });
    render(<ResourcesPage />);
    expect(screen.getByText(EMPTY_PLACES.documents.line)).toBeInTheDocument();
    for (const name of ["Connect Google Drive", "Add files"]) {
      expect(screen.getAllByRole("button", { name })).toHaveLength(1);
    }
  });

  it("offers a member nothing", () => {
    state.data = resources({
      folders: [],
      documents: [],
      manages: false,
      uploads: false,
    });
    render(<ResourcesPage />);
    expect(screen.getByText(EMPTY_PLACES.documents.line)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Connect Google Drive" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "New folder" })).toBeNull();
  });
});

describe("loading and error", () => {
  it("draws the rows' shape while the library loads", () => {
    state.data = { ...resources(officerLibrary()), index: null, loading: true };
    render(<ResourcesPage />);
    expect(
      screen.getByRole("status", { name: "Loading Resources" }),
    ).toBeInTheDocument();
  });

  it("says it didn't load, with Try again", async () => {
    const retry = vi.fn();
    state.data = {
      ...resources(officerLibrary()),
      index: null,
      failed: true,
      error: undefined,
      retry,
    };
    render(<ResourcesPage />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Resources didn't load",
    );
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalled();
  });

  it("still leads to Backwork while the documents didn't load", () => {
    state.permissions = ["backwork:upload"];
    state.data = resourcesDataFixture({
      ...officerLibrary(),
      viewer: { manages: true, uploads: true },
      over: { index: null, failed: true },
    });
    render(<ResourcesPage />);
    expect(
      screen.getByRole("link", { name: "All classes" }),
    ).toBeInTheDocument();
  });
});

describe("search (R4Search)", () => {
  it("finds files, meetings and backwork at once, each under its own word", async () => {
    state.permissions = ["backwork:upload"];
    render(<ResourcesPage />);
    const field = screen.getByPlaceholderText("Search");
    await userEvent.type(field, "budget");
    expect(
      await screen.findByRole("button", {
        name: "Rush budget, PDF, House, October 2025",
      }),
    ).toBeInTheDocument();
    expect(section("Files")).toHaveTextContent(/^Files1/);
    expect(screen.queryByRole("heading", { name: /^Backwork/ })).toBeNull();
    await userEvent.clear(field);
    await userEvent.type(field, "midterm");
    expect(await screen.findByText("Midterm 2")).toBeInTheDocument();
    expect(section("Backwork")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^Files/ })).toBeNull();
  });

  it("says when Backwork didn't load, never that nothing matches", async () => {
    state.permissions = ["backwork:upload"];
    state.backworkReads = "failed";
    render(<ResourcesPage />);
    await userEvent.type(screen.getByPlaceholderText("Search"), "midterm");
    expect(
      await screen.findByText(BACKWORK_WORDS.cantLoad),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Nothing for/)).toBeNull();
  });

  it("looks only inside the place it was typed in", async () => {
    state.params = new URLSearchParams("folder=folder-2");
    render(<ResourcesPage />);
    await userEvent.type(
      screen.getByPlaceholderText("Search in Committees"),
      "budget",
    );
    expect(await screen.findByText('Nothing for "budget"')).toBeInTheDocument();
  });
});

describe("the one menu (R4Menus)", () => {
  it("opens the same rows on right click as on the row's More", () => {
    state.params = new URLSearchParams("folder=folder-3");
    render(<ResourcesPage />);
    fireEvent.contextMenu(
      screen.getByRole("button", { name: /^F26 Stewardship Transactions/ }),
    );
    // A Drive copy at Can manage: no Rename, Move or Delete (Drive owns
    // it), so Rename in Google Drive in Rename's place, and the member's own
    // Star beside the chapter's pin (#7900).
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual([
      "Open",
      "Open in Google Drive",
      "Download",
      "Copy link",
      "Send in chat",
      "Details",
      "Rename in Google Drive",
      "Star",
      "Pin for the chapter",
      "Permissions",
    ]);
    // Only a row that leaves Frapp ends in the arrow that says so.
    expect(
      screen
        .getAllByRole("menuitem")
        .filter((item) => item.querySelector(".ui-menu-row-end"))
        .map((item) => item.textContent),
    ).toEqual(["Open in Google Drive", "Rename in Google Drive"]);
  });

  it("stars a file for the member, and offers Unstar once starred (#7900)", async () => {
    state.params = new URLSearchParams("folder=folder-4");
    render(<ResourcesPage />);
    fireEvent.contextMenu(screen.getByRole("button", { name: /^Rush budget/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Star" }));
    expect(state.star).toHaveBeenCalledWith(
      { target: { kind: "document", id: "doc-8" }, starred: true },
      expect.anything(),
    );
  });

  it("offers Unstar on a starred folder", () => {
    state.stars = { folder_ids: ["folder-4"], document_ids: [] };
    render(<ResourcesPage />);
    // Under Starred, and again over its own files.
    const rows = screen.getAllByRole("link", { name: /^House/ });
    expect(rows).toHaveLength(2);
    fireEvent.contextMenu(rows[0]!);
    const items = screen
      .getAllByRole("menuitem")
      .map((item) => item.textContent);
    expect(items).toContain("Unstar");
    expect(items).not.toContain("Star");
  });

  it("asks before deleting a file", async () => {
    state.params = new URLSearchParams("folder=folder-4");
    render(<ResourcesPage />);
    fireEvent.contextMenu(screen.getByRole("button", { name: /^Rush budget/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    const dialog = screen.getByRole("dialog", { name: "Delete Rush budget?" });
    expect(state.deleteFile).not.toHaveBeenCalled();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete" }),
    );
    expect(state.deleteFile).toHaveBeenCalledWith("doc-8", expect.anything());
  });

  it("pins a file for the chapter", async () => {
    state.params = new URLSearchParams("folder=folder-4");
    render(<ResourcesPage />);
    fireEvent.contextMenu(screen.getByRole("button", { name: /^Rush budget/ }));
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Pin for the chapter" }),
    );
    expect(state.pin).toHaveBeenCalledWith(
      { target: { kind: "document", id: "doc-8" }, pinned: true },
      expect.anything(),
    );
  });

  it("renames a Frapp folder by its own name, keeping the path", async () => {
    render(<ResourcesPage />);
    fireEvent.contextMenu(screen.getByRole("link", { name: /^House/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    const field = screen.getByRole("textbox", { name: "Name" });
    await userEvent.clear(field);
    await userEvent.type(field, "Chapter house{Enter}");
    expect(state.rename).toHaveBeenCalledWith(
      { id: "folder-4", name: "Chapter house" },
      expect.anything(),
    );
  });

  it("renames a folder inside another by its own name, keeping the path", async () => {
    const { folders, documents } = officerLibrary();
    folders.push(folderRow("House / Kitchen", { my_level: "manage" }));
    state.data = resources({ folders, documents });
    state.params = new URLSearchParams("folder=House");
    render(<ResourcesPage />);
    fireEvent.contextMenu(screen.getByRole("link", { name: /^Kitchen/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    const field = screen.getByRole("textbox", { name: "Name" });
    await userEvent.clear(field);
    await userEvent.type(field, "Pantry{Enter}");
    expect(state.rename).toHaveBeenCalledWith(
      expect.objectContaining({ name: "House / Pantry" }),
      expect.anything(),
    );
  });

  it("stays put after deleting a folder it isn't standing in", async () => {
    state.deleteFolder.mockImplementation((_id, options) =>
      (options as { onSuccess: () => void }).onSuccess(),
    );
    render(<ResourcesPage />);
    fireEvent.contextMenu(screen.getByRole("link", { name: /^House/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Delete",
      }),
    );
    expect(state.deleteFolder).toHaveBeenCalledWith(
      "folder-4",
      expect.anything(),
    );
    expect(state.replace).not.toHaveBeenCalled();
  });

  it("steps out of the folder it stands in when that folder is deleted", async () => {
    state.deleteFolder.mockImplementation((_id, options) =>
      (options as { onSuccess: () => void }).onSuccess(),
    );
    state.params = new URLSearchParams("folder=House");
    render(<ResourcesPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "More for House" }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Delete",
      }),
    );
    expect(state.replace).toHaveBeenCalledWith("/documents");
  });

  it("opens a file in the new viewer at its own address (3C7)", async () => {
    state.params = new URLSearchParams("folder=House");
    render(<ResourcesPage />);
    await userEvent.click(screen.getByRole("button", { name: /^Rush budget/ }));
    expect(state.push).toHaveBeenCalledWith("/documents?document=doc-8");
  });

  it("opens Permissions over the place, and Move as a folder list", async () => {
    state.params = new URLSearchParams("folder=House");
    render(<ResourcesPage />);
    fireEvent.contextMenu(screen.getByRole("button", { name: /^Rush budget/ }));
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Permissions" }),
    );
    expect(state.push).toHaveBeenCalledWith(
      "/documents?folder=House&access=doc-8",
    );
    fireEvent.contextMenu(screen.getByRole("button", { name: /^Rush budget/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Move" }));
    const dialog = screen.getByRole("dialog", { name: "Move to folder" });
    // Where it is already isn't offered; the top is, with what it does.
    expect(within(dialog).queryByRole("button", { name: "House" })).toBeNull();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Top of Resources" }),
    );
    expect(state.move).toHaveBeenCalledWith(
      { document_ids: ["doc-8"], folder: null },
      expect.anything(),
    );
  });

  it("shows a refused move in the API's words", async () => {
    state.move.mockImplementation((_body, { onError }) =>
      onError({
        statusCode: 409,
        message: "This file is a copy from Google Drive.",
      }),
    );
    state.params = new URLSearchParams("folder=House");
    render(<ResourcesPage />);
    fireEvent.contextMenu(screen.getByRole("button", { name: /^Rush budget/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Move" }));
    await userEvent.click(
      screen.getByRole("button", { name: "Top of Resources" }),
    );
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: "Couldn't move it. This file is a copy from Google Drive.",
      }),
    );
  });

  it("makes a folder inside one, named under it", async () => {
    state.params = new URLSearchParams("folder=House");
    render(<ResourcesPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "More for House" }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "New folder" }));
    const dialog = screen.getByRole("dialog", { name: "New folder in House" });
    await userEvent.type(within(dialog).getByRole("textbox"), "Flyers");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "New folder" }),
    );
    expect(state.createFolder).toHaveBeenCalledWith(
      { name: "Flyers", inside_folder_id: expect.any(String) },
      expect.anything(),
    );
  });

  it("opens an inner folder once made, not its lists (#7891)", async () => {
    state.createFolder.mockImplementation((_body, { onSuccess }) =>
      onSuccess(
        folderRow("House / Flyers", { id: "f-flyers", my_level: "manage" }),
      ),
    );
    state.params = new URLSearchParams("folder=House");
    render(<ResourcesPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "More for House" }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "New folder" }));
    const dialog = screen.getByRole("dialog", { name: "New folder in House" });
    await userEvent.type(within(dialog).getByRole("textbox"), "Flyers");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "New folder" }),
    );
    expect(state.push).toHaveBeenCalledWith(
      "/documents?folder=House%20%2F%20Flyers",
    );
  });

  it("opens Permissions on a top-level folder its maker manages (#7891)", async () => {
    state.createFolder.mockImplementation((_body, { onSuccess }) =>
      onSuccess(folderRow("Rush", { id: "f-rush", my_level: "manage" })),
    );
    render(<ResourcesPage />);
    await userEvent.click(screen.getByRole("button", { name: "Add files" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "New folder" }));
    const dialog = screen.getByRole("dialog");
    await userEvent.type(within(dialog).getByRole("textbox"), "Rush");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "New folder" }),
    );
    expect(state.createFolder).toHaveBeenCalledWith(
      { name: "Rush" },
      expect.anything(),
    );
    expect(state.push).toHaveBeenCalledWith(
      "/documents?folder=Rush&access=f-rush",
    );
  });

  it("waits for the folders' re-read before the new folder's access, never No such folder (#7891)", async () => {
    // New folder pushes the access address at once; until the folders'
    // re-read lands, the list doesn't hold Rush yet.
    state.params = new URLSearchParams("folder=Rush&access=f-rush");
    state.data = { ...(state.data as ResourcesData), retrying: true };
    const { rerender } = render(<ResourcesPage />);
    expect(
      screen.getByRole("status", { name: ACCESS_WORDS.loading }),
    ).toBeInTheDocument();
    expect(screen.queryByText(RESOURCES_WORDS.noSuchFolder)).toBeNull();
    // Once read, a folder that still isn't there says so.
    state.data = { ...(state.data as ResourcesData), retrying: false };
    rerender(<ResourcesPage />);
    expect(screen.getByText(RESOURCES_WORDS.noSuchFolder)).toBeInTheDocument();
  });

  it("just opens a top-level folder its maker can't manage", async () => {
    state.createFolder.mockImplementation((_body, { onSuccess }) =>
      onSuccess(folderRow("Rush", { id: "f-rush", my_level: "edit" })),
    );
    render(<ResourcesPage />);
    await userEvent.click(screen.getByRole("button", { name: "Add files" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "New folder" }));
    const dialog = screen.getByRole("dialog");
    await userEvent.type(within(dialog).getByRole("textbox"), "Rush");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "New folder" }),
    );
    expect(state.push).toHaveBeenCalledWith("/documents?folder=Rush");
  });

  it("opens Upload here over the folder", async () => {
    state.params = new URLSearchParams("folder=House");
    render(<ResourcesPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "More for House" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Upload here" }),
    );
    expect(state.push).toHaveBeenCalledWith(
      "/documents?folder=House&panel=upload",
    );
  });

  it("moves several selected files at once", async () => {
    state.params = new URLSearchParams("folder=House");
    render(<ResourcesPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "More for House" }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "Select" }));
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Select Chapter bylaws" }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Select Rush budget" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Move 2 files" }));
    await userEvent.click(
      within(screen.getByRole("dialog", { name: "Move 2 files" })).getByRole(
        "button",
        {
          name: "Top of Resources",
        },
      ),
    );
    expect(state.move).toHaveBeenCalledWith(
      { document_ids: ["doc-7", "doc-8"], folder: null },
      expect.anything(),
    );
  });
});

describe("Back from a form a plus on Resources' own page opened", () => {
  afterEach(() => {
    state.over = null;
  });

  it.each([
    ["Upload to a folder", "folder=House&panel=upload", "Back to Resources"],
    [
      "a folder's Permissions",
      "folder=House&access=folder-4",
      "Back to Resources",
    ],
    [
      "New minutes",
      "type=minutes&new=minutes",
      "New minutes pane, back to Resources",
    ],
  ])("is Resources, for %s", async (_form, address, back) => {
    state.permissions = ["meetings:record"];
    state.over = "/documents";
    state.params = new URLSearchParams(address);
    render(<ResourcesPage />);
    await userEvent.click(screen.getByRole("button", { name: back }));
    expect(state.replace).toHaveBeenCalledWith("/documents");
    expect(state.push).not.toHaveBeenCalled();
  });

  it("is the folder, for one opened in it", async () => {
    state.over = "/documents?folder=House";
    state.params = new URLSearchParams("folder=House&panel=upload");
    render(<ResourcesPage />);
    await userEvent.click(screen.getByRole("button", { name: /^Back/ }));
    expect(state.push).toHaveBeenCalledWith("/documents?folder=House");
  });
});

describe("Upload (3C6)", () => {
  it("opens for a member who can edit a folder without Upload documents", () => {
    const library = officerLibrary();
    state.data = resources({ ...library, manages: false, uploads: false });
    state.params = new URLSearchParams("folder=House&panel=upload");
    render(<ResourcesPage />);
    expect(
      screen.getByRole("heading", { name: "Upload to House" }),
    ).toBeInTheDocument();
  });

  it("puts a new version in the file's place", async () => {
    state.replaceFile.mockResolvedValue({});
    state.params = new URLSearchParams("folder=House");
    render(<ResourcesPage />);
    fireEvent.contextMenu(screen.getByRole("button", { name: /^Rush budget/ }));
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Upload a new version" }),
    );
    const input = document.querySelector(
      "input[type=file][aria-hidden=true]",
    ) as HTMLInputElement;
    await userEvent.upload(
      input,
      new File(["%PDF"], "Budget v2.pdf", { type: "application/pdf" }),
    );
    expect(state.replaceFile).toHaveBeenCalledWith(
      expect.objectContaining({ id: "doc-8", content_type: "application/pdf" }),
    );
  });

  it("lists a row per file in the folder it was opened over", async () => {
    state.data = resources(officerLibrary());
    state.params = new URLSearchParams("folder=House&panel=upload");
    render(<ResourcesPage />);
    expect(
      screen.getByRole("heading", { name: "Upload to House" }),
    ).toBeInTheDocument();
    // It counts no file before one is added (#9014).
    expect(screen.getByRole("button", { name: "Upload" })).toBeInTheDocument();
    const input = document.querySelector(
      "input[type=file]",
    ) as HTMLInputElement;
    const file = new File(["%PDF"], "Bylaws.pdf", { type: "application/pdf" });
    const svg = new File(["<svg/>"], "Old.svg", { type: "image/svg+xml" });
    // The picker offers only what Documents takes; a file dropped past it
    // is still checked before anything is sent.
    expect(input.accept).toContain(".pdf");
    await userEvent.setup({ applyAccept: false }).upload(input, [file, svg]);
    expect(screen.getByText("Bylaws.pdf")).toBeInTheDocument();
    // The type check refuses before anything is sent, in its own words.
    expect(
      screen.getByText(/That file type is not allowed/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Upload 1 file" }),
    ).toBeInTheDocument();
  });
});

describe("Upload's Type and Import a folder (#7900)", () => {
  beforeEach(() => {
    state.data = resources(officerLibrary());
    state.docTypes = [
      { id: "t1", name: "Bylaws", sort_order: 0 },
      { id: "t2", name: "Budget", sort_order: 1 },
    ];
    state.confirmUpload.mockReset().mockResolvedValue({});
  });

  it("files every file under the type picked", async () => {
    state.params = new URLSearchParams("folder=House&panel=upload");
    render(<ResourcesPage />);
    await userEvent.click(screen.getByRole("button", { name: /^Type/ }));
    await userEvent.click(screen.getByRole("option", { name: "Budget" }));
    const input = document.querySelector(
      "input[type=file]",
    ) as HTMLInputElement;
    await userEvent.upload(
      input,
      new File(["%PDF"], "Spring.pdf", { type: "application/pdf" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Upload 1 file" }),
    );
    expect(state.confirmUpload).toHaveBeenCalledWith(
      expect.objectContaining({ document_type: "Budget", folder: "House" }),
    );
  });

  it("sends no type while No type is picked", async () => {
    state.params = new URLSearchParams("panel=upload");
    render(<ResourcesPage />);
    const input = document.querySelector(
      "input[type=file]",
    ) as HTMLInputElement;
    await userEvent.upload(
      input,
      new File(["%PDF"], "Spring.pdf", { type: "application/pdf" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Upload 1 file" }),
    );
    expect(state.confirmUpload).toHaveBeenCalledWith(
      expect.not.objectContaining({ document_type: expect.anything() }),
    );
  });

  it("leaves the Type row out while the chapter has no types", () => {
    state.docTypes = [];
    state.params = new URLSearchParams("panel=upload");
    render(<ResourcesPage />);
    expect(screen.queryByRole("button", { name: /^Type/ })).toBeNull();
  });

  it("opens Import a folder from Upload, over the same folder", async () => {
    state.params = new URLSearchParams("folder=House&panel=upload");
    render(<ResourcesPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Import a folder" }),
    );
    expect(state.push).toHaveBeenCalledWith(
      "/documents?folder=House&panel=import",
    );
  });

  it("opens the import at today's address, and Back returns to the place", async () => {
    state.params = new URLSearchParams("folder=House&panel=import");
    render(<ResourcesPage />);
    await userEvent.click(screen.getByRole("button", { name: "Import pane" }));
    expect(state.push).toHaveBeenCalledWith("/documents?folder=House");
  });

  it("offers no import to one who may only add to a folder they edit", () => {
    state.data = resources({
      ...officerLibrary(),
      manages: false,
      uploads: false,
    });
    state.params = new URLSearchParams("folder=House&panel=upload");
    render(<ResourcesPage />);
    expect(
      screen.queryByRole("button", { name: "Import a folder" }),
    ).toBeNull();
    cleanup();
    state.params = new URLSearchParams("folder=House&panel=import");
    render(<ResourcesPage />);
    expect(screen.queryByRole("button", { name: "Import pane" })).toBeNull();
  });
});

// New's Upload (`?new=1`, today's and the new New's) lands on Upload over
// the place, the one-shot mark replaced so Back never opens it again (3C13).
describe("New's Upload (3C13)", () => {
  it("replaces `new=1` with Upload over the top", () => {
    state.params = new URLSearchParams("new=1");
    render(<ResourcesPage />);
    expect(state.replace).toHaveBeenCalledWith("/documents?panel=upload");
  });

  it("opens Upload over the folder the address stands in", () => {
    state.params = new URLSearchParams("folder=House&new=1");
    render(<ResourcesPage />);
    expect(state.replace).toHaveBeenCalledWith(
      "/documents?folder=House&panel=upload",
    );
  });

  it("waits for the library before it moves", () => {
    state.data = resources({
      ...officerLibrary(),
      over: { index: null, loading: true },
    });
    state.params = new URLSearchParams("new=1");
    render(<ResourcesPage />);
    expect(state.replace).not.toHaveBeenCalled();
  });
});

describe("Permissions (3C9)", () => {
  it("draws a row per tier and role and saves the levels", async () => {
    const library = officerLibrary();
    state.data = resources(library);
    const house = library.folders[3]!;
    state.accessOptions = {
      options: [
        {
          entry: "tier:officers",
          kind: "tier",
          id: "officers",
          name: "Officers",
          color: null,
          tier_id: null,
          user_ids: [],
        },
        {
          entry: "role:treasurer",
          kind: "role",
          id: "treasurer",
          name: "Treasurer",
          color: null,
          tier_id: null,
          user_ids: [],
        },
      ],
      always: ["tier:officers"],
      kept_tiers: ["tier:officers"],
      outranking: [],
    };
    state.params = new URLSearchParams(`folder=House&access=${house.id}`);
    render(<ResourcesPage />);
    // What the page is, and of which folder, can be read on it.
    expect(screen.getByText("Permissions")).toBeInTheDocument();
    expect(screen.getByText("House")).toBeInTheDocument();
    expect(
      screen.getByText("Always sees it: at or above your tier"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Treasurer/ }));
    await userEvent.click(screen.getByRole("option", { name: /Can edit/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(state.setLevels).toHaveBeenCalledWith(
      expect.objectContaining({
        id: house.id,
        who_can_see: null,
        can_edit: ["role:treasurer"],
        can_manage: [],
      }),
      expect.anything(),
    );
  });

  it("says who Everyone else covers and how many can open it, as the rows change (#7891)", async () => {
    const library = officerLibrary();
    state.data = resources(library);
    const house = library.folders[3]!;
    state.accessOptions = {
      options: [
        {
          entry: "tier:officers",
          kind: "tier",
          id: "officers",
          name: "Officers",
          color: null,
          tier_id: null,
          user_ids: ["u1", "u2"],
        },
        {
          entry: "role:actives",
          kind: "role",
          id: "actives",
          name: "Actives",
          color: null,
          tier_id: null,
          user_ids: ["u1", "u2", "u3", "u4"],
        },
        {
          entry: "role:new",
          kind: "role",
          id: "new",
          name: "New members",
          color: null,
          tier_id: null,
          user_ids: ["u5", "u6"],
        },
      ],
      always: ["tier:officers"],
      kept_tiers: ["tier:officers"],
      outranking: [],
    };
    state.params = new URLSearchParams(`folder=House&access=${house.id}`);
    render(<ResourcesPage />);
    // House is open to everyone: all six can open it, and the rows name
    // everyone Everyone else would.
    expect(screen.getByText("6 people can open it")).toBeInTheDocument();
    expect(screen.getByText("Nobody else")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /^Everyone else/ }),
    );
    await userEvent.click(screen.getByRole("option", { name: /No access/ }));
    await userEvent.click(screen.getByRole("button", { name: /^New members/ }));
    await userEvent.click(screen.getByRole("option", { name: /No access/ }));
    expect(screen.getByText("New members 2")).toBeInTheDocument();
    expect(screen.getByText("4 people can open it")).toBeInTheDocument();
  });

  it("says the lists changed meanwhile on a 409, and shows them as they are now", async () => {
    const library = officerLibrary();
    state.data = resources(library);
    const house = library.folders[3]!;
    state.accessOptions = {
      options: [],
      always: [],
      kept_tiers: [],
      outranking: [],
    };
    state.setLevels.mockImplementation((_body, { onError }) =>
      onError({ statusCode: 409 }),
    );
    state.params = new URLSearchParams(`folder=House&access=${house.id}`);
    const view = render(<ResourcesPage />);
    await userEvent.click(
      screen.getByRole("button", { name: /^Everyone else/ }),
    );
    await userEvent.click(screen.getByRole("option", { name: /No access/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() =>
      expect(said.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringMatching(/changed these lists/),
        }),
      ),
    );
    // The re-read lands with someone else's lists: the rows follow them and
    // the message stays.
    const changed = library.folders.map((row) =>
      row.id === house.id ? { ...row, who_can_see: ["tier:officers"] } : row,
    );
    state.data = resources({ folders: changed, documents: library.documents });
    view.rerender(<ResourcesPage />);
    await vi.waitFor(() =>
      expect(said.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringMatching(/changed these lists/),
        }),
      ),
    );
    expect(
      screen.getByRole("button", { name: /^Everyone else/ }),
    ).toHaveTextContent("No access");
  });

  it("saves nothing over lists someone changed since they were opened", async () => {
    const library = officerLibrary();
    state.data = resources(library);
    const house = library.folders[3]!;
    state.accessOptions = {
      options: [],
      always: [],
      kept_tiers: [],
      outranking: [],
    };
    state.reread.mockResolvedValue({
      data: library.folders.map((row) =>
        row.id === house.id ? { ...row, can_edit: ["role:treasurer"] } : row,
      ),
    });
    state.params = new URLSearchParams(`folder=House&access=${house.id}`);
    render(<ResourcesPage />);
    await userEvent.click(
      screen.getByRole("button", { name: /^Everyone else/ }),
    );
    await userEvent.click(screen.getByRole("option", { name: /No access/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(state.setLevels).not.toHaveBeenCalled();
    await vi.waitFor(() =>
      expect(said.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringMatching(/changed these lists/),
        }),
      ),
    );
  });

  it("sets a file's own list, keeping the tiers it can't leave off", async () => {
    const library = officerLibrary();
    state.data = resources(library);
    state.accessOptions = {
      options: [
        {
          entry: "tier:officers",
          kind: "tier",
          id: "officers",
          name: "Officers",
          color: null,
          tier_id: null,
          user_ids: [],
        },
        {
          entry: "role:treasurer",
          kind: "role",
          id: "treasurer",
          name: "Treasurer",
          color: null,
          tier_id: null,
          user_ids: [],
        },
      ],
      always: ["tier:officers"],
      kept_tiers: ["tier:officers"],
      outranking: [],
    };
    const budget = library.documents.find(
      (row) => row.title === "Rush budget",
    )!;
    state.params = new URLSearchParams(`folder=House&access=${budget.id}`);
    render(<ResourcesPage />);
    await userEvent.click(screen.getByRole("radio", { name: /Only these/ }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Treasurer" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(state.setFileAccess).toHaveBeenCalledWith(
      { id: budget.id, who_can_see: ["tier:officers", "role:treasurer"] },
      expect.anything(),
    );
  });

  it("keeps a Drive file to its folder while Drive follows Frapp (#6598)", () => {
    const library = officerLibrary();
    const file = library.documents.find((row) => row.drive_file_id)!;
    state.data = { ...resources(library), driveFollows: true };
    state.accessOptions = {
      options: [],
      always: [],
      kept_tiers: [],
      outranking: [],
    };
    state.params = new URLSearchParams(`access=${file.id}`);
    render(<ResourcesPage />);
    expect(
      screen.getByText(
        "Google Drive opens this file for everyone who can open its folder.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /Only these/ })).toBeNull();
  });
});

describe("Google Drive (3C11)", () => {
  /** By the real clock, which the symbol reads. */
  const hoursAgo = (hours: number) =>
    new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
  const connection = {
    folder_id: "d-root",
    folder_name: "Chapter files",
    folder_url: "https://drive.google.com/drive/folders/d-root",
    status: "active",
    connected_at: hoursAgo(900),
    last_synced_at: hoursAgo(1),
    synced_count: 494,
    skipped_count: 3,
    folders_left_out: 0,
    syncing: false,
    who_can_see: null,
  };

  it("shows the Drive symbol to a manager, and Check again now only asks", async () => {
    state.data = resources(officerLibrary());
    state.drive = {
      available: true,
      service_account_email: null,
      picker: null,
      connection,
    };
    state.sync.mockImplementation((_v, { onSuccess }) => onSuccess());
    render(<ResourcesPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Drive up to date" }),
    );
    expect(screen.getByText(/494 files · 3 left out/)).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Check again now" }),
    );
    expect(state.sync).toHaveBeenCalled();
    // It asks; nothing says the folder synced.
    expect(said.toast).toHaveBeenCalledTimes(1);
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: DRIVE_STATUS_WORDS.asked }),
    );
  });

  it("says when it can't reach the folder, with no Check again now", async () => {
    state.data = resources(officerLibrary());
    state.drive = {
      available: true,
      service_account_email: "files@frapp.test",
      picker: null,
      connection: { ...connection, status: "no_access" },
    };
    render(<ResourcesPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Drive folder unreachable" }),
    );
    expect(
      screen.queryByRole("button", { name: "Check again now" }),
    ).toBeNull();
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
    "marks the symbol's corner by its state: %s %o (#8631)",
    (name, patch, mark, available: boolean = true) => {
      state.data = resources(officerLibrary());
      state.drive = {
        available,
        service_account_email: null,
        picker: null,
        connection: { ...connection, ...patch },
      };
      render(<ResourcesPage />);
      const button = screen.getByRole("button", { name });
      const drawn = [...button.querySelectorAll("path")].map((path) =>
        path.getAttribute("d"),
      );
      expect(drawn).toContain(DRIVE_STATE_MARK.paths[mark]);
      // The mark holds its colour; on the button, the button's own colour won.
      expect(button.firstElementChild).toHaveClass(
        `ui-drive-mark-frame--state-${mark}`,
      );
    },
  );

  it("sends a Documents officer without Settings to Drive's settings over Resources", async () => {
    state.data = resources(officerLibrary());
    state.drive = {
      available: true,
      service_account_email: null,
      picker: null,
      connection,
    };
    render(<ResourcesPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Drive up to date" }),
    );
    expect(
      screen.getByRole("link", { name: "Drive settings" }),
    ).toHaveAttribute("href", "/documents?panel=drive");
  });

  it("draws Drive's settings at ?panel=drive, only for a manager", () => {
    state.data = resources(officerLibrary());
    state.drive = {
      available: true,
      service_account_email: null,
      picker: null,
      connection,
    };
    state.params = new URLSearchParams("panel=drive");
    const view = render(<ResourcesPage />);
    // Disconnect is rare: in the folder's "...", never a loud button (#7900).
    expect(
      screen.getByRole("button", { name: "More for Chapter files" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Disconnect" })).toBeNull();
    expect(screen.getByText("Chapter files")).toBeInTheDocument();
    view.unmount();
    state.data = resources({ ...officerLibrary(), manages: false });
    render(<ResourcesPage />);
    expect(
      screen.queryByRole("button", { name: "More for Chapter files" }),
    ).toBeNull();
  });

  it("opens who would lose access at ?panel=drive-access, only for a manager", () => {
    state.params = new URLSearchParams("panel=drive-access");
    const view = render(<ResourcesPage />);
    expect(screen.getByText("The review")).toBeInTheDocument();
    view.unmount();
    state.data = resources({ ...officerLibrary(), manages: false });
    render(<ResourcesPage />);
    expect(screen.queryByText("The review")).toBeNull();
  });

  it("shows no symbol to a member who doesn't manage documents", () => {
    state.data = resources({ ...officerLibrary(), manages: false });
    state.drive = {
      available: true,
      service_account_email: null,
      picker: null,
      connection,
    };
    render(<ResourcesPage />);
    expect(screen.queryByRole("button", { name: /^Drive/ })).toBeNull();
  });

  it("connects by the folder's link on day one, and offers no Connect without Drive", async () => {
    state.data = resources({ folders: [], documents: [] });
    const view = render(<ResourcesPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Connect Google Drive" }),
    );
    const dialog = screen.getByRole("dialog", { name: "Connect Google Drive" });
    expect(dialog).toHaveTextContent("files@frapp.test");
    await userEvent.type(
      within(dialog).getByRole("textbox"),
      "https://drive.google.com/drive/folders/abc",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Connect" }),
    );
    expect(state.connect).toHaveBeenCalledWith(
      { folderLink: "https://drive.google.com/drive/folders/abc" },
      expect.anything(),
    );
    view.unmount();
    state.drive = {
      available: false,
      service_account_email: null,
      picker: null,
      connection: null,
    };
    render(<ResourcesPage />);
    expect(
      screen.queryByRole("button", { name: "Connect Google Drive" }),
    ).toBeNull();
  });
});

describe("Show all", () => {
  it("shows a folder's last few on Resources' own page, and the way to all of them", () => {
    state.data = resources(longFolderLibrary());
    render(<ResourcesPage />);
    expect(
      screen.getAllByRole("button", { name: /^Budget/ }).length,
    ).toBeLessThan(9);
    expect(screen.getByRole("link", { name: "Show all 9" })).toHaveAttribute(
      "href",
      "/documents?folder=House",
    );
  });

  it("shows seven results, then all of them", async () => {
    state.data = resources(longFolderLibrary());
    render(<ResourcesPage />);
    await userEvent.type(screen.getByPlaceholderText("Search"), "budget");
    await screen.findByRole("button", { name: "Show all 9" });
    const list = () => within(section("Files")).getAllByRole("listitem");
    expect(list()).toHaveLength(7);
    await userEvent.click(screen.getByRole("button", { name: "Show all 9" }));
    expect(list()).toHaveLength(9);
  });
});

describe("the meetings", () => {
  beforeEach(() => {
    state.data = resources(r7FindLibrary());
    state.params = new URLSearchParams("folder=Minutes");
    state.meetings = r7FindMeetings();
    state.toWrite = r7FindToWrite();
  });

  const postedNames = () =>
    names(within(section("November")).getAllByRole("link"));

  it("lists each month's posted minutes as tickets, newest first, series folders flattened", () => {
    render(<ResourcesPage />);
    expect(postedNames()).toEqual([
      expect.stringMatching(/^Chapter, Sunday, November 29/),
      expect.stringMatching(/^Cabinet Meeting, Monday, November 23/),
    ]);
    // What the minutes said in short is on the ticket.
    expect(
      within(section("November")).getByText("Formal moved to the Saturday"),
    ).toBeInTheDocument();
    // Its minutes are in the one list; the series folder keeps its row, and
    // its menu, under Series.
    expect(
      within(section("Series")).getByRole("link", { name: /^Chapter/ }),
    ).toBeInTheDocument();
    // Whatever else is in the folder stays under the list.
    expect(
      within(section("Files")).getByRole("button", {
        name: /^Spring minutes\.pdf/,
      }),
    ).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Search meetings")).toBeInTheDocument();
  });

  it("finds November 29's in two presses: All meetings, then its ticket", () => {
    state.params = new URLSearchParams();
    const { unmount } = render(<ResourcesPage />);
    expect(screen.getByRole("link", { name: "All meetings" })).toHaveAttribute(
      "href",
      "/documents?folder=Minutes",
    );
    unmount();
    state.params = new URLSearchParams("folder=Minutes");
    render(<ResourcesPage />);
    expect(
      screen.getByRole("link", { name: /^Chapter, Sunday, November 29/ }),
    ).toHaveAttribute("href", "/events?event=event-m-29");
  });

  it("puts drafts and meetings with none under Being written", async () => {
    state.startMinutes.mockResolvedValue({
      id: "m-new",
      eventName: "Recruitment Committee",
      existing: false,
    });
    render(<ResourcesPage />);
    const waiting = section("Being written");
    expect(
      within(waiting).getByRole("link", {
        name: /^Cabinet Meeting, Monday, November 30.*Tess Vaughn is drafting/,
      }),
    ).toHaveAttribute("href", "/events?minutes=m-30");
    expect(
      within(waiting).getByRole("link", {
        name: /^Recruitment Committee, Tuesday, December 1/,
      }),
    ).toHaveAttribute("href", "/events?event=event-dec-1");
    await userEvent.click(
      within(waiting).getByRole("button", { name: /^Write/ }),
    );
    expect(state.startMinutes).toHaveBeenCalledWith({
      kind: "event",
      event: { id: "event-dec-1", name: "Recruitment Committee" },
    });
    expect(state.push).toHaveBeenCalledWith("/events?minutes=m-new");
  });

  it("starts one set of minutes at a time, and reads again when they're taken", async () => {
    let finish: (value: unknown) => void = () => {};
    state.startMinutes.mockImplementation(
      () => new Promise((resolve) => (finish = resolve)),
    );
    render(<ResourcesPage />);
    const write = screen.getByRole("button", { name: /^Write/ });
    fireEvent.click(write);
    fireEvent.click(write);
    expect(state.startMinutes).toHaveBeenCalledTimes(1);
    finish({ id: "m-new", eventName: "x", existing: false });
    await screen.findByRole("button", { name: /^Write/ });
    const { MinutesStartError } = await import("@repo/hooks/start-minutes");
    state.startMinutes.mockRejectedValueOnce(
      new MinutesStartError("Already started", true),
    );
    await userEvent.click(screen.getByRole("button", { name: /^Write/ }));
    expect(state.rereadMinutes).toHaveBeenCalled();
  });

  it("opens minutes from anywhere in Resources at their meeting, from the last meeting's ticket", () => {
    state.params = new URLSearchParams();
    state.data = resources({
      folders: [folderRow("Minutes", { minutes_series_key: "root" })],
      documents: [
        {
          ...minutesDocument("m-29", "Minutes", {
            event_name: "Chapter",
            event_start_time: meetingDay(11, 5),
            decision_count: 1,
          }),
          created_at: new Date(2026, 11, 7, 12).toISOString(),
        },
      ],
    });
    render(<ResourcesPage />);
    expect(
      within(section("Last meeting")).getByRole("link", { name: /^Chapter/ }),
    ).toHaveAttribute("href", "/events?event=event-m-29");
  });

  it("filters by meeting type from the header's Filter, never a switch over the list", async () => {
    render(<ResourcesPage />);
    expect(screen.queryByRole("radiogroup")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /^Filter/ }));
    await userEvent.click(
      screen.getByRole("button", { name: "Meetings, All" }),
    );
    await userEvent.click(
      await screen.findByRole("option", { name: "Exec 2" }),
    );
    expect(
      screen.queryByRole("link", { name: /^Chapter, Sunday, November 29/ }),
    ).toBeNull();
    expect(
      screen.getByRole("link", {
        name: /^Cabinet Meeting, Monday, November 23/,
      }),
    ).toBeInTheDocument();
    // The chip says what is on, and its X puts it back.
    await userEvent.click(
      screen.getByRole("button", { name: "Remove filter Meetings: Exec" }),
    );
    expect(
      screen.getByRole("link", { name: /^Chapter, Sunday, November 29/ }),
    ).toBeInTheDocument();
  });

  it("searches the titles and the In short line only", async () => {
    render(<ResourcesPage />);
    fireEvent.change(screen.getByPlaceholderText("Search meetings"), {
      target: { value: "formal" },
    });
    expect(
      await screen.findByRole("link", {
        name: /^Chapter, Sunday, November 29/,
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", {
        name: /^Cabinet Meeting, Monday, November 23/,
      }),
    ).toBeNull();
    // The meta line's words are not searched; the folder's files' names are.
    fireEvent.change(screen.getByPlaceholderText("Search meetings"), {
      target: { value: "decisions" },
    });
    expect(await screen.findByText("Nothing here matches")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Search meetings"), {
      target: { value: "spring" },
    });
    expect(
      await screen.findByRole("button", { name: /^Spring minutes\.pdf/ }),
    ).toBeInTheDocument();
  });

  // Today's Minutes view (3C13, #7305): `/meetings`, a meeting's way back
  // and New's New minutes all write `/documents?type=minutes`.
  it("lands today's Minutes view, `type=minutes`, on the one list of every series", () => {
    state.params = new URLSearchParams("type=minutes");
    render(<ResourcesPage />);
    expect(postedNames()).toHaveLength(2);
    expect(screen.getByPlaceholderText("Search meetings")).toBeInTheDocument();
    expect(state.replace).not.toHaveBeenCalled();
  });

  it("starts the top clean after a search in `type=minutes`'s Minutes", () => {
    state.params = new URLSearchParams("type=minutes");
    const view = render(<ResourcesPage />);
    fireEvent.change(screen.getByPlaceholderText("Search meetings"), {
      target: { value: "spring" },
    });
    state.params = new URLSearchParams();
    view.rerender(<ResourcesPage />);
    const field = screen.getByRole("searchbox") as HTMLInputElement;
    expect(field.value).toBe("");
  });

  // New minutes (#7713): New's row, today's `/meetings?new=1` and the
  // Minutes folder's "..." all open `type=minutes&new=minutes`.
  it("opens New minutes from `new=minutes`, and Back replaces the mark", async () => {
    state.permissions = ["meetings:record"];
    state.params = new URLSearchParams("type=minutes&new=minutes");
    render(<ResourcesPage />);
    expect(state.replace).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", {
        name: "New minutes pane, back to Minutes",
      }),
    );
    expect(state.replace).toHaveBeenCalledWith("/documents?type=minutes");
  });

  it("leaves `new=minutes` on the Minutes list for a member who doesn't record minutes", () => {
    state.params = new URLSearchParams("type=minutes&new=minutes");
    render(<ResourcesPage />);
    expect(screen.queryByText(/^New minutes pane/)).toBeNull();
    expect(screen.getByPlaceholderText("Search meetings")).toBeInTheDocument();
    // Never Upload either: the mark names minutes.
    expect(state.replace).not.toHaveBeenCalled();
  });

  it("has New minutes as the Meetings page's one button for whoever records them", async () => {
    state.permissions = ["meetings:record"];
    state.params = new URLSearchParams("type=minutes");
    render(<ResourcesPage />);
    expect(screen.queryByRole("button", { name: "Upload" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /New minutes/ }));
    expect(state.push).toHaveBeenCalledWith(
      "/documents?type=minutes&new=minutes",
    );
  });

  it("draws a series folder's address as the list for that series", () => {
    state.params = new URLSearchParams("folder=Minutes / Chapter");
    render(<ResourcesPage />);
    expect(postedNames()).toEqual([
      expect.stringMatching(/^Chapter, Sunday, November 29/),
    ]);
  });

  it("says so when the folder holds no minutes yet", () => {
    state.data = resources({
      folders: [folderRow("Minutes", { minutes_series_key: "root" })],
      documents: [],
    });
    state.meetings = [];
    state.toWrite = [];
    render(<ResourcesPage />);
    expect(screen.getByText(EMPTY_PLACES.minutes.line)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Filter/ })).toBeNull();
  });

  it("never calls it empty before drafts are read, and says when they couldn't be (#9088)", () => {
    state.data = resources({
      folders: [folderRow("Minutes", { minutes_series_key: "root" })],
      documents: [],
    });
    state.meetings = [];
    state.toWrite = [];
    state.minutesReads = "waiting";
    const { rerender } = render(<ResourcesPage />);
    expect(screen.queryByText(EMPTY_PLACES.minutes.line)).toBeNull();
    state.minutesReads = "failed";
    rerender(<ResourcesPage />);
    expect(screen.queryByText(EMPTY_PLACES.minutes.line)).toBeNull();
    expect(screen.getByText("Minutes didn't load")).toBeInTheDocument();
  });

  it("has Upload in an empty Meetings page for who adds files and doesn't record (#9088)", () => {
    state.data = resources({
      folders: [
        folderRow("Minutes", { minutes_series_key: "root", my_can_add: true }),
      ],
      documents: [],
    });
    state.meetings = [];
    state.toWrite = [];
    render(<ResourcesPage />);
    expect(screen.getAllByRole("button", { name: "Upload" })).toHaveLength(1);
  });
});
