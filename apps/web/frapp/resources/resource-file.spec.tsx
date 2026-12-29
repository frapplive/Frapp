import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openedFrom } from "@/tests/opened-from";
import {
  RESOURCES_WORDS,
  buildResourceIndex,
  type ResourcesData,
} from "@repo/hooks";
import {
  houseFileRow,
  namedFolderRow,
  resourcesDataFixture,
} from "@repo/hooks/resources-fixtures";
import { ShellWideProvider, useShellWideState } from "../shell/shell-wide";
import { ResourcesPage } from "./resources-page";

/**
 * The file viewer (3C7, #7299; boards R4File, R4FileWide): a file opened by
 * its address, its 56 row, the floating control, a PDF fetched once
 * however it is zoomed, a photo, a file that can't be previewed, and the
 * ways in and out.
 */

const state = vi.hoisted(() => ({
  data: null as unknown,
  params: new URLSearchParams(),
  push: vi.fn(),
  replace: vi.fn(),
  documentQuery: {
    data: undefined as unknown,
    isError: false,
    error: null as unknown,
    isFetching: false,
    refetch: vi.fn(async () => ({})),
  },
  queried: [] as { id: string; enabled: boolean }[],
  /** A link per file, where a test needs two files' links to differ. */
  links: {} as Record<string, string>,
  deleteFile: vi.fn(),
}));

const pdf = vi.hoisted(() => ({
  loadPdf: vi.fn(),
  loadPdfJs: vi.fn(async () => ({})),
  readPageSizes: vi.fn(),
  drawPdfPage: vi.fn(),
  destroyPdf: vi.fn(async () => undefined),
  releaseCanvas: vi.fn(),
}));

vi.mock("@repo/hooks/use-documents", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-documents")>()),
  ...(await import("@repo/hooks/test-document-reads")).documentReadMocks(state),
  useDocument: (id: string, options?: { enabled?: boolean }) => {
    state.queried.push({ id, enabled: options?.enabled ?? true });
    const link = state.links[id];
    return link
      ? { ...state.documentQuery, data: { downloadUrl: link } }
      : state.documentQuery;
  },
}));
vi.mock("@repo/hooks/use-backwork", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-backwork")>()),
  ...(await import("@repo/hooks/resources-fixtures")).backworkMocks({
    backwork: [],
  }),
}));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/chapter-gates")>()),
  useChatOnly: () => false,
  useReadOnlyNotice: () => null,
}));
vi.mock("../ui/pdf", () => pdf);

// The page's Documents view, with no Backwork and nothing held.
vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: { permissions: [], enabledModules: {} },
    places: new Set(),
  }),
}));
vi.mock("../shell/read-only-row", () => ({
  ReadOnlyRow: () => null,
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false, chatOnly: false }),
}));

// What the facts say is `@repo/hooks/file-facts`' own spec.
vi.mock("@repo/hooks/file-facts", () => ({
  useFileFacts: () => ({
    facts: [{ label: "Folder", value: "House", eventId: null }],
    readers: [{ key: "everyone", name: "Everyone", look: null }],
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/documents",
  useRouter: () => ({ push: state.push, replace: state.replace }),
  useSearchParams: () => state.params,
}));

const mutation = () => ({
  mutate: vi.fn(),
  mutateAsync: vi.fn(async () => ({
    forcedDownloadUrl: "https://storage/saved",
  })),
  isPending: false,
});

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  // Drive's Settings link reads who holds the chapter's config permissions.
  useMyPermissions: () => ({ data: { permissions: [] } }),
  useResourcesData: () => state.data,
  useMinutesMeetings: () => ({
    meetings: [],
    byId: new Map([
      ["meeting-1", { id: "meeting-1", event_id: "event-1", status: "posted" }],
    ]),
    settled: true,
    refetch: () => {},
  }),
  useMinutesList: () => ({ list: null, reread: () => {} }),
  useDocumentDownloadUrl: () => mutation(),
  useSetDocumentPin: () => mutation(),
  useSetDocumentStar: () => mutation(),
  useDocumentStars: () => ({ data: undefined }),
  useUpdateDocument: () => mutation(),
  useUpdateDocumentFolder: () => mutation(),
  useRequestDocumentVersionUploadUrl: () => mutation(),
  useReplaceDocumentFile: () => mutation(),
  useMoveDocuments: () => mutation(),
  useCreateDocumentFolder: () => mutation(),
  useGoogleDriveStatus: () => ({ data: undefined }),
  useSyncGoogleDrive: () => mutation(),
  useDeleteDocument: () => ({
    ...mutation(),
    mutate: (id: string, options?: { onSuccess?: () => void }) => {
      state.deleteFile(id);
      options?.onSuccess?.();
    },
  }),
  useDeleteDocumentFolder: () => mutation(),
}));

const LETTERS = houseFileRow("d-letters", "How to Order Letters", {
  drive_file_id: "drive-letters",
  drive_url: "https://drive.google.com/file/d/letters/view",
  uploaded_by: null,
});
const BYLAWS = houseFileRow("d-bylaws", "Bylaws");
const PHOTO = houseFileRow("d-photo", "House photo", {
  content_type: "image/jpeg",
  storage_path: "chapter-1/photo.jpg",
});
const SHEET = houseFileRow("d-sheet", "Fall budget", {
  content_type:
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  storage_path: "chapter-1/budget.xlsx",
  drive_file_id: "drive-budget",
  drive_url: "https://drive.google.com/file/d/budget/view",
  uploaded_by: null,
});
const NOTES = houseFileRow("d-notes", "Notes", {
  content_type: "text/plain",
  storage_path: "chapter-1/notes.txt",
});
const MINUTES = houseFileRow("d-minutes", "Chapter meeting", {
  content_type: null,
  meeting_id: "meeting-1",
  folder: "Minutes",
});

function data(): ResourcesData {
  return resourcesDataFixture({
    folders: [
      namedFolderRow("House", { my_level: "manage" }),
      namedFolderRow("Minutes"),
    ],
    documents: [LETTERS, BYLAWS, PHOTO, SHEET, NOTES, MINUTES],
    viewer: { userId: "user-officer" },
    over: { audience: () => "Everyone", error: undefined },
  });
}

const PAGES = 40;

function open(id: string) {
  state.params = new URLSearchParams(`document=${id}`);
}

/** The page drawn in the shell's switch for Full width, as the shell reads it. */
function WideProbe() {
  return <span data-testid="wide">{String(useShellWideState())}</span>;
}

function draw() {
  return render(
    <ShellWideProvider>
      <ResourcesPage />
      <WideProbe />
    </ShellWideProvider>,
  );
}

/**
 * Dispatches an event the file's own listener must take. The listener is
 * added in an effect, which can run after the controls first show on a busy
 * machine; one nobody hears changes nothing, so it is sent until it is heard.
 */
async function sendUntilHeard(to: EventTarget, make: () => Event) {
  await waitFor(() => {
    const event = make();
    act(() => {
      to.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
  });
}

const fetchSpy = vi.fn();

beforeEach(() => {
  state.data = data();
  state.queried = [];
  state.links = {};
  state.documentQuery.data = { downloadUrl: "https://storage/inline" };
  state.documentQuery.isError = false;
  state.documentQuery.error = null;
  fetchSpy.mockReset();
  fetchSpy.mockResolvedValue({
    ok: true,
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
  });
  globalThis.fetch = fetchSpy as never;
  pdf.loadPdf.mockResolvedValue({ numPages: PAGES });
  pdf.readPageSizes.mockResolvedValue(
    Array.from({ length: PAGES }, () => ({ width: 612, height: 792 })),
  );
  pdf.drawPdfPage.mockImplementation(() => ({
    done: Promise.resolve(),
    cancel: vi.fn(),
  }));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("opening a file by its address", () => {
  it("draws the 56 row: Back to its folder, the name and the Drive mark (R4File)", async () => {
    open("d-letters");
    draw();
    const title = screen.getByRole("heading", { level: 1 });
    expect(title).toHaveTextContent("How to Order Letters");
    expect(
      within(title).getByRole("img", { name: "From Google Drive" }),
    ).toBeInTheDocument();
    await screen.findByText(`Page 1 of ${PAGES}`);

    await userEvent.click(
      screen.getByRole("button", { name: "Back to House" }),
    );
    expect(state.push).toHaveBeenCalledWith("/documents?folder=House");
  });

  it("goes back to the page that opened it, and names it (#8669)", async () => {
    openedFrom("document=d-letters", "/chat?channel=c1");
    open("d-letters");
    draw();
    await userEvent.click(screen.getByRole("button", { name: "Back to Chat" }));
    expect(state.replace).toHaveBeenCalledWith("/chat?channel=c1");
  });

  const menuOf = async (name: string) => {
    await userEvent.click(
      screen.getByRole("button", { name: `More for ${name}` }),
    );
    return screen
      .getAllByRole("menuitem")
      .map((item) => item.textContent ?? "");
  };

  it("holds Download and Open in Google Drive in More, that one only on a Drive copy", async () => {
    open("d-letters");
    draw();
    expect(await menuOf("How to Order Letters")).toEqual(
      expect.arrayContaining(["Download", "Open in Google Drive"]),
    );
    cleanup();
    open("d-bylaws");
    draw();
    expect(screen.queryByRole("img", { name: "From Google Drive" })).toBeNull();
    const items = await menuOf("Bylaws");
    expect(items).toContain("Download");
    expect(items).not.toContain("Open in Google Drive");
  });

  it("says where it is and who can see it from its name, so More has neither Open nor Details (#7974)", async () => {
    open("d-bylaws");
    draw();
    const items = await menuOf("Bylaws");
    expect(items).not.toContain("Open");
    expect(items).not.toContain("Details");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(
      within(screen.getByRole("heading", { level: 1 })).getByRole("button"),
    );
    const facts = screen.getByRole("dialog", { name: "Details" });
    expect(within(facts).getByText("Who can see")).toBeInTheDocument();
  });

  it("says so for a file that isn't there or isn't the member's", () => {
    state.documentQuery.data = undefined;
    state.documentQuery.isError = true;
    state.documentQuery.error = { statusCode: 404 };
    open("d-gone");
    draw();
    expect(
      screen.getByText("This file isn't here, or you can't see it"),
    ).toBeInTheDocument();
  });

  describe("from a link, before the list is in", () => {
    const linked = (over: Partial<ResourcesData>, file: object | null) => {
      state.data = { ...data(), index: null, ...over };
      state.documentQuery.data = file && {
        ...file,
        downloadUrl: "https://storage/inline",
      };
    };

    it("names and draws the file from its own read, and Details waits", async () => {
      linked({ loading: true }, BYLAWS);
      open("d-bylaws");
      const { rerender } = draw();
      await screen.findByText(`Page 1 of ${PAGES}`);
      const name = () =>
        within(screen.getByRole("heading", { level: 1 })).getByRole("button", {
          name: "Bylaws",
        });
      expect(name()).toBeDisabled();

      state.data = data();
      rerender(
        <ShellWideProvider>
          <ResourcesPage />
        </ShellWideProvider>,
      );
      expect(name()).toBeEnabled();
      // The list arriving never starts the file over.
      expect(pdf.loadPdf).toHaveBeenCalledTimes(1);
    });

    it("draws the file though the list failed, with Try again in reach", async () => {
      linked({ failed: true }, BYLAWS);
      open("d-bylaws");
      draw();
      expect(
        screen.getByRole("button", { name: "Try again" }),
      ).toBeInTheDocument();
      expect(await screen.findByText(`Page 1 of ${PAGES}`)).toBeInTheDocument();
    });

    it("waits for the list to lead a meeting's minutes on", () => {
      linked({ loading: true }, MINUTES);
      open("d-minutes");
      draw();
      expect(state.replace).not.toHaveBeenCalled();
    });

    it("draws a file added since the list was read", async () => {
      state.documentQuery.data = {
        ...houseFileRow("d-new", "New member packet"),
        downloadUrl: "https://storage/inline",
      };
      open("d-new");
      draw();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        "New member packet",
      );
      expect(await screen.findByText(`Page 1 of ${PAGES}`)).toBeInTheDocument();
    });

    it("lets go of a file whose read has become a refusal", () => {
      state.documentQuery.data = houseFileRow("d-gone", "Old packet");
      state.documentQuery.isError = true;
      state.documentQuery.error = { statusCode: 404 };
      open("d-gone");
      draw();
      expect(
        screen.getByText("This file isn't here, or you can't see it"),
      ).toBeInTheDocument();
    });

    it("offers Try again where the file's own read failed, never that it is missing", () => {
      state.documentQuery.data = undefined;
      state.documentQuery.isError = true;
      state.documentQuery.error = { statusCode: 503 };
      open("d-deep");
      draw();
      expect(
        screen.getByText(RESOURCES_WORDS.cantShowFile),
      ).toBeInTheDocument();
      expect(
        screen.queryByText("This file isn't here, or you can't see it"),
      ).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(state.documentQuery.refetch).toHaveBeenCalled();
    });

    it("never calls a file missing while the list is out", () => {
      linked({ loading: true }, null);
      open("d-gone");
      draw();
      expect(
        screen.queryByText("This file isn't here, or you can't see it"),
      ).toBeNull();
    });
  });

  it("reads the file alone only while the list is out", () => {
    open("d-sheet");
    draw();
    expect(state.queried.some(({ enabled }) => enabled)).toBe(false);
  });

  it("opens a meeting's minutes at their meeting, which is no file", () => {
    open("d-minutes");
    draw();
    // Where Resources' rows open them: the meeting's page.
    expect(state.replace).toHaveBeenCalledWith("/events?event=event-1");
  });
});

describe("a PDF", () => {
  it("starts its reader before its link is in, and no other file does", () => {
    state.documentQuery.data = undefined;
    open("d-bylaws");
    draw();
    expect(pdf.loadPdfJs).toHaveBeenCalled();
    expect(pdf.loadPdf).not.toHaveBeenCalled();
    cleanup();
    pdf.loadPdfJs.mockClear();
    open("d-photo");
    draw();
    expect(pdf.loadPdfJs).not.toHaveBeenCalled();
  });

  it("is fetched once, however it is zoomed, fitted or widened", async () => {
    open("d-bylaws");
    draw();
    const controls = await screen.findByRole("toolbar", {
      name: "Page and zoom",
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://storage/inline",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    // The pages draw just after the toolbar is on screen, not with it.
    await waitFor(() => expect(pdf.drawPdfPage).toHaveBeenCalled());
    const draws = pdf.drawPdfPage.mock.calls.length;

    const user = userEvent.setup();
    await user.click(within(controls).getByRole("button", { name: "Zoom in" }));
    await user.click(within(controls).getByRole("button", { name: "Zoom in" }));
    await user.click(
      within(controls).getByRole("button", { name: "Zoom out" }),
    );
    await user.click(
      within(controls).getByRole("button", { name: "Fit to width" }),
    );
    await user.click(
      within(controls).getByRole("button", { name: "Use the full width" }),
    );

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(pdf.loadPdf).toHaveBeenCalledTimes(1);
    // Zooming redrew the pages from the document in memory, once the size
    // rested.
    await waitFor(() =>
      expect(pdf.drawPdfPage.mock.calls.length).toBeGreaterThan(draws),
    );
  });

  it("says Fit until zoomed, and its word goes back to Fit", async () => {
    open("d-bylaws");
    draw();
    const controls = await screen.findByRole("toolbar", {
      name: "Page and zoom",
    });
    expect(
      within(controls).getByRole("button", { name: "Fit" }),
    ).toBeInTheDocument();
    await userEvent.click(
      within(controls).getByRole("button", { name: "Zoom in" }),
    );
    // jsdom measures no width, so Fit stands at 100% and + steps to 110%.
    const zoomed = within(controls).getByRole("button", {
      name: "110%, Back to fit",
    });
    await userEvent.click(zoomed);
    expect(
      within(controls).getByRole("button", { name: "Fit" }),
    ).toBeInTheDocument();
  });

  it("zooms with Control and + or −, not the whole page", async () => {
    open("d-bylaws");
    draw();
    const controls = await screen.findByRole("toolbar", {
      name: "Page and zoom",
    });
    await sendUntilHeard(
      window,
      () =>
        new KeyboardEvent("keydown", {
          key: "=",
          ctrlKey: true,
          cancelable: true,
        }),
    );
    expect(
      within(controls).getByRole("button", { name: "110%, Back to fit" }),
    ).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "0", ctrlKey: true }),
      );
    });
    expect(
      within(controls).getByRole("button", { name: "Fit" }),
    ).toBeInTheDocument();
  });

  it("gives the file the window with Full width, and the window back on leaving", async () => {
    open("d-bylaws");
    const view = draw();
    const controls = await screen.findByRole("toolbar", {
      name: "Page and zoom",
    });
    expect(screen.getByTestId("wide")).toHaveTextContent("false");
    await userEvent.click(
      within(controls).getByRole("button", { name: "Use the full width" }),
    );
    expect(screen.getByTestId("wide")).toHaveTextContent("true");
    expect(
      within(controls).getByRole("button", { name: "Leave full width" }),
    ).toHaveAttribute("aria-pressed", "true");

    // Back in the folder: the sidebar comes back.
    state.params = new URLSearchParams("folder=House");
    view.rerender(
      <ShellWideProvider>
        <ResourcesPage />
        <WideProbe />
      </ShellWideProvider>,
    );
    expect(screen.getByTestId("wide")).toHaveTextContent("false");
  });

  it("names each page for a screen reader", async () => {
    open("d-bylaws");
    draw();
    expect(
      await screen.findByRole("img", { name: `Bylaws, page 2 of ${PAGES}` }),
    ).toBeInTheDocument();
  });

  it("says the file didn't load, and tries again", async () => {
    fetchSpy.mockResolvedValueOnce({ ok: false, status: 500 });
    open("d-bylaws");
    draw();
    expect(await screen.findByText("The file didn't load")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.documentQuery.refetch).toHaveBeenCalled();
    expect(await screen.findByText(`Page 1 of ${PAGES}`)).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});

describe("other files", () => {
  it("draws a photo with the zoom and no page count", async () => {
    open("d-photo");
    draw();
    expect(screen.getByRole("img", { name: "House photo" })).toHaveAttribute(
      "src",
      "https://storage/inline",
    );
    const controls = screen.getByRole("toolbar", { name: "Page and zoom" });
    expect(within(controls).queryByText(/^Page /)).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("offers a Sheet in Google Drive, with Download beside it, and asks for no link", () => {
    open("d-sheet");
    draw();
    expect(
      screen.getByText("Excel spreadsheets can't be previewed yet"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Open in Google Drive" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Download" }),
    ).toBeInTheDocument();
    expect(state.queried.every((query) => !query.enabled)).toBe(true);
  });

  it("offers Download for a file that isn't on Drive and can't be previewed", () => {
    open("d-notes");
    draw();
    expect(
      screen.getByText("Download it to open it on your device"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Open in Google Drive" }),
    ).toBeNull();
  });
});

/** The pages' observer, driven by hand: jsdom has none. */
class FakeObserver {
  static last: FakeObserver | null = null;
  observed: Element[] = [];
  constructor(private readonly callback: IntersectionObserverCallback) {
    FakeObserver.last = this;
  }
  observe(element: Element) {
    this.observed.push(element);
  }
  disconnect() {}
  unobserve() {}
  takeRecords() {
    return [];
  }
  /** Says which pages are within a screen of the view now. */
  show(pages: readonly number[], hidden: readonly number[] = []) {
    const entry = (element: Element, isIntersecting: boolean) =>
      ({ target: element, isIntersecting }) as IntersectionObserverEntry;
    const at = (page: number) =>
      this.observed.find(
        (element) => (element as HTMLElement).dataset.page === String(page),
      )!;
    act(() => {
      this.callback(
        [
          ...pages.map((page) => entry(at(page), true)),
          ...hidden.map((page) => entry(at(page), false)),
        ],
        this as unknown as IntersectionObserver,
      );
    });
  }
}

describe("drawing only what is near", () => {
  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    // A drawn canvas has a size, which is how the page knows it was drawn.
    pdf.drawPdfPage.mockImplementation(
      (_doc: unknown, _page: number, canvas: HTMLCanvasElement) => {
        canvas.width = 10;
        return { done: Promise.resolve(), cancel: vi.fn() };
      },
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("draws the pages near the view, and gives a far page's canvas back", async () => {
    open("d-bylaws");
    const view = draw();
    await screen.findByText(`Page 1 of ${PAGES}`);
    const drawn = () =>
      new Set(pdf.drawPdfPage.mock.calls.map((call) => call[1] as number));
    // At first only the first two pages: none of the other 38.
    await waitFor(() => expect(drawn()).toEqual(new Set([1, 2])));

    FakeObserver.last!.show([3, 4], [1]);
    await waitFor(() => expect(drawn()).toEqual(new Set([1, 2, 3, 4])));
    // Page 1 left the view: its canvas went back, and the room stays.
    const first = screen.getByRole("img", {
      name: `Bylaws, page 1 of ${PAGES}`,
    });
    expect(first.querySelector("canvas")).toBeNull();
    expect(pdf.releaseCanvas).toHaveBeenCalled();
    // Every page has its room: no cap on how many.
    expect(screen.getAllByRole("img", { name: /^Bylaws, page / })).toHaveLength(
      PAGES,
    );

    view.unmount();
    expect(pdf.destroyPdf).toHaveBeenCalledTimes(1);
  });
});

describe("following the reader", () => {
  it("counts the page under the top third of the view as it scrolls", async () => {
    open("d-bylaws");
    draw();
    await screen.findByText(`Page 1 of ${PAGES}`);
    const pages = screen.getAllByRole("img", { name: /^Bylaws, page / });
    pages.forEach((page, at) =>
      Object.defineProperty(page, "offsetTop", {
        value: at * 1000,
        configurable: true,
      }),
    );
    const stage = pages[0]!.closest<HTMLElement>("[tabindex='0']")!;
    Object.defineProperty(stage, "clientHeight", {
      value: 900,
      configurable: true,
    });
    // The top third of a 900 view at 23,800 is 24,100: inside page 25.
    Object.defineProperty(stage, "scrollTop", {
      value: 23_800,
      configurable: true,
    });
    fireEvent.scroll(stage);
    expect(screen.getByText(`Page 25 of ${PAGES}`)).toBeInTheDocument();
  });

  it("zooms the file with Control and the wheel (a pinch), and with Control and −", async () => {
    open("d-bylaws");
    draw();
    const controls = await screen.findByRole("toolbar", {
      name: "Page and zoom",
    });
    const stage = screen
      .getAllByRole("img", { name: /^Bylaws, page / })[0]!
      .closest<HTMLElement>("[tabindex='0']")!;
    await sendUntilHeard(
      stage,
      () =>
        new WheelEvent("wheel", {
          deltaY: -60,
          ctrlKey: true,
          cancelable: true,
        }),
    );
    expect(
      within(controls).getByRole("button", { name: "110%, Back to fit" }),
    ).toBeInTheDocument();
    // A plain wheel scrolls, as ever.
    const scroll = new WheelEvent("wheel", { deltaY: -60, cancelable: true });
    act(() => {
      stage.dispatchEvent(scroll);
    });
    expect(scroll.defaultPrevented).toBe(false);

    for (let press = 0; press < 2; press += 1) {
      act(() => {
        window.dispatchEvent(
          new KeyboardEvent("keydown", { key: "-", ctrlKey: true }),
        );
      });
    }
    expect(
      within(controls).getByRole("button", { name: "90%, Back to fit" }),
    ).toBeInTheDocument();
  });
});

describe("moving between files", () => {
  it("opens the other file's pages on Back, never keeping the last one's", async () => {
    state.links = {
      "d-bylaws": "https://storage/bylaws",
      "d-letters": "https://storage/letters",
    };
    open("d-bylaws");
    const view = draw();
    await screen.findByText(`Page 1 of ${PAGES}`);
    state.params = new URLSearchParams("document=d-letters");
    view.rerender(
      <ShellWideProvider>
        <ResourcesPage />
        <WideProbe />
      </ShellWideProvider>,
    );
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenLastCalledWith(
        "https://storage/letters",
        expect.anything(),
      ),
    );
    state.params = new URLSearchParams("document=d-bylaws");
    view.rerender(
      <ShellWideProvider>
        <ResourcesPage />
        <WideProbe />
      </ShellWideProvider>,
    );
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenLastCalledWith(
        "https://storage/bylaws",
        expect.anything(),
      ),
    );
    expect(
      await screen.findByRole("img", { name: `Bylaws, page 1 of ${PAGES}` }),
    ).toBeInTheDocument();
  });

  it("keeps a photo, and its zoom, when its link is renewed", async () => {
    state.links = { "d-photo": "https://storage/photo-1" };
    open("d-photo");
    const view = draw();
    const controls = screen.getByRole("toolbar", { name: "Page and zoom" });
    await userEvent.click(
      within(controls).getByRole("button", { name: "Use the full width" }),
    );
    state.links = { "d-photo": "https://storage/photo-2" };
    view.rerender(
      <ShellWideProvider>
        <ResourcesPage />
        <WideProbe />
      </ShellWideProvider>,
    );
    expect(screen.getByRole("img", { name: "House photo" })).toHaveAttribute(
      "src",
      "https://storage/photo-1",
    );
    expect(screen.getByTestId("wide")).toHaveTextContent("true");
  });

  it("goes back to the file's folder once it is deleted from its own menu", async () => {
    open("d-bylaws");
    draw();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Bylaws" }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Delete",
      }),
    );
    expect(state.deleteFile).toHaveBeenCalledWith("d-bylaws");
    expect(state.replace).toHaveBeenCalledWith("/documents?folder=House");
  });

  it("names an image it can't draw as a file, not a photo", () => {
    state.data = data();
    const icon = houseFileRow("d-icon", "Crest", {
      content_type: "image/x-icon",
      storage_path: "chapter-1/crest.ico",
    });
    const base = data();
    state.data = {
      ...base,
      index: buildResourceIndex(base.folderRows!, [
        ...base.index!.documents,
        icon,
      ]),
    };
    open("d-icon");
    draw();
    expect(
      screen.getByText("This file can't be previewed yet"),
    ).toBeInTheDocument();
  });
});
