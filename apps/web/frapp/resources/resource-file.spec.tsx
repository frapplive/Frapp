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
import {
  buildResourceIndex,
  type ResourceDocumentRow,
  type ResourceFolderRow,
  type ResourcesData,
} from "@repo/hooks";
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
  readPageSizes: vi.fn(),
  drawPdfPage: vi.fn(),
  destroyPdf: vi.fn(async () => undefined),
  releaseCanvas: vi.fn(),
}));

vi.mock("../ui/pdf", () => pdf);

// The page's Documents view, with no Backwork and nothing held.
vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: { permissions: [], enabledModules: {} },
    places: new Set(),
  }),
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: state.replace }),
  useSearchParams: () => state.params,
}));

const mutation = () => ({
  mutate: vi.fn(),
  mutateAsync: vi.fn(async () => ({ forcedDownloadUrl: "https://storage/saved" })),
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
  useDocument: (id: string, options?: { enabled?: boolean }) => {
    state.queried.push({ id, enabled: options?.enabled ?? true });
    const link = state.links[id];
    return link
      ? { ...state.documentQuery, data: { downloadUrl: link } }
      : state.documentQuery;
  },
  useDocumentDownloadUrl: () => mutation(),
  useSetDocumentPin: () => mutation(),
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

function folder(name: string, over: Partial<ResourceFolderRow> = {}): ResourceFolderRow {
  return {
    id: `folder-${name}`,
    chapter_id: "chapter-1",
    name,
    sort_order: 0,
    created_at: "2026-11-01T00:00:00Z",
    pinned_at: null,
    who_can_see: null,
    can_edit: [],
    can_manage: [],
    my_level: "view",
    my_can_add: false,
    drive_folder_id: null,
    minutes_series_key: null,
    ...over,
  };
}

function doc(id: string, title: string, over: Partial<ResourceDocumentRow> = {}): ResourceDocumentRow {
  return {
    id,
    chapter_id: "chapter-1",
    title,
    description: null,
    folder: "House",
    storage_path: `chapter-1/${id}.pdf`,
    uploaded_by: "user-uploader",
    created_at: "2026-11-01T00:00:00Z",
    content_type: "application/pdf",
    byte_size: 1024,
    document_type: null,
    effective_date: null,
    pinned_at: null,
    drive_file_id: null,
    drive_modified_at: null,
    drive_url: null,
    drive_held_folder_id: null,
    drive_link_status: null,
    drive_synced_at: null,
    who_can_see: null,
    meeting_id: null,
    ...over,
  };
}

const LETTERS = doc("d-letters", "How to Order Letters", {
  drive_file_id: "drive-letters",
  drive_url: "https://drive.google.com/file/d/letters/view",
  uploaded_by: null,
});
const BYLAWS = doc("d-bylaws", "Bylaws");
const PHOTO = doc("d-photo", "House photo", {
  content_type: "image/jpeg",
  storage_path: "chapter-1/photo.jpg",
});
const SHEET = doc("d-sheet", "Fall budget", {
  content_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  storage_path: "chapter-1/budget.xlsx",
  drive_file_id: "drive-budget",
  drive_url: "https://drive.google.com/file/d/budget/view",
  uploaded_by: null,
});
const NOTES = doc("d-notes", "Notes", {
  content_type: "text/plain",
  storage_path: "chapter-1/notes.txt",
});
const MINUTES = doc("d-minutes", "Chapter meeting", {
  content_type: null,
  meeting_id: "meeting-1",
  folder: "Minutes",
});

function data(): ResourcesData {
  const folders = [folder("House", { my_level: "manage" }), folder("Minutes")];
  const documents = [LETTERS, BYLAWS, PHOTO, SHEET, NOTES, MINUTES];
  return {
    index: buildResourceIndex(folders, documents),
    folderRows: folders,
    viewer: { userId: "user-officer", manages: true, uploads: true },
    audience: () => "Everyone",
    loading: false,
    failed: false,
    error: undefined,
    retrying: false,
    retry: vi.fn(),
  };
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
  it("draws the 56 row: Back to its folder, the name, the Drive mark and the kind (R4File)", async () => {
    open("d-letters");
    draw();
    expect(
      screen.getByRole("heading", { level: 1, name: "How to Order Letters" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "From Google Drive" })).toBeInTheDocument();
    expect(screen.getByText("PDF")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Open in Google Drive" }),
    ).toHaveAttribute("href", "https://drive.google.com/file/d/letters/view");
    expect(screen.getByRole("button", { name: "Download" })).toBeInTheDocument();
    await screen.findByText(`Page 1 of ${PAGES}`);

    await userEvent.click(screen.getByRole("button", { name: "Back to House" }));
    expect(state.push).toHaveBeenCalledWith("/documents?folder=House");
  });

  it("shows Open in Google Drive only on a Drive copy", async () => {
    open("d-bylaws");
    draw();
    await screen.findByText(`Page 1 of ${PAGES}`);
    expect(screen.queryByRole("link", { name: "Open in Google Drive" })).toBeNull();
    expect(screen.queryByRole("img", { name: "From Google Drive" })).toBeNull();
  });

  it("keeps Details in More, and leaves Open out", async () => {
    open("d-bylaws");
    draw();
    await userEvent.click(screen.getByRole("button", { name: "More for Bylaws" }));
    const menu = screen.getByRole("menu");
    expect(within(menu).queryByRole("menuitem", { name: "Open" })).toBeNull();
    expect(within(menu).getByRole("menuitem", { name: "Details" })).toBeInTheDocument();
  });

  it("says so for a file that isn't there or isn't the member's", () => {
    open("d-gone");
    draw();
    expect(
      screen.getByText("This file isn't here, or you can't see it"),
    ).toBeInTheDocument();
  });

  it("opens a meeting's minutes at their meeting, which is no file", () => {
    open("d-minutes");
    draw();
    // Where Resources' rows open them: the meeting's page.
    expect(state.replace).toHaveBeenCalledWith("/events?event=event-1");
  });
});

describe("a PDF", () => {
  it("is fetched once, however it is zoomed, fitted or widened", async () => {
    open("d-bylaws");
    draw();
    const controls = await screen.findByRole("toolbar", { name: "Page and zoom" });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://storage/inline",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    const draws = pdf.drawPdfPage.mock.calls.length;
    expect(draws).toBeGreaterThan(0);

    const user = userEvent.setup();
    await user.click(within(controls).getByRole("button", { name: "Zoom in" }));
    await user.click(within(controls).getByRole("button", { name: "Zoom in" }));
    await user.click(within(controls).getByRole("button", { name: "Zoom out" }));
    await user.click(within(controls).getByRole("button", { name: "Fit to width" }));
    await user.click(within(controls).getByRole("button", { name: "Use the full width" }));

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
    const controls = await screen.findByRole("toolbar", { name: "Page and zoom" });
    expect(within(controls).getByRole("button", { name: "Fit" })).toBeInTheDocument();
    await userEvent.click(within(controls).getByRole("button", { name: "Zoom in" }));
    // jsdom measures no width, so Fit stands at 100% and + steps to 110%.
    const zoomed = within(controls).getByRole("button", { name: "110%, Back to fit" });
    await userEvent.click(zoomed);
    expect(within(controls).getByRole("button", { name: "Fit" })).toBeInTheDocument();
  });

  it("zooms with Control and + or −, not the whole page", async () => {
    open("d-bylaws");
    draw();
    const controls = await screen.findByRole("toolbar", { name: "Page and zoom" });
    const plus = new KeyboardEvent("keydown", { key: "=", ctrlKey: true, cancelable: true });
    act(() => {
      window.dispatchEvent(plus);
    });
    expect(plus.defaultPrevented).toBe(true);
    expect(within(controls).getByRole("button", { name: "110%, Back to fit" })).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "0", ctrlKey: true }));
    });
    expect(within(controls).getByRole("button", { name: "Fit" })).toBeInTheDocument();
  });

  it("gives the file the window with Full width, and the window back on leaving", async () => {
    open("d-bylaws");
    const view = draw();
    const controls = await screen.findByRole("toolbar", { name: "Page and zoom" });
    expect(screen.getByTestId("wide")).toHaveTextContent("false");
    await userEvent.click(within(controls).getByRole("button", { name: "Use the full width" }));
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

  it("offers a Sheet in Google Drive first, with Download beside it, and asks for no link", () => {
    open("d-sheet");
    draw();
    expect(
      screen.getByText("Excel spreadsheets can't be previewed yet"),
    ).toBeInTheDocument();
    const drives = screen.getAllByRole("link", { name: "Open in Google Drive" });
    // The row's, and the notice's main button.
    expect(drives).toHaveLength(2);
    expect(
      screen.getAllByRole("button", { name: "Download" }).length,
    ).toBeGreaterThanOrEqual(2);
    expect(state.queried.every((query) => !query.enabled)).toBe(true);
  });

  it("offers Download for a file that isn't on Drive and can't be previewed", () => {
    open("d-notes");
    draw();
    expect(screen.getByText("Download it to open it on your device")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open in Google Drive" })).toBeNull();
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
      this.observed.find((element) => (element as HTMLElement).dataset.page === String(page))!;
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
    const first = screen.getByRole("img", { name: `Bylaws, page 1 of ${PAGES}` });
    expect(first.querySelector("canvas")).toBeNull();
    expect(pdf.releaseCanvas).toHaveBeenCalled();
    // Every page has its room: no cap on how many.
    expect(screen.getAllByRole("img", { name: /^Bylaws, page / })).toHaveLength(PAGES);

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
      Object.defineProperty(page, "offsetTop", { value: at * 1000, configurable: true }),
    );
    const stage = pages[0]!.closest<HTMLElement>("[tabindex='0']")!;
    Object.defineProperty(stage, "clientHeight", { value: 900, configurable: true });
    // The top third of a 900 view at 23,800 is 24,100: inside page 25.
    Object.defineProperty(stage, "scrollTop", { value: 23_800, configurable: true });
    fireEvent.scroll(stage);
    expect(screen.getByText(`Page 25 of ${PAGES}`)).toBeInTheDocument();
  });

  it("zooms the file with Control and the wheel (a pinch), and with Control and −", async () => {
    open("d-bylaws");
    draw();
    const controls = await screen.findByRole("toolbar", { name: "Page and zoom" });
    const stage = screen
      .getAllByRole("img", { name: /^Bylaws, page / })[0]!
      .closest<HTMLElement>("[tabindex='0']")!;
    const pinch = new WheelEvent("wheel", { deltaY: -60, ctrlKey: true, cancelable: true });
    act(() => {
      stage.dispatchEvent(pinch);
    });
    expect(pinch.defaultPrevented).toBe(true);
    expect(within(controls).getByRole("button", { name: "110%, Back to fit" })).toBeInTheDocument();
    // A plain wheel scrolls, as ever.
    const scroll = new WheelEvent("wheel", { deltaY: -60, cancelable: true });
    act(() => {
      stage.dispatchEvent(scroll);
    });
    expect(scroll.defaultPrevented).toBe(false);

    for (let press = 0; press < 2; press += 1) {
      act(() => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "-", ctrlKey: true }));
      });
    }
    expect(within(controls).getByRole("button", { name: "90%, Back to fit" })).toBeInTheDocument();
  });
});

describe("moving between files", () => {
  it("opens the other file's pages on Back, never keeping the last one's", async () => {
    state.links = { "d-bylaws": "https://storage/bylaws", "d-letters": "https://storage/letters" };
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
    await userEvent.click(within(controls).getByRole("button", { name: "Use the full width" }));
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
    await userEvent.click(screen.getByRole("button", { name: "More for Bylaws" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }),
    );
    expect(state.deleteFile).toHaveBeenCalledWith("d-bylaws");
    expect(state.replace).toHaveBeenCalledWith("/documents?folder=House");
  });

  it("names an image it can't draw as a file, not a photo", () => {
    state.data = data();
    const icon = doc("d-icon", "Crest", {
      content_type: "image/x-icon",
      storage_path: "chapter-1/crest.ico",
    });
    const base = data();
    state.data = {
      ...base,
      index: buildResourceIndex(base.folderRows!, [...base.index!.documents, icon]),
    };
    open("d-icon");
    draw();
    expect(screen.getByText("This file can't be previewed yet")).toBeInTheDocument();
  });
});
