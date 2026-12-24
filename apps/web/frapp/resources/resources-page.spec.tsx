import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";
import {
  ACCESS_WORDS,
  DRIVE_STATE_MARK,
  RESOURCES_WORDS,
  type ResourceDocumentRow,
  type ActivityMinutesToWrite,
  type MeetingSummary,
  type ResourceFolderRow,
  type ResourcesData,
} from "@repo/hooks";
import {
  changedLatelyLibrary,
  documentRow,
  folderRow,
  houseLibraryDocuments,
  meetingDay,
  minutesDocument,
  r7FindLibrary,
  r7FindMeetings,
  r7FindToWrite,
  resetResourceRowIds,
  resourcesDataFixture,
} from "@repo/hooks/resources-fixtures";
import { ResourcesPage } from "./resources-page";

/**
 * Resources in the new look (3C2 to 3C5, #7294 to #7297): the top of
 * Documents, stepping into a folder and back, a member's view, day one for
 * an officer and a member, loading and error, a search at the top and in a
 * place, and the one menu with Delete asking first.
 */

// Tuesday, December 8, at noon, built from local parts so the days hold in
// any time zone.
const NOW = new Date(2026, 11, 8, 12, 0);

const state = vi.hoisted(() => ({
  permissionList: [] as string[],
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
  /** The folders' list is re-reading (a folder just made isn't in it yet). */
  foldersFetching: false,
  replaceFile: vi.fn(),
  permissions: [] as string[],
  enabledModules: {} as Record<string, boolean>,
  hold: null as string | null,
  chatOnly: false,
  /** `GET /v1/meetings`, and Activity's meetings with no minutes. */
  meetings: [] as MeetingSummary[],
  toWrite: [] as ActivityMinutesToWrite[],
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
  useReadOnlyNotice: () =>
    state.chatOnly
      ? { title: "Read only", meta: "Northfield's plan ended October 31" }
      : null,
}));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: {
      permissions: state.permissions,
      enabledModules: state.enabledModules,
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
  NewMinutesPane: ({ onBack }: { onBack: () => void }) => (
    <button type="button" onClick={onBack}>
      New minutes pane
    </button>
  ),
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
vi.mock("./backwork/backwork-view", () => ({
  BackworkView: ({ hold }: { hold: string | null }) => (
    <p>{`Backwork's list${hold ? `, held: ${hold}` : ""}`}</p>
  ),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: state.replace }),
  useSearchParams: () => state.params,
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
    useDocumentFolders: () => ({
      refetch: state.reread,
      isFetching: state.foldersFetching,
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
  ...rows
}: {
  folders: ResourceFolderRow[];
  documents: ResourceDocumentRow[];
  manages?: boolean;
  uploads?: boolean;
  over?: Partial<ResourcesData>;
}): ResourcesData {
  return resourcesDataFixture({ ...rows, viewer: { manages, uploads } });
}

beforeEach(() => {
  resetResourceRowIds();
  state.foldersFetching = false;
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
  state.sync.mockReset();
  state.connect.mockReset();
  state.replaceFile.mockReset();
  state.star.mockReset();
  state.stars = { folder_ids: [], document_ids: [] };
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
  state.minutesReads = "read";
  state.startMinutes.mockReset();
});

const section = (title: string) =>
  screen.getByRole("heading", { name: title }).closest("section")!;

describe("the top of Documents (R4Docs)", () => {
  it("lists Pinned, Changed lately and the first level's folders", () => {
    render(<ResourcesPage />);
    expect(
      within(section("Pinned")).getByRole("button", { name: "Chapter bylaws" }),
    ).toBeInTheDocument();
    const changed = within(section("Changed lately"));
    expect(
      changed.getByRole("button", { name: "F26 Stewardship Transactions" }),
    ).toBeInTheDocument();
    expect(
      changed.getByText("Sheet · Committees / Stewardship"),
    ).toBeInTheDocument();
    expect(changed.getByText("Yesterday")).toBeInTheDocument();
    const folders = within(section("Folders"));
    // The Drive's wrapper is skipped; its folders are the first level.
    expect(
      folders
        .getAllByRole("listitem")
        .map((row) => row.querySelector("button")?.textContent),
    ).toEqual(["Committees", "House", "Minutes"]);
    expect(
      folders.getByText("1 folder · 1 file · Officers"),
    ).toBeInTheDocument();
    expect(
      folders.getByText("2 files · Everyone in the chapter"),
    ).toBeInTheDocument();
    // A folder with a list leads its words with the lock; one open to the
    // whole chapter with the globe (#7891).
    const rowMark = (name: string) =>
      folders
        .getByRole("button", { name })
        .closest("[role='listitem']")!
        .querySelector("[data-audience]")
        ?.getAttribute("data-audience");
    expect(rowMark("Committees")).toBe("limited");
    expect(rowMark("House")).toBe("open");
  });

  it("says how many documents the field searches", () => {
    render(<ResourcesPage />);
    expect(
      screen.getByPlaceholderText("Search 4 documents"),
    ).toBeInTheDocument();
  });

  it("opens on Read only, with no New folder, while the chapter is chat only (#8877)", () => {
    render(<ResourcesPage />);
    expect(
      screen.getByRole("button", { name: "New folder" }),
    ).toBeInTheDocument();
    cleanup();
    state.chatOnly = true;
    render(<ResourcesPage />);
    expect(screen.getByText("Read only")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New folder" })).toBeNull();
  });

  it("offers Upload to whoever may add a file, and not to a member", () => {
    render(<ResourcesPage />);
    expect(screen.getByRole("button", { name: "Upload" })).toBeInTheDocument();
    cleanup();
    state.data = resources({
      ...officerLibrary(),
      manages: false,
      uploads: false,
    });
    render(<ResourcesPage />);
    expect(screen.queryByRole("button", { name: "Upload" })).toBeNull();
  });

  it("steps into a folder by its full name, pushed so Back steps out", async () => {
    render(<ResourcesPage />);
    await userEvent.click(screen.getByRole("button", { name: "House" }));
    // By name, as today's page reads it, so leaving the preview lands here.
    expect(state.push).toHaveBeenCalledWith("/documents?folder=House");
  });
});

describe("inside a folder (R4Folder, R4Inside)", () => {
  it("draws the path as links, who sees it once, and its folders then files", async () => {
    state.params = new URLSearchParams("folder=folder-2");
    render(<ResourcesPage />);
    const path = screen.getByRole("navigation", { name: "Documents" });
    expect(path).toHaveTextContent("Documents/Committees");
    const who = screen.getByText("Officers");
    expect(who.querySelector("[data-audience='limited']")).not.toBeNull();
    expect(
      screen.getByPlaceholderText("Search in Committees"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Stewardship" }),
    ).toBeInTheDocument();
    await userEvent.click(
      within(path).getByRole("button", { name: "Documents" }),
    );
    expect(state.push).toHaveBeenCalledWith("/documents");
  });

  it("opens an old link that names the folder in full", () => {
    state.params = new URLSearchParams("folder=House");
    render(<ResourcesPage />);
    expect(
      screen.getByRole("button", { name: "Rush budget" }),
    ).toBeInTheDocument();
    expect(screen.getByText("October 2025")).toBeInTheDocument();
  });

  it("says so when the folder isn't there, with the way back", async () => {
    state.params = new URLSearchParams("folder=folder-gone");
    render(<ResourcesPage />);
    expect(
      screen.getByText("This folder isn't here, or you can't see it"),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Back to Documents" }),
    );
    expect(state.push).toHaveBeenCalledWith("/documents");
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
    expect(screen.queryByRole("heading", { name: "Pinned" })).toBeNull();
    expect(
      within(section("Folders")).getByRole("button", { name: "Minutes" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Minutes")).toBeInTheDocument();
  });
});

describe("Documents and Backwork (3C12)", () => {
  it("offers Backwork only to a member who may browse it", () => {
    render(<ResourcesPage />);
    expect(screen.queryByRole("tab", { name: "Backwork" })).toBeNull();
    cleanup();
    state.permissions = ["backwork:upload"];
    render(<ResourcesPage />);
    expect(screen.getByRole("tab", { name: "Backwork" })).toBeInTheDocument();
  });

  it("puts the view in the address, so Back and a link land on it", async () => {
    state.permissions = ["backwork:upload"];
    render(<ResourcesPage />);
    await userEvent.click(screen.getByRole("tab", { name: "Backwork" }));
    expect(state.push).toHaveBeenCalledWith("/documents?view=backwork");
    cleanup();
    // Pressed again while it is open, it goes nowhere: Documents is never
    // remembered as Backwork's address (#8644).
    state.push.mockClear();
    state.params = new URLSearchParams("view=backwork");
    render(<ResourcesPage />);
    await userEvent.click(screen.getByRole("tab", { name: "Backwork" }));
    expect(state.push).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("tab", { name: "Documents" }));
    expect(state.push).toHaveBeenCalledWith("/documents");
  });

  it("opens Backwork from its address, with bulk upload as its Upload", async () => {
    state.permissions = ["backwork:upload"];
    state.params = new URLSearchParams("view=backwork");
    render(<ResourcesPage />);
    expect(screen.getByText("Backwork's list")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Upload" }));
    expect(state.push).toHaveBeenCalledWith("/backwork/upload");
  });

  it("keeps Documents for a member the address names Backwork to who can't browse it", () => {
    state.params = new URLSearchParams("view=backwork");
    render(<ResourcesPage />);
    expect(screen.queryByText("Backwork's list")).toBeNull();
    expect(screen.getByRole("heading", { name: "Pinned" })).toBeInTheDocument();
  });

  it("opens on Backwork alone when documents and minutes are off", () => {
    state.permissions = ["backwork:admin"];
    state.enabledModules = { documents: false, meetings: false };
    render(<ResourcesPage />);
    expect(screen.getByText("Backwork's list")).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Documents" })).toBeNull();
    // An admin without upload has no Upload here.
    expect(screen.queryByRole("button", { name: "Upload" })).toBeNull();
  });

  it("opens an admin's clean-up list over the view, at its own address", async () => {
    state.permissions = ["backwork:admin"];
    state.params = new URLSearchParams("view=backwork");
    render(<ResourcesPage />);
    // Its one header action is its own button, not a menu of one (#7900).
    expect(screen.queryByRole("button", { name: /^More/ })).toBeNull();
    await userEvent.click(
      screen.getByRole("button", {
        name: /Clean up courses, professors and departments/,
      }),
    );
    expect(state.push).toHaveBeenCalledWith(
      "/documents?view=backwork&panel=cleanup",
    );
  });

  it("draws the clean-up list from `view=backwork&panel=cleanup`, and Back to the view", async () => {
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
    expect(screen.getByText("Backwork's list")).toBeInTheDocument();
  });

  it("never reads `panel=cleanup` as Upload, nor `panel=upload` as the clean-up list", () => {
    state.permissions = ["backwork:admin", "chapter_docs:upload"];
    state.params = new URLSearchParams("panel=cleanup");
    const view = render(<ResourcesPage />);
    expect(screen.queryByText(/Clean-up pane/)).toBeNull();
    expect(screen.getByRole("heading", { name: "Pinned" })).toBeInTheDocument();
    view.unmount();
    state.params = new URLSearchParams("view=backwork&panel=upload");
    render(<ResourcesPage />);
    expect(screen.queryByText(/Clean-up pane/)).toBeNull();
    expect(screen.getByText("Backwork's list")).toBeInTheDocument();
  });
});

describe("day one (R4Empty, R4Phones3)", () => {
  it("offers an officer Upload and Google Drive", () => {
    state.data = resources({ folders: [], documents: [] });
    render(<ResourcesPage />);
    expect(screen.getByText(EMPTY_PLACES.documents.line)).toBeInTheDocument();
    for (const name of ["Connect Google Drive", "Upload"]) {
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
});

describe("search (R4Search)", () => {
  it("lists every match, newest first, each saying where it lives", async () => {
    render(<ResourcesPage />);
    await userEvent.type(
      screen.getByPlaceholderText("Search 4 documents"),
      "budget",
    );
    expect(
      await screen.findByRole("heading", { name: "1 document" }),
    ).toBeInTheDocument();
    expect(screen.getByText("PDF · House")).toBeInTheDocument();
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
      "Who can see",
    ]);
  });

  it("stars a file for the member, and offers Unstar once starred (#7900)", async () => {
    state.params = new URLSearchParams("folder=folder-4");
    render(<ResourcesPage />);
    fireEvent.contextMenu(screen.getByRole("button", { name: "Rush budget" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Star" }));
    expect(state.star).toHaveBeenCalledWith(
      { target: { kind: "document", id: "doc-8" }, starred: true },
      expect.anything(),
    );
  });

  it("offers Unstar on a starred folder", () => {
    state.stars = { folder_ids: ["folder-4"], document_ids: [] };
    render(<ResourcesPage />);
    // Under Starred, and again where it lives among the folders.
    const rows = screen.getAllByRole("button", { name: /^House/ });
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
    fireEvent.contextMenu(screen.getByRole("button", { name: "Rush budget" }));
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
    fireEvent.contextMenu(screen.getByRole("button", { name: "Rush budget" }));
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
    fireEvent.contextMenu(screen.getByRole("button", { name: "House" }));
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
    fireEvent.contextMenu(screen.getByRole("button", { name: "Kitchen" }));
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
    fireEvent.contextMenu(screen.getByRole("button", { name: "House" }));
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
    await userEvent.click(screen.getByRole("button", { name: "Rush budget" }));
    expect(state.push).toHaveBeenCalledWith("/documents?document=doc-8");
  });

  it("opens Who can see over the place, and Move as a folder list", async () => {
    state.params = new URLSearchParams("folder=House");
    render(<ResourcesPage />);
    fireEvent.contextMenu(screen.getByRole("button", { name: "Rush budget" }));
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Who can see" }),
    );
    expect(state.push).toHaveBeenCalledWith(
      "/documents?folder=House&access=doc-8",
    );
    fireEvent.contextMenu(screen.getByRole("button", { name: "Rush budget" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Move" }));
    const dialog = screen.getByRole("dialog", { name: "Move to folder" });
    // Where it is already isn't offered; the top is, with what it does.
    expect(within(dialog).queryByRole("button", { name: "House" })).toBeNull();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Top of Documents" }),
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
    fireEvent.contextMenu(screen.getByRole("button", { name: "Rush budget" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Move" }));
    await userEvent.click(
      screen.getByRole("button", { name: "Top of Documents" }),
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

  it("opens Who can see and edit on a top-level folder its maker manages (#7891)", async () => {
    state.createFolder.mockImplementation((_body, { onSuccess }) =>
      onSuccess(folderRow("Rush", { id: "f-rush", my_level: "manage" })),
    );
    render(<ResourcesPage />);
    await userEvent.click(screen.getByRole("button", { name: "New folder" }));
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
    state.foldersFetching = true;
    const { rerender } = render(<ResourcesPage />);
    expect(
      screen.getByRole("status", { name: ACCESS_WORDS.loading }),
    ).toBeInTheDocument();
    expect(screen.queryByText(RESOURCES_WORDS.noSuchFolder)).toBeNull();
    // Once read, a folder that still isn't there says so.
    state.foldersFetching = false;
    rerender(<ResourcesPage />);
    expect(screen.getByText(RESOURCES_WORDS.noSuchFolder)).toBeInTheDocument();
  });

  it("just opens a top-level folder its maker can't manage", async () => {
    state.createFolder.mockImplementation((_body, { onSuccess }) =>
      onSuccess(folderRow("Rush", { id: "f-rush", my_level: "edit" })),
    );
    render(<ResourcesPage />);
    await userEvent.click(screen.getByRole("button", { name: "New folder" }));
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
          name: "Top of Documents",
        },
      ),
    );
    expect(state.move).toHaveBeenCalledWith(
      { document_ids: ["doc-7", "doc-8"], folder: null },
      expect.anything(),
    );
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
    fireEvent.contextMenu(screen.getByRole("button", { name: "Rush budget" }));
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

describe("Who can see and edit (3C9)", () => {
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
});

describe("Google Drive (3C11)", () => {
  const connection = {
    folder_id: "d-root",
    folder_name: "Chapter files",
    folder_url: "https://drive.google.com/drive/folders/d-root",
    status: "active",
    last_synced_at: null,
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
    expect(screen.queryByText(/^Synced /)).toBeNull();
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
    ["Drive up to date", {}, "current", "fr:text-ok"],
    ["Copying from Drive", { syncing: true }, "copying", "fr:text-warn"],
    [
      "Drive folder unreachable",
      { status: "no_access" },
      "lost",
      "fr:text-bad",
    ],
  ] as const)(
    "marks the symbol's corner by its state: %s (#8631)",
    (name, patch, mark, tone) => {
      state.data = resources(officerLibrary());
      state.drive = {
        available: true,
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
      expect(button).not.toHaveClass(tone);
      expect(button.firstElementChild).toHaveClass(tone);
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

  it("shows no symbol to a member who doesn't manage documents", () => {
    state.data = resources({ ...officerLibrary(), manages: false });
    state.drive = {
      available: true,
      service_account_email: null,
      picker: null,
      connection,
    };
    render(<ResourcesPage />);
    expect(screen.queryByRole("button", { name: /Google Drive/ })).toBeNull();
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
  it("shows three changed lately, then all of them", async () => {
    state.data = resources(changedLatelyLibrary());
    render(<ResourcesPage />);
    const changed = () =>
      within(section("Changed lately")).getAllByRole("listitem");
    expect(changed()).toHaveLength(3);
    await userEvent.click(screen.getByRole("button", { name: /^Show all/ }));
    expect(changed().length).toBeGreaterThan(3);
    await userEvent.click(screen.getByRole("button", { name: "Show fewer" }));
    expect(changed()).toHaveLength(3);
  });

  it("shows seven results, then all of them", async () => {
    state.data = resources(changedLatelyLibrary());
    render(<ResourcesPage />);
    await userEvent.type(
      screen.getByPlaceholderText("Search 9 documents"),
      "budget",
    );
    const list = () =>
      screen
        .getByRole("heading", { name: "9 documents" })
        .closest("section")!
        .querySelectorAll("[role=listitem]");
    expect(list()).toHaveLength(7);
    await userEvent.click(screen.getByRole("button", { name: "Show all 9" }));
    expect(list()).toHaveLength(9);
  });
});

describe("Minutes as one dated list (R7Find)", () => {
  beforeEach(() => {
    state.data = resources(r7FindLibrary());
    state.params = new URLSearchParams("folder=Minutes");
    state.meetings = r7FindMeetings();
    state.toWrite = r7FindToWrite();
  });

  it("lists every minutes newest first, the day in each title, series folders flattened", () => {
    render(<ResourcesPage />);
    expect(
      within(section("Posted"))
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual([
      "Chapter, Sunday, November 29",
      "Cabinet Meeting, Monday, November 23",
    ]);
    expect(
      screen.getByText("6 decisions · 18 action items"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("3 decisions · 9 action items"),
    ).toBeInTheDocument();
    // Its minutes are in the one list; the series folder keeps its row, and
    // its menu, under Series.
    expect(
      within(section("Series")).getByRole("button", { name: "Chapter" }),
    ).toBeInTheDocument();
    // Whatever else is in the folder stays under the list.
    expect(
      within(section("Files")).getByRole("button", {
        name: "Spring minutes.pdf",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText("Search in Minutes"),
    ).toBeInTheDocument();
  });

  it("shows what the minutes said under a posted or draft row, never under one with none (#5680)", () => {
    render(<ResourcesPage />);
    expect(
      within(section("Posted")).getByText("Formal moved to the Saturday"),
    ).toBeInTheDocument();
    const waiting = section("Drafts");
    expect(
      within(waiting).getByText("Dues vote waits for the budget"),
    ).toBeInTheDocument();
    // The row's facts come first, then the gist.
    const posted = within(section("Posted")).getByText(
      "6 decisions · 18 action items",
    );
    expect(
      posted.compareDocumentPosition(
        screen.getByText("Formal moved to the Saturday"),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Cabinet's minutes on the 23rd say nothing in short: no line is drawn.
    expect(
      within(section("Posted")).getAllByText(/Formal moved|Dues vote/),
    ).toHaveLength(1);
  });

  it("finds November 29's in two presses: Minutes, then the row, at its meeting", async () => {
    state.params = new URLSearchParams();
    const { unmount } = render(<ResourcesPage />);
    await userEvent.click(screen.getByRole("button", { name: "Minutes" }));
    expect(state.push).toHaveBeenCalledWith("/documents?folder=Minutes");
    unmount();
    state.params = new URLSearchParams("folder=Minutes");
    render(<ResourcesPage />);
    expect(
      screen.getByRole("link", { name: "Chapter, Sunday, November 29" }),
    ).toHaveAttribute("href", "/events?event=event-m-29");
  });

  it("puts drafts and meetings with none under Drafts", async () => {
    state.startMinutes.mockResolvedValue({
      id: "m-new",
      eventName: "Recruitment Committee",
      existing: false,
    });
    render(<ResourcesPage />);
    const waiting = section("Drafts");
    expect(
      within(waiting).getByRole("link", {
        name: "Cabinet Meeting, Monday, November 30",
      }),
    ).toHaveAttribute("href", "/events?minutes=m-30");
    expect(
      within(waiting).getByText("Tess Vaughn is drafting"),
    ).toBeInTheDocument();
    expect(
      within(waiting).getByRole("link", {
        name: "Recruitment Committee, Tuesday, December 1",
      }),
    ).toHaveAttribute("href", "/events?event=event-dec-1");
    await userEvent.click(
      within(waiting).getByRole("button", { name: "Write minutes" }),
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
    const write = screen.getByRole("button", { name: "Write minutes" });
    fireEvent.click(write);
    fireEvent.click(write);
    expect(state.startMinutes).toHaveBeenCalledTimes(1);
    finish({ id: "m-new", eventName: "x", existing: false });
    await screen.findByRole("button", { name: "Write minutes" });
    const { MinutesStartError } = await import("@repo/hooks/start-minutes");
    state.startMinutes.mockRejectedValueOnce(
      new MinutesStartError("Already started", true),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Write minutes" }),
    );
    expect(state.rereadMinutes).toHaveBeenCalled();
  });

  it("opens minutes from anywhere in Resources at their meeting, and copies their own link", async () => {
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
          // Filed yesterday, so Changed lately lists it.
          created_at: new Date(2026, 11, 7, 12).toISOString(),
        },
      ],
    });
    render(<ResourcesPage />);
    // Changed lately lists the minutes row; its press goes through the menu.
    await userEvent.click(
      screen.getAllByRole("button", { name: "Chapter" })[0]!,
    );
    expect(state.push).toHaveBeenCalledWith("/events?event=event-m-29");
  });

  it("filters by meeting type from the header's Filter, never a switch over the list", async () => {
    render(<ResourcesPage />);
    expect(screen.queryByRole("radiogroup")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /^Filter/ }));
    await userEvent.click(screen.getByRole("button", { name: /Meetings/ }));
    await userEvent.click(
      await screen.findByRole("option", { name: "Exec 2" }),
    );
    expect(
      screen.queryByRole("link", { name: "Chapter, Sunday, November 29" }),
    ).toBeNull();
    expect(
      screen.getByRole("link", {
        name: "Cabinet Meeting, Monday, November 23",
      }),
    ).toBeInTheDocument();
    // The chip says what is on, and its X puts it back.
    await userEvent.click(
      screen.getByRole("button", { name: "Remove filter Meetings: Exec" }),
    );
    expect(
      screen.getByRole("link", { name: "Chapter, Sunday, November 29" }),
    ).toBeInTheDocument();
  });

  it("searches the titles and the In short line only", async () => {
    render(<ResourcesPage />);
    fireEvent.change(screen.getByPlaceholderText("Search in Minutes"), {
      target: { value: "formal" },
    });
    expect(
      await screen.findByRole("link", { name: "Chapter, Sunday, November 29" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", {
        name: "Cabinet Meeting, Monday, November 23",
      }),
    ).toBeNull();
    // The meta line's words are not searched; the folder's files' names are.
    fireEvent.change(screen.getByPlaceholderText("Search in Minutes"), {
      target: { value: "decisions" },
    });
    expect(await screen.findByText("Nothing here matches")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Search in Minutes"), {
      target: { value: "spring" },
    });
    expect(
      await screen.findByRole("button", { name: "Spring minutes.pdf" }),
    ).toBeInTheDocument();
  });

  // Today's Minutes view (3C13, #7305): `/meetings`, a meeting's way back
  // and New's New minutes all write `/documents?type=minutes`.
  it("lands today's Minutes view, `type=minutes`, on the one list of every series", () => {
    state.params = new URLSearchParams("type=minutes");
    render(<ResourcesPage />);
    expect(
      within(section("Posted"))
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual([
      "Chapter, Sunday, November 29",
      "Cabinet Meeting, Monday, November 23",
    ]);
    expect(
      screen.getByPlaceholderText("Search in Minutes"),
    ).toBeInTheDocument();
    expect(state.replace).not.toHaveBeenCalled();
  });

  it("starts the top clean after a search in `type=minutes`'s Minutes", () => {
    state.params = new URLSearchParams("type=minutes");
    const view = render(<ResourcesPage />);
    fireEvent.change(screen.getByPlaceholderText("Search in Minutes"), {
      target: { value: "spring" },
    });
    state.params = new URLSearchParams();
    view.rerender(<ResourcesPage />);
    const field = screen.getByRole("searchbox") as HTMLInputElement;
    expect(field.value).toBe("");
  });

  it('puts New folder and New minutes in the header\'s "..." for an exec who may do both (#7900)', async () => {
    state.permissions = ["meetings:record"];
    state.params = new URLSearchParams();
    state.data = resources(officerLibrary());
    render(<ResourcesPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "More for Resources" }),
    );
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["New folder", "New minutes"]);
    await userEvent.click(
      screen.getByRole("menuitem", { name: "New minutes" }),
    );
    expect(state.push).toHaveBeenCalledWith(
      "/documents?type=minutes&new=minutes",
    );
  });

  it("gives a manager who doesn't record minutes New folder as its own button", () => {
    state.params = new URLSearchParams();
    state.data = resources(officerLibrary());
    render(<ResourcesPage />);
    expect(
      screen.queryByRole("button", { name: "More for Resources" }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "New folder" }),
    ).toBeInTheDocument();
  });

  // New minutes (#7713): New's row, today's `/meetings?new=1` and the
  // Minutes folder's "..." all open `type=minutes&new=minutes`.
  it("opens New minutes from `new=minutes`, and Back replaces the mark", async () => {
    state.permissions = ["meetings:record"];
    state.params = new URLSearchParams("type=minutes&new=minutes");
    render(<ResourcesPage />);
    expect(state.replace).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "New minutes pane" }),
    );
    expect(state.replace).toHaveBeenCalledWith("/documents?type=minutes");
  });

  it("leaves `new=minutes` on the Minutes list for a member who doesn't record minutes", () => {
    state.params = new URLSearchParams("type=minutes&new=minutes");
    render(<ResourcesPage />);
    expect(screen.queryByText("New minutes pane")).toBeNull();
    expect(
      screen.getByPlaceholderText("Search in Minutes"),
    ).toBeInTheDocument();
    // Never Upload either: the mark names minutes.
    expect(state.replace).not.toHaveBeenCalled();
  });

  it("offers New minutes in the Minutes folder as its own button to whoever records them", async () => {
    state.permissions = ["meetings:record"];
    state.params = new URLSearchParams("type=minutes");
    render(<ResourcesPage />);
    // New minutes is the Minutes folder's one header action: its own
    // button, never a menu holding one row (#7900).
    expect(
      screen.queryByRole("button", { name: "More for Resources" }),
    ).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /New minutes/ }));
    expect(state.push).toHaveBeenCalledWith(
      "/documents?type=minutes&new=minutes",
    );
  });

  it("draws a series folder's address as the list for that series", () => {
    state.params = new URLSearchParams("folder=Minutes / Chapter");
    render(<ResourcesPage />);
    expect(
      within(section("Posted"))
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Chapter, Sunday, November 29"]);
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

  it("keeps Upload beside New minutes in an empty folder (#9088)", () => {
    state.data = resources({
      folders: [folderRow("Minutes", { minutes_series_key: "root" })],
      documents: [],
    });
    state.meetings = [];
    state.toWrite = [];
    render(<ResourcesPage />);
    expect(screen.getAllByRole("button", { name: "Upload" })).toHaveLength(1);
  });
});
