import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { PageAddressContext } from "@repo/ui/web/page-move";
import { landsAs, opened, paneKeyOf } from "../shell/screen";
import { PaneKeyContext, ScreenContext } from "../shell/use-address";
import { PaneFrameContext, type PaneFrame } from "../ui/pane-frame";
import { FileDidntArrive } from "../ui/pdf-pieces";
import { FileRecord } from "./resource-file";
import { useNoteFoundFile } from "./file-from";

/**
 * The file viewer (3C7, #7299; boards R4File, R4FileWide): a file opened by
 * its address, its 56 row, the floating control, a PDF fetched once
 * however it is zoomed, a photo, and a file that can't be previewed. The
 * ways in and out are `resources-moves.spec.tsx`'s.
 */

const state = vi.hoisted(() => ({
  data: null as unknown,
  /** Sends the page to Google to link it. */
  link: vi.fn(async () => {}),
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
  preview: undefined as { state: string; url: string | null } | undefined,
  rereadPreview: vi.fn(),
}));

const pdf = vi.hoisted(() => ({
  openPdf: vi.fn(),
  loadPdfJs: vi.fn(async () => ({})),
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
vi.mock("../settings/use-link-sign-in", () => ({
  useLinkSignIn: () => ({ link: state.link, linking: null, unmet: null }),
  useLinkSignInReturn: () => {},
}));
vi.mock("@repo/observability/identified-posthog", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/observability/identified-posthog")
  >()),
  captureUiEvent: vi.fn(),
}));

// The page's Documents view, with no Backwork and nothing held.
vi.mock("@repo/hooks/shell-look", async () => ({
  useShellLook: (await import("../shell/use-shell-access")).useShellAccess,
}));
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

const draw = () => render(<FileRecord />);

/** The same, over the page at `address`, where the file was pressed. */
function drawOver(address: string) {
  const over = opened(
    landsAs(address),
    null,
    `/documents?${state.params.toString()}`,
  )!.to;
  return render(
    <ScreenContext value={over}>
      <PaneKeyContext value={paneKeyOf(over)}>
        <FileRecord />
      </PaneKeyContext>
    </ScreenContext>,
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

/** `PAGES` pages, all there, each a letter page unless `own` says. */
const openedPdf = (own: Record<number, object> = {}) => ({
  doc: { numPages: PAGES },
  sizes: Array.from(
    { length: PAGES },
    (_, at) => own[at + 1] ?? { width: 612, height: 792 },
  ),
  rest: null as null | (() => Promise<unknown>),
});

beforeEach(() => {
  state.data = data();
  state.queried = [];
  state.links = {};
  state.preview = undefined;
  state.documentQuery.data = { downloadUrl: "https://storage/inline" };
  state.documentQuery.isError = false;
  state.documentQuery.error = null;
  pdf.openPdf.mockReset();
  pdf.openPdf.mockImplementation(async () => openedPdf());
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
  it("draws the 56 row: its name and the Drive mark (R4File)", async () => {
    open("d-letters");
    draw();
    const title = screen.getByRole("heading", { level: 1 });
    expect(title).toHaveTextContent("How to Order Letters");
    expect(
      within(title).getByRole("img", { name: "From Google Drive" }),
    ).toBeInTheDocument();
    await screen.findByText(`Page 1 of ${PAGES}`);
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
    expect(within(facts).getByText("Permissions")).toBeInTheDocument();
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
      rerender(<FileRecord />);
      expect(name()).toBeEnabled();
      // The list arriving never starts the file over.
      expect(pdf.openPdf).toHaveBeenCalledTimes(1);
    });

    it("is headed by nothing until its name is here, not by Resources", () => {
      linked({ loading: true }, null);
      open("d-bylaws");
      const { rerender } = draw();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^$/);
      state.data = data();
      rerender(<FileRecord />);
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        "Bylaws",
      );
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
    expect(state.replace).toHaveBeenCalledWith("/meetings/meeting-1");
  });
});

describe("a PDF", () => {
  it("starts its reader before its link is in, and no other file does", () => {
    state.documentQuery.data = undefined;
    open("d-bylaws");
    draw();
    expect(pdf.loadPdfJs).toHaveBeenCalled();
    expect(pdf.openPdf).not.toHaveBeenCalled();
    cleanup();
    pdf.loadPdfJs.mockClear();
    open("d-photo");
    draw();
    expect(pdf.loadPdfJs).not.toHaveBeenCalled();
  });

  it("is fetched once, however it is zoomed or fitted", async () => {
    open("d-bylaws");
    draw();
    const controls = await screen.findByRole("toolbar", {
      name: "Page and zoom",
    });
    expect(pdf.openPdf).toHaveBeenCalledTimes(1);
    expect(pdf.openPdf).toHaveBeenCalledWith(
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

    expect(pdf.openPdf).toHaveBeenCalledTimes(1);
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

  it("names each page for a screen reader", async () => {
    open("d-bylaws");
    draw();
    expect(
      await screen.findByRole("img", { name: `Bylaws, page 2 of ${PAGES}` }),
    ).toBeInTheDocument();
  });

  it("says the file didn't load, and tries again", async () => {
    pdf.openPdf.mockRejectedValueOnce(new FileDidntArrive());
    open("d-bylaws");
    draw();
    expect(await screen.findByText("The file didn't load")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.documentQuery.refetch).toHaveBeenCalled();
    expect(await screen.findByText(`Page 1 of ${PAGES}`)).toBeInTheDocument();
    expect(pdf.openPdf).toHaveBeenCalledTimes(2);
  });
});

/** How opening files went (`file-opened`, #9236). */
const recorded = () =>
  vi
    .mocked(captureUiEvent)
    .mock.calls.filter(([event]) => event === "file-opened")
    .map(([, facts]) => facts);

describe("a large PDF, open before all of it is here", () => {
  /** Opens it, and what brings its rest. */
  function openLarge() {
    let bring!: (all: unknown) => void;
    const large = openedPdf();
    large.rest = () => new Promise((done) => (bring = done));
    pdf.openPdf.mockResolvedValue(large);
    open("d-bylaws");
    const view = draw();
    return {
      large,
      view,
      bring: (all: unknown) => act(async () => bring(all)),
    };
  }
  const pages = () => screen.getAllByRole("img", { name: /^Bylaws, page / });
  const tall = (page: Element) =>
    parseFloat((page as HTMLElement).style.height);
  /** Each page under the last, as tall as it says, in a view one page high. */
  function layOut() {
    pages().forEach((page, at, all) => {
      const place = page.parentElement!;
      Object.defineProperty(place, "offsetHeight", { get: () => tall(page) });
      Object.defineProperty(place, "offsetTop", {
        get: () => all.slice(0, at).reduce((sum, one) => sum + tall(one), 0),
      });
    });
    const stage = pages()[0]!.closest<HTMLElement>("[tabindex='0']")!;
    const letter = tall(pages()[0]!);
    Object.defineProperty(stage, "clientHeight", { value: letter });
    stage.scrollTo = vi.fn((to) => {
      stage.scrollTop = (to as ScrollToOptions).top!;
    });
    const scrollTo = (pagesDown: number) => {
      stage.scrollTop = letter * pagesDown;
      fireEvent.scroll(stage);
    };
    return { stage, letter, scrollTo };
  }

  it("draws its first page before it asks for any other", async () => {
    let drawn!: () => void;
    pdf.drawPdfPage.mockImplementationOnce(() => ({
      done: new Promise<void>((done) => (drawn = done)),
      cancel: vi.fn(),
    }));
    openLarge();
    await screen.findByText(`Page 1 of ${PAGES}`);
    // The page is drawn just after its words are.
    await waitFor(() => expect(pdf.drawPdfPage).toHaveBeenCalled());
    expect(pdf.drawPdfPage.mock.calls.map((call) => call[1])).toEqual([1]);
    expect(recorded()).toEqual([]);
    await act(async () => drawn());
    expect(pdf.drawPdfPage.mock.calls.length).toBeGreaterThan(1);
    expect(recorded()).toEqual([
      expect.objectContaining({ outcome: "shown", way: "viewer", type: "pdf" }),
    ]);
  });

  it("gives a page its own size as it is drawn, and every page theirs at the end", async () => {
    pdf.drawPdfPage.mockImplementation(
      (_doc, page: number, _canvas, _scale, onSize) => {
        if (page === 2) onSize({ width: 612, height: 396 });
        return { done: Promise.resolve(), cancel: vi.fn() };
      },
    );
    const { large, bring } = openLarge();
    await screen.findByText(`Page 1 of ${PAGES}`);
    const height = (page: number) =>
      parseFloat(pages()[page - 1]!.style.height);
    const letter = height(1);
    await waitFor(() => expect(height(2)).toBeCloseTo(letter / 2));
    expect(height(30)).toBe(letter);
    await bring({
      ...openedPdf({
        2: { width: 612, height: 396 },
        30: { width: 612, height: 396 },
      }),
      doc: large.doc,
    });
    expect(height(30)).toBeCloseTo(letter / 2);
    expect(pdf.destroyPdf).not.toHaveBeenCalled();
  });

  it("draws a page that turns out wider to the width there was, so none shrinks", async () => {
    const { large, bring } = openLarge();
    await screen.findByText(`Page 1 of ${PAGES}`);
    const width = pages()[0]!.style.width;
    await bring({
      ...openedPdf({ 30: { width: 1224, height: 792 } }),
      doc: large.doc,
    });
    expect(pages()[0]!.style.width).toBe(width);
    expect(pages()[29]!.style.width).toBe(width);
    expect(parseFloat(pages()[29]!.style.height)).toBeCloseTo(
      parseFloat(pages()[0]!.style.height) / 2,
    );
  });

  it("leaves what is being read where it is when a page above takes its size", async () => {
    const { large, bring } = openLarge();
    await screen.findByText(`Page 1 of ${PAGES}`);
    const { stage, letter, scrollTo } = layOut();
    // A quarter of the way down page 11.
    scrollTo(10.25);
    await bring({
      ...openedPdf({ 3: { width: 612, height: 396 } }),
      doc: large.doc,
    });
    expect(stage.scrollTop).toBeCloseTo(letter * 9.75, 0);
  });

  it("holds the page being read when the one above it, half on screen, takes its size", async () => {
    const { large, bring } = openLarge();
    await screen.findByText(`Page 1 of ${PAGES}`);
    const { stage, letter, scrollTo } = layOut();
    // Page 12 starts half way down the view.
    scrollTo(10.5);
    await bring({
      ...openedPdf({ 11: { width: 612, height: 396 } }),
      doc: large.doc,
    });
    expect(pages()[11]!.parentElement!.offsetTop - stage.scrollTop).toBeCloseTo(
      letter / 2,
      0,
    );
  });

  it("counts only the pages a mended file turns out to have", async () => {
    const { bring } = openLarge();
    await screen.findByText(`Page 1 of ${PAGES}`);
    const { scrollTo } = layOut();
    const mended = openedPdf();
    await bring({ ...mended, sizes: mended.sizes.slice(0, 24) });
    scrollTo(4);
    expect(screen.getByText("Page 5 of 24")).toBeInTheDocument();
  });

  it("goes over to the mended file when its list of pages was broken", async () => {
    const { large, bring } = openLarge();
    await screen.findByText(`Page 1 of ${PAGES}`);
    const mended = openedPdf();
    await bring(mended);
    expect(pdf.destroyPdf).toHaveBeenCalledWith(large.doc);
    await waitFor(() =>
      expect(pdf.drawPdfPage.mock.lastCall![0]).toBe(mended.doc),
    );
  });

  it("says so when a piece will never come", async () => {
    openLarge();
    await waitFor(() => expect(recorded()).toHaveLength(1));
    const [, options] = pdf.openPdf.mock.lastCall!;
    act(() => options.failed(new FileDidntArrive()));
    expect(screen.getByText("The file didn't load")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(recorded().at(-1)).toMatchObject({
      outcome: "lost",
      code: "FileDidntArrive",
    });
  });

  it("says nothing for a file whose first page can't be drawn, but records it", async () => {
    pdf.drawPdfPage.mockImplementation((_doc, page: number) => ({
      done: page === 1 ? Promise.reject(new Error("bad")) : Promise.resolve(),
      cancel: vi.fn(),
    }));
    openLarge();
    await waitFor(() => expect(recorded()).toHaveLength(1));
    expect(recorded()).toEqual([
      expect.objectContaining({
        outcome: "failed",
        code: "page",
        from: "link",
      }),
    ]);
    expect(pages()).toHaveLength(PAGES);
  });

  it("records how large it is, a piece that isn't coming, and one left before it showed", async () => {
    openLarge();
    await waitFor(() => expect(recorded()).toHaveLength(1));
    const [, options] = pdf.openPdf.mock.lastCall!;
    act(() => {
      options.sized(3 * 1024 * 1024);
      options.stuck();
    });
    expect(recorded().at(-1)).toMatchObject({
      outcome: "lost",
      code: "piece",
      mb: 3,
    });
    cleanup();
    pdf.openPdf.mockReturnValue(new Promise(() => undefined));
    open("d-bylaws");
    draw().unmount();
    expect(recorded().at(-1)).toMatchObject({ outcome: "left" });
  });

  it("asks for a fresh link when its own stops working", async () => {
    openLarge();
    await screen.findByText(`Page 1 of ${PAGES}`);
    state.documentQuery.refetch.mockResolvedValueOnce({
      data: { downloadUrl: "https://storage/next" },
    });
    const [, options] = pdf.openPdf.mock.lastCall!;
    expect(await options.freshUrl()).toBe("https://storage/next");
  });
});

describe("the record of a file opened", () => {
  it.each([
    ["/chat?channel=c1", "chat"],
    ["/events?event=e1", "event"],
    ["/documents?folder=House", "documents"],
    ["/documents?view=backwork", "backwork"],
    ["/members", "link"],
  ])("says it was opened from %s", async (address, from) => {
    open("d-bylaws");
    drawOver(address);
    await waitFor(() =>
      expect(recorded()).toEqual([
        expect.objectContaining({ outcome: "shown", from }),
      ]),
    );
  });

  it("says it was opened from Search, over whatever page that was", async () => {
    const { result } = renderHook(() => useNoteFoundFile());
    act(() => result.current("d-bylaws"));
    open("d-bylaws");
    drawOver("/chat?channel=c1");
    await waitFor(() =>
      expect(recorded()).toEqual([
        expect.objectContaining({ outcome: "shown", from: "find" }),
      ]),
    );
  });

  it("says a photo showed, or didn't load", () => {
    open("d-photo");
    draw();
    fireEvent.load(screen.getByRole("img", { name: "House photo" }));
    expect(recorded().at(-1)).toMatchObject({ outcome: "shown", type: "jpg" });
    fireEvent.error(screen.getByRole("img", { name: "House photo" }));
    expect(recorded().at(-1)).toMatchObject({ outcome: "lost", code: "image" });
  });

  it("says its link never came", () => {
    state.documentQuery.data = undefined;
    state.documentQuery.isError = true;
    open("d-bylaws");
    draw();
    expect(recorded()).toEqual([
      expect.objectContaining({ outcome: "failed", code: "link", type: "pdf" }),
    ]);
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
    expect(pdf.openPdf).not.toHaveBeenCalled();
  });

  it("offers a Sheet with no copy in Google Drive, with Download beside it", () => {
    open("d-sheet");
    draw();
    expect(
      screen.getByText("This file can't be previewed"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Open in Google Drive" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Download" }),
    ).toBeInTheDocument();
    expect(recorded()).toEqual([
      expect.objectContaining({
        outcome: "failed",
        code: "no-copy",
        type: "xlsx",
      }),
    ]);
  });

  it("asks a member with no Google account to link one before Drive (#6598)", async () => {
    open("d-sheet");
    state.data = { ...(state.data as ResourcesData), linkGoogle: true };
    draw();
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: "Open in Google Drive" }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Link a Google account to open this in Drive",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Link Google" }),
    );
    expect(state.link).toHaveBeenCalledWith("google");
    await user.click(within(dialog).getByRole("button", { name: "Not now" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("offers Download for a file that isn't on Drive and can't be previewed, and asks for no link", () => {
    open("d-notes");
    draw();
    expect(state.queried.every((query) => !query.enabled)).toBe(true);
    expect(
      screen.getByText("Download it to open it on your device"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Open in Google Drive" }),
    ).toBeNull();
  });
});

describe("a Word, Excel or PowerPoint file", () => {
  it("waits as a PDF does while its copy is made, then draws that", async () => {
    state.preview = { state: "converting", url: null };
    open("d-sheet");
    const view = draw();
    expect(pdf.loadPdfJs).toHaveBeenCalled();
    expect(pdf.openPdf).not.toHaveBeenCalled();
    expect(screen.queryByText(/can't be previewed/)).toBeNull();
    expect(state.queried.every((query) => !query.enabled)).toBe(true);

    state.preview = { state: "ready", url: "https://storage/copy" };
    view.rerender(<FileRecord />);
    expect(await screen.findByText(`Page 1 of ${PAGES}`)).toBeInTheDocument();
    expect(pdf.openPdf.mock.calls[0]![0]).toBe("https://storage/copy");
    await waitFor(() =>
      expect(recorded()).toEqual([
        expect.objectContaining({ outcome: "shown", type: "xlsx" }),
      ]),
    );
  });

  it("says it didn't load when the copy couldn't be made, and tries again", async () => {
    state.preview = { state: "failed", url: null };
    state.rereadPreview.mockImplementation(() => {
      state.preview = { state: "ready", url: "https://storage/copy" };
    });
    open("d-sheet");
    const view = draw();
    expect(screen.getByText("The file didn't load")).toBeInTheDocument();
    // The file itself is still there to be had.
    expect(
      screen.getByRole("link", { name: "Open in Google Drive" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Download" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    // The copy's read says so itself; this stand-in only when asked again.
    view.rerender(<FileRecord />);
    expect(await screen.findByText(`Page 1 of ${PAGES}`)).toBeInTheDocument();
  });

  it("records the wait for its copy as part of opening it, once", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(10_000);
    state.preview = { state: "converting", url: null };
    open("d-sheet");
    const view = draw();
    now.mockReturnValue(14_000);
    state.preview = { state: "ready", url: "https://storage/copy" };
    pdf.openPdf.mockRejectedValueOnce(new FileDidntArrive());
    view.rerender(<FileRecord />);
    await screen.findByText("The file didn't load");
    expect(recorded()).toEqual([
      expect.objectContaining({ outcome: "failed", ms: 4_000 }),
    ]);
    // Try again waits for no copy, so it starts from the press.
    now.mockReturnValue(20_000);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText(`Page 1 of ${PAGES}`);
    expect(recorded().at(-1)).toMatchObject({ outcome: "shown", ms: 0 });
    now.mockRestore();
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

  it("knows a page is being read, though the reader went past the first before it was drawn", async () => {
    pdf.drawPdfPage.mockImplementation((_doc, page: number) => ({
      done: page === 1 ? new Promise(() => undefined) : Promise.resolve(),
      cancel: vi.fn(),
    }));
    open("d-bylaws");
    draw();
    await screen.findByText(`Page 1 of ${PAGES}`);
    const [, options] = pdf.openPdf.mock.lastCall!;
    expect(options.showing()).toBe(false);
    const stage = screen
      .getAllByRole("img", { name: /^Bylaws, page / })[0]!
      .closest<HTMLElement>("[tabindex='0']")!;
    stage.scrollTop = 9_000;
    fireEvent.scroll(stage);
    FakeObserver.last!.show([9], [1, 2]);
    await waitFor(() => expect(options.showing()).toBe(true));
    expect(recorded()).toEqual([expect.objectContaining({ outcome: "shown" })]);
  });

  it("keeps the page being read when the pane changes width", async () => {
    let resize!: (width: number) => void;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(told: (entries: object[]) => void) {
          resize = (width) => act(() => told([{ contentRect: { width } }]));
        }
        observe() {}
        disconnect() {}
      },
    );
    open("d-bylaws");
    draw();
    await screen.findByText(`Page 1 of ${PAGES}`);
    const pages = screen.getAllByRole("img", { name: /^Bylaws, page / });
    const stage = pages[0]!.closest<HTMLElement>("[tabindex='0']")!;
    resize(1_000);
    const tall = () => parseFloat(pages[0]!.style.height);
    pages.forEach((page, at) => {
      const place = page.parentElement!;
      Object.defineProperty(place, "offsetHeight", { get: tall });
      Object.defineProperty(place, "offsetTop", { get: () => at * tall() });
    });
    Object.defineProperty(stage, "clientHeight", { value: 700 });
    stage.scrollTo = vi.fn((to) => {
      stage.scrollTop = (to as ScrollToOptions).top!;
    });
    const wide = tall();
    stage.scrollTop = 19.5 * wide;
    fireEvent.scroll(stage);
    resize(600);
    expect(tall()).toBeLessThan(wide);
    expect(stage.scrollTop).toBeCloseTo(19.5 * tall(), 0);
  });
});

describe("going back to a PDF", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** One of 1,000 wide, whose pages jsdom places by the height they ask for. */
  async function opens(back: boolean) {
    const view = render(
      <PageAddressContext
        value={{
          pathname: "/documents",
          search: new URLSearchParams("document=d-bylaws") as never,
        }}
      >
        <PaneFrameContext
          value={
            {
              spot: "middle",
              back: null,
              onClose: null,
              resize: null,
              top: true,
              cameBack: () => back,
              onNamed: vi.fn(),
              onOwnPane: vi.fn(),
              onClearSide: vi.fn(),
            } as unknown as PaneFrame
          }
        >
          <FileRecord />
        </PaneFrameContext>
      </PageAddressContext>,
    );
    const first = (
      await screen.findAllByRole("img", { name: /^Bylaws, page / })
    )[0]!;
    return {
      view,
      stage: first.closest<HTMLElement>("[tabindex='0']")!,
      tall: () => parseFloat(first.style.height),
    };
  }

  it("opens where it was left, at its zoom, and anew from its top", async () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private told: (entries: object[]) => void) {}
        observe() {
          this.told([{ contentRect: { width: 1_000 } }]);
        }
        disconnect() {}
      },
    );
    const proto = HTMLElement.prototype;
    vi.spyOn(proto, "clientHeight", "get").mockReturnValue(700);
    vi.spyOn(proto, "offsetHeight", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      const page = this.dataset.page && (this.firstElementChild as HTMLElement);
      return page ? parseFloat(page.style.height) : 0;
    });
    vi.spyOn(proto, "offsetTop", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return (Number(this.dataset.page ?? 1) - 1) * this.offsetHeight;
    });
    proto.scrollTo = function (this: HTMLElement, to: ScrollToOptions) {
      this.scrollTop = to.top!;
    } as never;
    open("d-bylaws");

    const left = await opens(false);
    const fitted = left.tall();
    await userEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    const zoomed = left.tall();
    expect(zoomed).toBeGreaterThan(fitted);
    left.stage.scrollTop = 11.25 * zoomed;
    fireEvent.scroll(left.stage);
    left.view.unmount();

    const again = await opens(true);
    expect(again.tall()).toBe(zoomed);
    expect(again.stage.scrollTop).toBeCloseTo(11.25 * zoomed, 0);
    again.view.unmount();

    const anew = await opens(false);
    expect(anew.tall()).toBe(fitted);
    expect(anew.stage.scrollTop).toBe(0);
    delete (proto as Partial<HTMLElement>).scrollTo;
  });
});

describe("following the reader", () => {
  it("counts the page under the top third of the view as it scrolls", async () => {
    open("d-bylaws");
    draw();
    await screen.findByText(`Page 1 of ${PAGES}`);
    const pages = screen.getAllByRole("img", { name: /^Bylaws, page / });
    pages.forEach((page, at) =>
      Object.defineProperty(page.parentElement!, "offsetTop", {
        value: at * 1000,
        configurable: true,
      }),
    );
    const stage = pages[0]!.closest<HTMLElement>("[tabindex='0']")!;
    Object.defineProperty(stage, "clientHeight", {
      value: 900,
      configurable: true,
    });
    Object.defineProperty(stage, "scrollHeight", { value: 40_000 });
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

describe("a file that changes while it is open", () => {
  it("keeps a photo, and its zoom, when its link is renewed", async () => {
    state.links = { "d-photo": "https://storage/photo-1" };
    open("d-photo");
    const view = draw();
    const controls = screen.getByRole("toolbar", { name: "Page and zoom" });
    await userEvent.click(
      within(controls).getByRole("button", { name: "Zoom in" }),
    );
    state.links = { "d-photo": "https://storage/photo-2" };
    view.rerender(<FileRecord />);
    expect(screen.getByRole("img", { name: "House photo" })).toHaveAttribute(
      "src",
      "https://storage/photo-1",
    );
    expect(
      within(controls).getByRole("button", { name: "110%, Back to fit" }),
    ).toBeInTheDocument();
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
      screen.getByText("This file can't be previewed"),
    ).toBeInTheDocument();
  });
});
