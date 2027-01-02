import { useSyncExternalStore, type ReactNode } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
} from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACCESS_WORDS,
  BACKWORK_UPLOAD_WORDS,
  BACKWORK_WORDS,
  DRIVE_STATUS_WORDS,
  FrappClientProvider,
  RESOURCES_WORDS,
  UPLOAD_WORDS,
  type ActivityMinutesToWrite,
  type MeetingSummary,
  type ResourcesData,
} from "@repo/hooks";
import {
  BACKWORK_MIDTERM,
  houseFileRow,
  namedFolderRow,
  r7FindLibrary,
  r7FindMeetings,
  r7FindToWrite,
  resourcesDataFixture,
} from "@repo/hooks/resources-fixtures";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import { pickedFiles } from "@repo/hooks/picked-files";
import { sayLateFailuresWith } from "@repo/hooks/use-failure-line";
import { NEW_MINUTES_WORDS } from "@repo/hooks/new-minutes";
import { backworkFileWebHref } from "@repo/validation";
import { Link } from "@repo/ui/web/page-move";
import { goBack, goForward, inShell, shown, spotOf } from "@/tests/in-shell";
import { recordAt } from "../shell/opens-as";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { BackworkFileRecord } from "./backwork/backwork-file-record";
import { BackworkUploadPage } from "./backwork/backwork-upload-page";
import { DriveRecord } from "./drive-settings";
import { NewMinutesRecord } from "./new-minutes";
import { PermissionsRecord } from "./resource-access";
import { FileRecord } from "./resource-file";
import { UploadRecord } from "./resource-upload";
import { ResourcesPage } from "./resources-page";

/**
 * Where each thing in Resources opens and what the way back from it is, in
 * the shell's own panes: pressed as a member would, over the page it was
 * pressed on.
 */

const NOW = new Date(2026, 11, 8, 12, 0);

const state = vi.hoisted(() => ({
  data: null as unknown,
  permissions: [] as string[],
  meetings: [] as MeetingSummary[],
  toWrite: [] as ActivityMinutesToWrite[],
  backwork: [] as unknown[],
  fileReads: undefined as "failed" | undefined,
  drive: undefined as unknown,
  made: undefined as unknown,
  rereadMinutes: () => {},
  startMinutes: vi.fn(),
  deleteFile: vi.fn(),
  confirmUpload: vi.fn(),
  addLink: vi.fn(),
  /** What renaming or deleting a folder does to the library. */
  folderWritten: () => {},
  clearFailure: vi.fn(),
  follows: new Set<() => void>(),
  setLevels: vi.fn(async (): Promise<unknown> => null),
  toast: vi.fn(),
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
  clearFailure: state.clearFailure,
}));

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("../shell/read-only-row", () => ({ ReadOnlyRow: () => null }));
vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: { permissions: state.permissions, enabledModules: {} },
    places: new Set(),
  }),
}));
vi.mock("@repo/hooks/shell-look", async () => ({
  useShellLook: (await import("../shell/use-shell-access")).useShellAccess,
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false, chatOnly: false }),
}));
vi.mock("../chat/send-in-chat-picker", () => ({
  SendInChatPicker: () => null,
}));
vi.mock("../ui/pdf", () => ({
  loadPdfJs: async () => ({}),
  openPdf: () => new Promise(() => {}),
  drawPdfPage: vi.fn(),
  destroyPdf: async () => {},
  releaseCanvas: vi.fn(),
}));
vi.mock("@/lib/shell-cache/use-kept-copy", () => ({
  useKeepLastMeeting: () => () => {},
}));
vi.mock("@/lib/auth/use-auth-user-id", () => ({ useAuthUserId: () => "u1" }));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: false }),
}));
vi.mock("@repo/hooks/document-file-upload", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  putDocumentFile: async () => "documents/a-file",
}));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChatOnly: () => false,
  useMeetingsOn: () => true,
}));
vi.mock("@repo/hooks/use-meetings", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMeetings: () => ({ data: state.meetings, refetch: vi.fn() }),
}));
vi.mock("@repo/hooks/use-events", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useEvents: () => ({ data: [], isError: false, refetch: vi.fn() }),
}));
vi.mock("@repo/hooks/use-event-types", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useEventTypeColours: () => ({ colourOf: () => "plain", settled: true }),
}));
vi.mock("@repo/hooks/start-minutes", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useStartMinutes: () => ({ start: state.startMinutes, isPending: false }),
}));
vi.mock("@repo/hooks/use-documents", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-document-reads")).documentReadMocks(state),
}));
vi.mock("@repo/hooks/use-backwork", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/resources-fixtures")).backworkMocks(state),
  useBackworkDrafts: () => ({ data: [] }),
  useBackworkResource: () => ({
    data: { downloadUrl: "https://files.test/m.pdf" },
    isError: false,
    isFetching: false,
  }),
}));
vi.mock("@repo/hooks", async (importOriginal) => {
  const { minutesListMocks } = await import("@repo/hooks/resources-fixtures");
  const done =
    (answer: () => unknown, tell?: (body: unknown) => void) => () => ({
      isPending: false,
      mutate: (
        body: unknown,
        options?: { onSuccess?: (data: unknown) => void },
      ) => {
        tell?.(body);
        options?.onSuccess?.(answer());
      },
      mutateAsync: async (body: unknown) => {
        tell?.(body);
        return answer();
      },
    });
  return {
    ...(await importOriginal<object>()),
    ...minutesListMocks(state, () => null),
    useNowDate: () => NOW,
    useResourcesData: () =>
      useSyncExternalStore(
        (listener) => {
          state.follows.add(listener);
          return () => void state.follows.delete(listener);
        },
        () => state.data,
      ),
    useGoogleDriveStatus: () => ({ data: state.drive }),
    useMyPermissions: () => ({ data: { permissions: state.permissions } }),
    useDriveSettings: () => ({
      manages: true,
      rootFolder: null,
      status: { isPending: false, isError: false },
      available: true,
      connection: null,
      value: null,
    }),
    useDocumentAccessOptions: () => ({
      data: {
        options: [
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
        always: [],
        kept_tiers: [],
        outranking: [],
      },
      isSuccess: true,
    }),
    useSetDocumentAccess: done(() => null),
    useSetFolderLevels: () => useMutation({ mutationFn: state.setLevels }),
    useCreateDocumentFolder: done(() => state.made),
    useDeleteDocument: done(() => null, state.deleteFile),
    useDeleteDocumentFolder: done(
      () => null,
      () => state.folderWritten(),
    ),
    useUpdateDocumentFolder: done(
      () => null,
      () => state.folderWritten(),
    ),
    useGoogleDriveLinkInfo: () => ({
      data: { available: true, service_account_email: null },
    }),
    useAddGoogleDriveLink: () => ({ mutateAsync: state.addLink }),
    useRequestDocumentUploadUrl: () => ({ mutateAsync: vi.fn() }),
    useConfirmDocumentUpload: () => ({ mutateAsync: state.confirmUpload }),
  };
});

const HOUSE = namedFolderRow("House", { my_level: "manage", my_can_add: true });
const KITCHEN = namedFolderRow("House / Kitchen", { my_level: "manage" });
const BUDGET = houseFileRow("d-budget", "Rush budget", {
  my_level: "manage",
} as object);

/** Synced an hour ago by the real clock, which the Drive symbol reads. */
const DRIVE = {
  available: true,
  service_account_email: null,
  picker: null,
  connection: {
    folder_id: "d-root",
    folder_name: "Chapter files",
    folder_url: "https://drive.google.com/drive/folders/d-root",
    status: "active",
    connected_at: new Date(Date.now() - 90_000_000).toISOString(),
    last_synced_at: new Date(Date.now() - 3_600_000).toISOString(),
    synced_count: 494,
    skipped_count: 0,
    folders_left_out: 0,
    syncing: false,
    who_can_see: null,
  },
};

const library = (over: Partial<ResourcesData> = {}): ResourcesData =>
  resourcesDataFixture({
    folders: [HOUSE, KITCHEN],
    documents: [BUDGET, houseFileRow("d-bylaws", "Bylaws")],
    viewer: { manages: true, uploads: true },
    over,
  });

/** A page of another area: its name, and what it links to. */
function Other({ name, links = [] }: { name: string; links?: string[] }) {
  return (
    <Pane>
      <PaneHeader title={name} />
      <p>{`${name} page`}</p>
      {links.map((href) => (
        <Link key={href} href={href}>{`To ${href}`}</Link>
      ))}
    </Pane>
  );
}

const CLASS = "/documents?view=backwork&class=MATH+1010";
const CHAT_LINKS = [
  "/documents?folder=House%20%2F%20Kitchen",
  "/documents?document=d-budget",
  backworkFileWebHref("bw-1"),
];

function Drawn({ address }: { address: string }) {
  switch (recordAt(address)?.kind) {
    case "file":
      return <FileRecord />;
    case "backwork-file":
      return <BackworkFileRecord />;
    case "permissions":
      return <PermissionsRecord />;
    case "upload":
      return <UploadRecord />;
    case "drive-settings":
      return <DriveRecord />;
    case "drive-access":
      return <Other name="Review access in Drive" />;
    case "new-minutes":
      return <NewMinutesRecord />;
    case "import-folder":
      return <Other name="Import" />;
    case "minutes":
      return <Other name="Minutes read" />;
    case "edit-minutes":
      return <Other name="Minutes editor" />;
    case "event":
      return <Other name="Event" />;
  }
  if (address.startsWith("/chat")) {
    return <Other name="Chat" links={CHAT_LINKS} />;
  }
  return address.startsWith("/backwork/upload") ? (
    <BackworkUploadPage />
  ) : (
    <ResourcesPage />
  );
}

/** Nothing this spec doesn't stand in for ever answers. */
const client = new Proxy({}, { get: () => () => new Promise(() => {}) });

function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <FrappClientProvider client={client as never} chapterId="c1">
        {children}
      </FrappClientProvider>
    </QueryClientProvider>
  );
}

/** The library is read again. */
const reread = (data: ResourcesData) => {
  state.data = data;
  state.follows.forEach((listener) => listener());
};

const open = (at: string) =>
  inShell({
    at,
    draw: ({ address }) => <Drawn address={address} />,
    wrapper: Providers,
  });

const press = async (
  role: "button" | "link" | "menuitem",
  name: string | RegExp,
) => userEvent.click(await screen.findByRole(role, { name }));
const fromMenuOf = async (row: RegExp, item: string) => {
  fireEvent.contextMenu(screen.getByRole("link", { name: row }));
  await press("menuitem", item);
};
/** Opens More in the header of the pane with this name on top. */
const openMenuIn = (title: string) =>
  userEvent.click(
    within(
      screen.getByRole("heading", { level: 1, name: title }).closest("header")!,
    ).getByRole("button", { name: `More for ${title}` }),
  );
/** Where the pane with this name on top stands. */
const pane = (title: string) =>
  spotOf(screen.queryByRole("heading", { level: 1, name: title }));
const list = (row: RegExp) => spotOf(screen.queryByRole("link", { name: row }));

/** Whether its row is the one held lit. */
const lit = (row: RegExp) =>
  screen.getByRole("link", { name: row }).closest('[aria-current="true"]') !==
  null;

beforeEach(() => {
  state.data = library();
  state.permissions = [];
  state.meetings = [];
  state.toWrite = [];
  state.fileReads = undefined;
  state.backwork = [BACKWORK_MIDTERM];
  state.drive = undefined;
  state.startMinutes.mockReset();
  state.deleteFile.mockReset();
  state.confirmUpload.mockReset();
  state.addLink.mockReset();
  state.clearFailure.mockReset();
  state.folderWritten = () => {};
  state.toast.mockReset();
});
afterEach(() => {
  cleanup();
  dropAllKeptDrafts();
});

describe("a file", () => {
  it("takes the middle, its folder at the side with its row lit, and an arrow named for it", async () => {
    open("/documents?folder=House");
    await press("link", /^Rush budget/);
    await waitFor(() => expect(pane("Rush budget")).toBe("middle"));
    expect(pane("House")).toBe("side");
    expect(list(/^Bylaws/)).toBe("side");
    expect(lit(/^Rush budget/)).toBe(true);
    expect(lit(/^Bylaws/)).toBe(false);
    await press("button", "Back to House");
    await waitFor(() => expect(pane("Rush budget")).toBeNull());
    expect(list(/^Bylaws/)).toBe("middle");
    expect(shown().over).toBeNull();
  });

  it("gives its place to the next one pressed beside it, so Back is still the folder", async () => {
    open("/documents?folder=House");
    await press("link", /^Rush budget/);
    await waitFor(() => expect(pane("Rush budget")).toBe("middle"));
    await press("link", /^Bylaws/);
    await waitFor(() => expect(pane("Bylaws")).toBe("middle"));
    await goBack();
    await waitFor(() => expect(pane("Bylaws")).toBeNull());
    expect(shown().address).toBe("/documents?folder=House");
  });

  it("opens beside the conversation it was sent in, and goes back to it", async () => {
    open("/chat?channel=c1");
    await press("link", "To /documents?document=d-budget");
    await waitFor(() => expect(pane("Rush budget")).toBe("middle"));
    expect(spotOf(screen.getByText("Chat page"))).toBe("side");
    await press("button", "Back to Chat");
    await waitFor(() => expect(pane("Rush budget")).toBeNull());
  });

  it("says once that it didn't load, not for the list kept under it too", async () => {
    const down = { statusCode: 503, message: "down" };
    state.data = {
      ...library(),
      index: null,
      still: library().index,
      failed: true,
      error: down,
      unread: { error: down, retrying: false, retry: vi.fn() },
    };
    state.fileReads = "failed";
    open("/documents?document=d-budget");
    expect(
      await screen.findByText(RESOURCES_WORDS.cantShowFile),
    ).toBeInTheDocument();
    expect(state.toast).not.toHaveBeenCalled();
    cleanup();
    // The same list in sight does say it.
    open("/documents");
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: RESOURCES_WORDS.cantLoad }),
      ),
    );
  });

  it("closes to the folder once it is deleted from its own menu", async () => {
    open("/documents?folder=House");
    await press("link", /^Rush budget/);
    await waitFor(() => expect(pane("Rush budget")).toBe("middle"));
    await openMenuIn("Rush budget");
    await press("menuitem", "Delete");
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Delete",
      }),
    );
    expect(state.deleteFile).toHaveBeenCalledWith("d-budget");
    await waitFor(() => expect(pane("Rush budget")).toBeNull());
    expect(list(/^Bylaws/)).toBe("middle");
  });
});

describe("a folder", () => {
  it("is a level of Resources, with no X on it or on any other", async () => {
    state.permissions = ["backwork:upload"];
    for (const at of ["/documents", "/documents?folder=House", CLASS]) {
      open(at);
      expect(screen.queryByRole("button", { name: /^Close/ })).toBeNull();
      cleanup();
    }
  });

  it("opened from a chat goes up inside its pane, and its arrow goes back to the chat", async () => {
    open("/chat?channel=c1");
    await press("link", "To /documents?folder=House%20%2F%20Kitchen");
    const path = await screen.findByRole("navigation", { name: "Resources" });
    expect(spotOf(path)).toBe("middle");
    expect(spotOf(screen.getByText("Chat page"))).toBe("side");
    await userEvent.click(within(path).getByRole("link", { name: "House" }));
    await waitFor(() => expect(list(/^Bylaws/)).toBe("middle"));
    expect(spotOf(screen.getByText("Chat page"))).toBe("side");
    await press("button", "Back to Chat");
    await waitFor(() => expect(list(/^Bylaws/)).toBeNull());
    expect(shown()).toMatchObject({ address: "/chat?channel=c1", over: null });
  });

  it("goes up once it is deleted", async () => {
    open("/documents?folder=House%20%2F%20Kitchen");
    await press("button", "More for Kitchen");
    await press("menuitem", "Delete");
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Delete",
      }),
    );
    await waitFor(() =>
      expect(shown().address).toBe("/documents?folder=folder-House"),
    );
  });
});

describe("a question about a folder", () => {
  it.each(["Rename", "Delete"])(
    "closes as the browser's Back leaves the folder: %s",
    async (asks) => {
      open("/documents");
      await press("link", /^House/);
      await press("button", "More for House");
      await press("menuitem", asks);
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      await goBack();
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(shown()).toMatchObject({ address: "/documents", over: null });
    },
  );
});

describe("Permissions", () => {
  /** A folder inside another is headed by its path, so the pane is asked for. */
  const openMoreIn = (title: string) =>
    userEvent.click(
      within(screen.getByRole("group", { name: title })).getByRole("button", {
        name: `More for ${title}`,
      }),
    );
  /** Deletes what the pane with this name on top shows. */
  const removeIn = async (title: string) => {
    await openMoreIn(title);
    await press("menuitem", "Delete");
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Delete",
      }),
    );
  };
  const permissionsIn = async (title: string) => {
    await openMoreIn(title);
    await press("menuitem", "Permissions");
    await waitFor(() => expect(pane(ACCESS_WORDS.title)).toBe("side"));
  };

  // The list still has what was deleted until it is read again.
  it("leave with the folder they are for, before the list is read again", async () => {
    open("/documents?folder=folder-House%20%2F%20Kitchen");
    await permissionsIn("Kitchen");
    await removeIn("Kitchen");
    await waitFor(() => expect(pane(ACCESS_WORDS.title)).toBeNull());
    expect(shown().address).toBe("/documents?folder=folder-House");
  });

  it("leave with the file they are for, before the list is read again", async () => {
    open("/documents?folder=House");
    await press("link", /^Rush budget/);
    await waitFor(() => expect(pane("Rush budget")).toBe("middle"));
    await permissionsIn("Rush budget");
    await removeIn("Rush budget");
    await waitFor(() => expect(pane(ACCESS_WORDS.title)).toBeNull());
    await waitFor(() => expect(pane("Rush budget")).toBeNull());
    expect(list(/^Bylaws/)).toBe("middle");
  });

  it("stand beside the list they were opened from, and close once saved", async () => {
    open("/documents?folder=House");
    await fromMenuOf(/^Rush budget/, "Permissions");
    await waitFor(() => expect(pane(ACCESS_WORDS.title)).toBe("side"));
    expect(list(/^Bylaws/)).toBe("middle");
    await userEvent.click(screen.getByRole("radio", { name: /Only these/ }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Treasurer" }));
    await press("button", RESOURCES_WORDS.save);
    await waitFor(() => expect(pane(ACCESS_WORDS.title)).toBeNull());
    expect(shown().address).toBe("/documents?folder=House");
  });

  it("stand beside the open file they are for", async () => {
    open("/documents?document=d-budget");
    await openMenuIn("Rush budget");
    await press("menuitem", "Permissions");
    await waitFor(() => expect(pane(ACCESS_WORDS.title)).toBe("side"));
    expect(pane("Rush budget")).toBe("middle");
    await press("button", `Close ${ACCESS_WORDS.title}`);
    await waitFor(() => expect(pane(ACCESS_WORDS.title)).toBeNull());
    expect(pane("Rush budget")).toBe("middle");
  });

  it("open at the side for a folder just made, and wait for the list to have it", async () => {
    state.made = namedFolderRow("Rush", { id: "f-rush", my_level: "manage" });
    open("/documents");
    await press("button", RESOURCES_WORDS.addFiles);
    await press("menuitem", "New folder");
    const dialog = screen.getByRole("dialog");
    await userEvent.type(within(dialog).getByRole("textbox"), "Rush");
    state.data = library({ retrying: true });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "New folder" }),
    );
    await waitFor(() => expect(pane(ACCESS_WORDS.title)).toBe("side"));
    expect(
      screen.getByRole("status", { name: ACCESS_WORDS.loading }),
    ).toBeInTheDocument();
    expect(list(/^House/)).toBe("middle");
  });

  /** Upload takes their place, and they are opened again. */
  const leaveAndReturn = async (row: RegExp) => {
    await press("button", "Upload");
    await waitFor(() => expect(pane(ACCESS_WORDS.title)).toBeNull());
    await fromMenuOf(row, "Permissions");
    await waitFor(() => expect(pane(ACCESS_WORDS.title)).toBe("side"));
  };
  /** The X asks before the changes go, and Discard lets them. */
  const xAsks = async () => {
    await press("button", `Close ${ACCESS_WORDS.title}`);
    await press("button", "Keep editing");
    expect(pane(ACCESS_WORDS.title)).toBe("side");
    await press("button", `Close ${ACCESS_WORDS.title}`);
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Discard",
      }),
    );
    await waitFor(() => expect(pane(ACCESS_WORDS.title)).toBeNull());
  };

  it("keep a file's changes when something else takes their place, until the X has asked", async () => {
    open("/documents?folder=House");
    await fromMenuOf(/^Rush budget/, "Permissions");
    await userEvent.click(
      await screen.findByRole("radio", { name: /Only these/ }),
    );
    await userEvent.click(screen.getByRole("checkbox", { name: "Treasurer" }));
    await leaveAndReturn(/^Rush budget/);
    expect(screen.getByText("Draft restored")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Treasurer" })).toBeChecked();
    await xAsks();
    await fromMenuOf(/^Rush budget/, "Permissions");
    expect(
      await screen.findByRole("radio", { name: /Same as its folder/ }),
    ).toBeChecked();
    // With nothing changed there is nothing to ask about.
    await press("button", `Close ${ACCESS_WORDS.title}`);
    await waitFor(() => expect(pane(ACCESS_WORDS.title)).toBeNull());
  });

  it("keep a folder's changes the same way, and Discard goes back to who has it now", async () => {
    open("/documents?folder=House");
    const level = () => screen.getByRole("button", { name: /^Treasurer/ });
    await fromMenuOf(/^Kitchen/, "Permissions");
    await waitFor(() => expect(pane(ACCESS_WORDS.title)).toBe("side"));
    const before = level().textContent;
    await userEvent.click(level());
    await userEvent.click(screen.getByRole("option", { name: /Can edit/ }));
    await leaveAndReturn(/^Kitchen/);
    expect(level()).toHaveTextContent("Can edit");
    await press("button", "Discard");
    expect(level().textContent).toBe(before);
    expect(screen.queryByText("Draft restored")).toBeNull();
    await userEvent.click(level());
    await userEvent.click(screen.getByRole("option", { name: /Can edit/ }));
    await xAsks();
  });

  it("leave a save going when the X is pressed, and keep its changes until it has landed", async () => {
    let fail: () => void = () => undefined;
    state.setLevels.mockReturnValueOnce(
      new Promise((_, reject) => {
        fail = () => reject(new TypeError("Failed to fetch"));
      }),
    );
    open("/documents?folder=House");
    const level = () => screen.getByRole("button", { name: /^Treasurer/ });
    await fromMenuOf(/^Kitchen/, "Permissions");
    await waitFor(() => expect(pane(ACCESS_WORDS.title)).toBe("side"));
    await userEvent.click(level());
    await userEvent.click(screen.getByRole("option", { name: /Can edit/ }));
    await press("button", "Save");
    await waitFor(() => expect(state.setLevels).toHaveBeenCalledOnce());
    await press("button", `Close ${ACCESS_WORDS.title}`);
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(pane(ACCESS_WORDS.title)).toBeNull());
    await act(async () => fail());
    await fromMenuOf(/^Kitchen/, "Permissions");
    await waitFor(() => expect(pane(ACCESS_WORDS.title)).toBe("side"));
    expect(level()).toHaveTextContent("Can edit");
  });

  it("leave for someone who can't set them", async () => {
    state.data = library();
    open("/documents?folder=House&access=f-gone");
    await waitFor(() =>
      expect(shown()).toMatchObject({
        address: "/documents?folder=House",
        over: null,
      }),
    );
  });
});

describe("the forms", () => {
  it("Upload stands beside the folder, and so does Import in its place", async () => {
    open("/documents?folder=House");
    await press("button", "Upload");
    await waitFor(() => expect(pane("Upload")).toBe("side"));
    expect(list(/^Bylaws/)).toBe("middle");
    await press("button", "Import a folder");
    await waitFor(() => expect(pane("Import")).toBe("side"));
    await press("button", "Close Import");
    await waitFor(() => expect(pane("Import")).toBeNull());
    expect(shown().address).toBe("/documents?folder=House");
  });

  it("New minutes stands beside the meetings, and the editor then takes the middle over them", async () => {
    state.data = resourcesDataFixture(r7FindLibrary());
    state.permissions = ["meetings:record"];
    state.startMinutes.mockResolvedValue({ id: "m-new", existing: false });
    open("/documents?type=minutes");
    await press("button", "New minutes");
    await waitFor(() => expect(pane("New minutes")).toBe("side"));
    await press("button", NEW_MINUTES_WORDS.noMeeting);
    await waitFor(() => expect(pane("Minutes editor")).toBe("middle"));
    expect(shown()).toMatchObject({
      address: "/events?minutes=m-new",
      over: { address: "/documents?type=minutes", over: null },
    });
  });

  it("New minutes leaves for someone who doesn't record them", async () => {
    open("/documents?type=minutes&new=minutes");
    await waitFor(() =>
      expect(shown()).toMatchObject({
        address: "/documents?type=minutes",
        over: null,
      }),
    );
  });

  it("Drive settings stand beside Resources", async () => {
    open("/documents?panel=drive");
    expect(pane("Google Drive")).toBe("side");
    expect(list(/^House/)).toBe("middle");
  });

  it("Drive settings open from the Drive symbol beside the folder", async () => {
    state.drive = DRIVE;
    open("/documents?folder=House");
    await press("button", "Drive up to date");
    await press("button", DRIVE_STATUS_WORDS.settings);
    await waitFor(() => expect(pane("Google Drive")).toBe("side"));
    expect(list(/^Bylaws/)).toBe("middle");
    await press("button", "Close Google Drive");
    await waitFor(() => expect(pane("Google Drive")).toBeNull());
    expect(shown()).toMatchObject({
      address: "/documents?folder=House",
      over: null,
    });
  });

  it("Review access in Drive stands between them, and Back is the settings", async () => {
    open("/documents?panel=drive-access");
    expect(pane("Review access in Drive")).toBe("middle");
    await press("button", "Back to Google Drive");
    await waitFor(() => expect(pane("Google Drive")).toBe("side"));
    expect(shown().address).toBe("/documents?panel=drive");
    expect(list(/^House/)).toBe("middle");
  });

  it("Drive settings open in Settings, over the folder, for who has its page", async () => {
    state.drive = DRIVE;
    state.permissions = ["chapter-config:view", "chapter-config:manage"];
    open("/documents?folder=House");
    await press("button", "Drive up to date");
    await press("button", DRIVE_STATUS_WORDS.settings);
    await waitFor(() =>
      expect(shown()).toMatchObject({
        address: "/settings/chapter/resources?tab=documents&view=drive",
        over: { address: "/documents?folder=House" },
      }),
    );
  });
});

describe("what was picked for Upload", () => {
  const pdf = (name: string) =>
    new File(["%PDF"], name, { type: "application/pdf" });
  const pick = async (...files: File[]) =>
    userEvent.upload(
      document.querySelector<HTMLInputElement>('input[type="file"][multiple]')!,
      files,
    );
  const openUpload = async () => {
    await press("button", "Upload");
    await waitFor(() => expect(pane("Upload")).toBe("side"));
  };
  /** Opens a file's Permissions where Upload stands, and closes them. */
  const permissionsInItsPlace = async () => {
    await fromMenuOf(/^Rush budget/, "Permissions");
    await waitFor(() => expect(pane(ACCESS_WORDS.title)).toBe("side"));
    expect(pane("Upload")).toBeNull();
    await press("button", `Close ${ACCESS_WORDS.title}`);
    await waitFor(() => expect(pane(ACCESS_WORDS.title)).toBeNull());
  };

  it("is there again after something else took its place, for its folder alone", async () => {
    open("/documents?folder=House");
    await openUpload();
    await pick(pdf("Roster.pdf"), pdf("Map.pdf"));
    await permissionsInItsPlace();
    await openUpload();
    expect(screen.getByText("Roster.pdf")).toBeInTheDocument();
    expect(screen.getByText("Map.pdf")).toBeInTheDocument();
    expect(screen.getByText("Draft restored")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Upload 2 files" }),
    ).toBeInTheDocument();
    cleanup();

    open("/documents");
    await press("button", RESOURCES_WORDS.addFiles);
    await press("menuitem", "Upload files");
    await waitFor(() => expect(pane("Upload")).toBe("side"));
    expect(screen.queryByText("Roster.pdf")).toBeNull();
  });

  it("goes only once the X has asked", async () => {
    open("/documents?folder=House");
    await openUpload();
    await pick(pdf("Roster.pdf"));
    await press("button", "Close Upload");
    await press("button", "Keep editing");
    expect(screen.getByText("Roster.pdf")).toBeInTheDocument();
    await press("button", "Close Upload");
    await press("button", "Discard");
    await waitFor(() => expect(pane("Upload")).toBeNull());
    await openUpload();
    expect(screen.queryByText("Roster.pdf")).toBeNull();
    // With nothing picked there is nothing to ask about.
    await press("button", "Close Upload");
    await waitFor(() => expect(pane("Upload")).toBeNull());
  });

  it("goes on uploading, and has each file's result when Upload is opened again", async () => {
    let filed: () => void = () => {};
    state.confirmUpload
      .mockImplementationOnce(
        () => new Promise<void>((done) => (filed = () => done())),
      )
      .mockRejectedValueOnce(new Error("no"));
    open("/documents?folder=House");
    await openUpload();
    await pick(pdf("Roster.pdf"), pdf("Map.pdf"));
    await press("button", "Upload 2 files");
    await waitFor(() => expect(state.confirmUpload).toHaveBeenCalledTimes(1));
    await permissionsInItsPlace();
    await openUpload();
    expect(screen.getByText("Uploading")).toBeInTheDocument();
    expect(screen.queryByText("Draft restored")).toBeNull();
    // Nothing is lost by leaving now, so the X doesn't ask.
    await press("button", "Close Upload");
    await waitFor(() => expect(pane("Upload")).toBeNull());
    await act(async () => filed());
    await openUpload();
    expect(await screen.findByText("Uploaded")).toBeInTheDocument();
    await press("button", "Done");
    await waitFor(() => expect(pane("Upload")).toBeNull());
    await openUpload();
    expect(screen.queryByText("Roster.pdf")).toBeNull();
  });

  it("says it when none of them went up after it was left, and tries them again from there", async () => {
    let refuse: () => void = () => {};
    state.confirmUpload.mockImplementationOnce(
      () =>
        new Promise<void>((_, fail) => (refuse = () => fail(new Error("no")))),
    );
    open("/documents?folder=House");
    await openUpload();
    await pick(pdf("Roster.pdf"));
    await press("button", "Upload 1 file");
    await waitFor(() => expect(state.confirmUpload).toHaveBeenCalledTimes(1));
    await press("button", "Close Upload");
    await waitFor(() => expect(pane("Upload")).toBeNull());
    await act(async () => refuse());
    await waitFor(() =>
      expect(state.toast).toHaveBeenLastCalledWith(
        expect.objectContaining({
          tone: "error",
          line: "1 file not uploaded",
        }),
      ),
    );
    await act(async () => state.toast.mock.lastCall![0].retry());
    await waitFor(() =>
      expect(state.toast).toHaveBeenLastCalledWith(
        expect.objectContaining({ line: "Uploaded 1 file" }),
      ),
    );
  });

  it("takes down a failed run's Try again once the folder is changed, so the form's own sends them there", async () => {
    state.confirmUpload.mockRejectedValueOnce(new Error("no"));
    open("/documents?folder=House");
    await openUpload();
    await pick(pdf("Roster.pdf"));
    await press("button", "Upload 1 file");
    await waitFor(() =>
      expect(state.toast).toHaveBeenLastCalledWith(
        expect.objectContaining({ line: "1 file not uploaded" }),
      ),
    );
    const { track } = state.toast.mock.lastCall![0];
    state.clearFailure.mockClear();
    await userEvent.click(screen.getByRole("button", { name: /^Folder/ }));
    await userEvent.click(
      screen.getByRole("option", { name: RESOURCES_WORDS.top }),
    );
    expect(state.clearFailure).toHaveBeenCalledExactlyOnceWith(track);
    await press("button", "Try again");
    await waitFor(() =>
      expect(
        state.confirmUpload.mock.calls.map(([file]) => file.folder),
      ).toEqual(["House", undefined]),
    );
  });
});

describe("Upload, as its folder changes beside it", () => {
  const FEES = { ...HOUSE, name: "Fees" };
  const withFolders = (folders: (typeof HOUSE)[], over = {}) =>
    resourcesDataFixture({
      folders,
      documents: [],
      viewer: { manages: true, uploads: true },
      ...over,
    });
  const pdf = (name: string) =>
    new File(["%PDF"], name, { type: "application/pdf" });
  const pickFiles = (...files: File[]) =>
    userEvent.upload(
      document.querySelector<HTMLInputElement>('input[type="file"][multiple]')!,
      files,
    );
  /** House, with Upload beside it and a file picked. */
  const openUpload = async () => {
    open("/documents");
    await press("link", /^House/);
    await press("button", "Upload");
    await waitFor(() => expect(pane("Upload")).toBe("side"));
    await pickFiles(pdf("Roster.pdf"));
  };
  const rename = async (to: string) => {
    await press("button", "More for House");
    await press("menuitem", "Rename");
    const name = within(screen.getByRole("dialog")).getByRole("textbox");
    await userEvent.clear(name);
    await userEvent.type(name, to);
    await press("button", "Save");
  };
  const remove = async () => {
    await press("button", "More for House");
    await press("menuitem", "Delete");
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Delete",
      }),
    );
  };
  const TOP = "That folder is gone, so files go to the top of Resources.";

  it("still files in the folder once it is renamed, and both stay open on it", async () => {
    state.folderWritten = () => reread(withFolders([FEES, KITCHEN]));
    await openUpload();
    await rename("Fees");
    expect(
      await screen.findByRole("button", { name: "More for Fees" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Folder/ })).toHaveTextContent(
      "Fees",
    );
    await press("button", "Upload 1 file");
    await waitFor(() =>
      expect(state.confirmUpload).toHaveBeenCalledWith(
        expect.objectContaining({ folder: "Fees" }),
      ),
    );
  });

  it("files the rest by its new name when it is renamed while they go up", async () => {
    let filed: () => void = () => {};
    state.confirmUpload.mockImplementationOnce(
      () => new Promise<void>((done) => (filed = () => done())),
    );
    state.folderWritten = () => reread(withFolders([FEES]));
    await openUpload();
    await pickFiles(pdf("Map.pdf"));
    await press("button", "Upload 2 files");
    await waitFor(() => expect(state.confirmUpload).toHaveBeenCalledOnce());
    await rename("Fees");
    await act(async () => filed());
    await waitFor(() => expect(state.confirmUpload).toHaveBeenCalledTimes(2));
    expect(state.confirmUpload.mock.calls.map(([body]) => body.folder)).toEqual(
      ["House", "Fees"],
    );
  });

  it("says they go to the top once it is deleted, and files them there", async () => {
    state.folderWritten = () => reread(withFolders([KITCHEN]));
    await openUpload();
    await remove();
    expect(await screen.findByText(TOP)).toBeInTheDocument();
    expect(shown()).toMatchObject({ address: "/documents?panel=upload" });
    expect(screen.getByText("Roster.pdf")).toBeInTheDocument();
    await press("button", "Upload 1 file");
    await waitFor(() => expect(state.confirmUpload).toHaveBeenCalledOnce());
    expect(state.confirmUpload.mock.calls[0]![0]).not.toHaveProperty("folder");
    await press("button", "Done");
    await waitFor(() => expect(pane("Upload")).toBeNull());
    expect(pickedFiles()).toBe(0);
  });

  it("stops sending to a folder deleted on the way, and keeps the rest at the top", async () => {
    let filed: () => void = () => {};
    state.confirmUpload.mockImplementationOnce(
      () => new Promise<void>((done) => (filed = () => done())),
    );
    state.folderWritten = () => reread(withFolders([KITCHEN]));
    await openUpload();
    await pickFiles(pdf("Map.pdf"));
    await press("button", "Upload 2 files");
    await waitFor(() => expect(state.confirmUpload).toHaveBeenCalledOnce());
    await remove();
    await act(async () => filed());
    expect(
      await screen.findByRole("button", { name: "Upload 1 file" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Roster.pdf")).toBeNull();
    expect(screen.getByText("Map.pdf")).toBeInTheDocument();
    expect(screen.getByText(TOP)).toBeInTheDocument();
    expect(state.confirmUpload).toHaveBeenCalledOnce();
    // Try again would only ask for the folder that has gone.
    expect(state.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        line: "Uploaded 1, 1 not uploaded. That folder is gone",
        retry: undefined,
      }),
    );
  });

  it("finds them at the top when it was deleted after Upload was left", async () => {
    await openUpload();
    await goBack();
    await waitFor(() => expect(pane("Upload")).toBeNull());
    act(() => reread(withFolders([KITCHEN])));
    await press("button", RESOURCES_WORDS.backToResources);
    await press("button", RESOURCES_WORDS.addFiles);
    await press("menuitem", "Upload files");
    expect(await screen.findByText("Roster.pdf")).toBeInTheDocument();
    expect(screen.getByText(TOP)).toBeInTheDocument();
    expect(pickedFiles()).toBe(1);
  });

  it("lets go of them where the member may add a file nowhere else", async () => {
    await openUpload();
    await goBack();
    await waitFor(() => expect(pane("Upload")).toBeNull());
    act(() =>
      reread(
        withFolders([{ ...KITCHEN, my_can_add: false }], {
          viewer: { manages: false, uploads: false },
        }),
      ),
    );
    expect(pickedFiles()).toBe(0);
  });

  it("has nothing to say of it the next time, when there was nothing in it", async () => {
    state.folderWritten = () => reread(withFolders([KITCHEN]));
    await openUpload();
    await press("button", "Remove Roster.pdf");
    await remove();
    expect(await screen.findByText(TOP)).toBeInTheDocument();
    await press("button", "Import a folder");
    await press("button", "Close Import");
    await waitFor(() => expect(pane("Import")).toBeNull());
    await press("button", RESOURCES_WORDS.addFiles);
    await press("menuitem", "Upload files");
    await waitFor(() => expect(pane("Upload")).toBe("side"));
    expect(screen.queryByText(TOP)).toBeNull();
  });

  it("takes down the offer to try again with the files it was for", async () => {
    state.confirmUpload.mockRejectedValue(new Error("no"));
    await openUpload();
    await press("button", "Upload 1 file");
    await press("button", "Done");
    await waitFor(() => expect(pane("Upload")).toBeNull());
    expect(state.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({ line: "1 file not uploaded" }),
    );
    expect(state.clearFailure).toHaveBeenLastCalledWith(
      "resource-upload: not uploaded",
    );
    expect(state.clearFailure.mock.invocationCallOrder.at(-1)).toBeGreaterThan(
      state.toast.mock.invocationCallOrder.at(-1)!,
    );
  });

  it("says a Drive link wasn't added after it was left, and why", async () => {
    const late = { errorToast: vi.fn(() => 1), dismissToast: () => true };
    sayLateFailuresWith(late);
    let refuse: () => void = () => {};
    state.addLink.mockImplementationOnce(
      () =>
        new Promise((_, fail) => {
          refuse = () =>
            fail({ statusCode: 400, message: "Share it with Frapp first." });
        }),
    );
    open("/documents?folder=House&panel=upload");
    await userEvent.type(
      screen.getByRole("textbox", { name: UPLOAD_WORDS.driveLink }),
      "https://docs.google.com/document/d/1",
    );
    await press("button", "Add");
    await waitFor(() => expect(state.addLink).toHaveBeenCalledOnce());
    await press("button", "Close Upload");
    await press("button", "Discard");
    await waitFor(() => expect(pane("Upload")).toBeNull());
    await act(async () => refuse());
    expect(late.errorToast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Couldn't add that file. Share it with Frapp first.",
        retry: undefined,
      }),
    );
    sayLateFailuresWith(null);
  });
});

describe("a meeting's ticket", () => {
  beforeEach(() => {
    state.data = resourcesDataFixture(r7FindLibrary());
    state.meetings = r7FindMeetings();
    state.toWrite = r7FindToWrite();
  });

  it.each([
    [
      "posted minutes to read",
      /^Chapter, Sunday, November 29/,
      "Minutes read",
      "middle",
    ],
    [
      "a draft to write",
      /^Cabinet Meeting, Monday, November 30/,
      "Minutes editor",
      "middle",
    ],
    [
      "a meeting with none to check",
      /^Recruitment Committee, Tuesday/,
      "Event",
      "side",
    ],
  ] as const)(
    "opens %s, its ticket lit",
    async (_what, ticket, title, spot) => {
      open("/documents?folder=Minutes");
      await press("link", ticket);
      await waitFor(() => expect(pane(title)).toBe(spot));
      expect(list(ticket)).toBe(spot === "middle" ? "side" : "middle");
      expect(lit(ticket)).toBe(true);
      await goBack();
      await waitFor(() => expect(pane(title)).toBeNull());
      expect(lit(ticket)).toBe(false);
      expect(shown().address).toBe("/documents?folder=Minutes");
    },
  );

  it.each([
    ["the ticket's Write", async () => press("button", /^Write/)],
    [
      "New minutes",
      async () => {
        await press("button", "New minutes");
        await press("button", NEW_MINUTES_WORDS.noMeeting);
      },
    ],
  ])(
    "opened while %s is still starting some stays, and nothing opens over it",
    async (_how, start) => {
      state.permissions = ["meetings:record"];
      let started: (minutes: object) => void = () => {};
      state.startMinutes.mockReturnValue(
        new Promise((resolve) => (started = resolve)),
      );
      open("/documents?type=minutes");
      await start();
      expect(state.startMinutes).toHaveBeenCalledOnce();
      await press("link", /^Recruitment Committee, Tuesday/);
      await waitFor(() => expect(pane("Event")).toBe("side"));
      const before = shown();
      await act(async () => started({ id: "m-new", existing: false }));
      expect(shown()).toEqual(before);
      expect(pane("Minutes editor")).toBeNull();
    },
  );
});

describe("Backwork", () => {
  beforeEach(() => {
    state.permissions = ["backwork:admin", "backwork:upload"];
  });

  it("opens a file in the viewer, its class at the side with its row lit", async () => {
    open(CLASS);
    await press("link", /^Midterm 2/);
    await waitFor(() => expect(pane("Midterm 2")).toBe("middle"));
    expect(list(/^Midterm 2/)).toBe("side");
    expect(lit(/^Midterm 2/)).toBe(true);
    await openMenuIn("Midterm 2");
    expect(
      screen.getByRole("menuitem", { name: "Download" }),
    ).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await press("button", "Back to MATH 1010");
    await waitFor(() => expect(pane("Midterm 2")).toBeNull());
    expect(shown()).toMatchObject({ address: CLASS, over: null });
  });

  it("opens one from a chat over that chat", async () => {
    open("/chat?channel=c1");
    await press("link", `To ${backworkFileWebHref("bw-1")}`);
    await waitFor(() => expect(pane("Midterm 2")).toBe("middle"));
    expect(spotOf(screen.getByText("Chat page"))).toBe("side");
  });

  it("goes back to Backwork whole from the clean-up list and from upload", async () => {
    open("/documents?view=backwork");
    await press("button", BACKWORK_WORDS.cleanUp);
    await press("button", "Back to Backwork");
    await waitFor(() =>
      expect(shown()).toMatchObject({
        address: "/documents?view=backwork",
        over: null,
      }),
    );
  });

  it.each([
    ["Backwork", "/documents?view=backwork", BACKWORK_WORDS.upload, ""],
    ["MATH 1010", CLASS, BACKWORK_WORDS.upload, "?department=MATH&number=1010"],
    ["Resources", "/documents", BACKWORK_UPLOAD_WORDS.title, ""],
  ])(
    "goes back from Upload to %s, where it was opened",
    async (name, at, button, query) => {
      open(at);
      await press("button", button);
      await waitFor(() =>
        expect(shown().address).toBe(`/backwork/upload${query}`),
      );
      await press("button", `Back to ${name}`);
      await waitFor(() =>
        expect(shown()).toMatchObject({ address: at, over: null }),
      );
      await goForward();
      expect(shown().address).toBe(`/backwork/upload${query}`);
    },
  );

  it.each([
    ["its arrow", () => press("button", "Back to Resources")],
    ["Escape", () => userEvent.keyboard("{Escape}")],
    ["the browser's Back", goBack],
  ])(
    "goes back from adding to Backwork to both pages that were open, by %s",
    async (_way, leave) => {
      open("/documents");
      await press("button", RESOURCES_WORDS.addFiles);
      await press("menuitem", "Upload files");
      await waitFor(() => expect(pane("Upload")).toBe("side"));
      const both = shown();
      await press("button", BACKWORK_UPLOAD_WORDS.title);
      await waitFor(() => expect(shown().address).toBe("/backwork/upload"));
      await leave();
      await waitFor(() => expect(pane("Upload")).toBe("side"));
      expect(shown()).toMatchObject(both);
    },
  );

  it.each([
    ["Backwork", "", "/documents?view=backwork"],
    ["MATH 1010", "?department=MATH&number=1010", CLASS],
  ])(
    "goes up from a link to adding to Backwork to %s",
    async (name, query, above) => {
      open(`/backwork/upload${query}`);
      await press("button", `Back to ${name}`);
      await waitFor(() =>
        expect(shown()).toMatchObject({ address: above, over: null }),
      );
    },
  );
});
