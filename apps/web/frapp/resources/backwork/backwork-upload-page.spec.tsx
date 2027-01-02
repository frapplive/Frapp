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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useSyncExternalStore, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FrappClientProvider,
  type BackworkDraft,
  type FrappClient,
} from "@repo/hooks";
import {
  BackworkBatch,
  type BackworkCalls,
  type BackworkFile,
  type BackworkRead,
} from "@repo/hooks/backwork-batch";
import {
  PaneFrameContext,
  type OwnPanePlace,
  type PaneFrame,
} from "../../ui/pane-frame";
import { BackworkUploadPage } from "./backwork-upload-page";

/**
 * Backwork's Upload page on the web (#9546): the open file's pages beside
 * every other file. The batch is the real one, over a stand-in for what this
 * tab does to a file.
 */
const state = vi.hoisted(() => ({
  search: "",
  listeners: new Set<() => void>(),
  push: vi.fn(),
  permissions: ["backwork:upload"] as string[] | undefined,
  permissionsFailed: false,
  hold: null as string | null,
  /** Where the list of files stands. */
  files: "beside" as OwnPanePlace,
  batch: null as unknown,
  device: null as unknown,
  toast: vi.fn(),
}));
const go = vi.hoisted(() => ({
  set(changes: Record<string, string | null>) {
    const params = new URLSearchParams(state.search);
    for (const [name, value] of Object.entries(changes)) {
      if (value === null) params.delete(name);
      else params.set(name, value);
    }
    state.search = params.toString();
    for (const tell of state.listeners) tell();
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push }),
  usePathname: () => "/backwork/upload",
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(
        (tell) => {
          state.listeners.add(tell);
          return () => state.listeners.delete(tell);
        },
        () => state.search,
      ),
    ),
}));
const address = vi.hoisted(() => ({
  push: vi.fn((changes: Record<string, string | null>) => go.set(changes)),
  replace: vi.fn((changes: Record<string, string | null>) => go.set(changes)),
  close: vi.fn((names: string[]) =>
    go.set(Object.fromEntries(names.map((name) => [name, null]))),
  ),
}));
vi.mock("../../shell/use-address", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../shell/use-address")>()),
  useAddress: () => address,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMyPermissions: () => ({
    isError: state.permissionsFailed,
    error: state.permissionsFailed ? new TypeError("Failed to fetch") : null,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/ui/web/toast")>()),
  tellNoticeAs: () => state.toast,
}));
vi.mock("@/lib/stores/chapter-store", () => ({
  useChapterStore: (pick: (s: { activeChapterId: string }) => unknown) =>
    pick({ activeChapterId: "c1" }),
}));
vi.mock("@/lib/auth/use-auth-user-id", () => ({ useAuthUserId: () => "u1" }));
vi.mock("../../shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: { permissions: state.permissions, enabledModules: {} },
    places: new Set(),
  }),
}));
vi.mock("../../ui/pane-frame", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../ui/pane-frame")>()),
  useOwnPane: () => state.files,
}));
vi.mock("../../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
vi.mock("../../ask/meet-dialog", () => ({
  useMeetGate: () => ({
    ensureConsent: async () => true,
    consentDialog: null,
  }),
}));
vi.mock("@/lib/backwork-upload/session", () => ({
  backworkSession: () => ({
    batch: state.batch,
    device: state.device,
    setOnScreen: () => undefined,
  }),
}));
// Its pages as plain boxes of a known size, with what is laid over each.
vi.mock("../file-view", () => ({
  FileSkeleton: () => <div>Loading pages</div>,
  PdfFile: ({ url }: { url: string }) => <div>PDF at {url}</div>,
  PdfPages: ({
    startAt,
    over,
  }: {
    startAt: number | null;
    over: (page: number, size: object) => ReactNode;
  }) => (
    <div data-testid="pages" data-start={startAt}>
      {over(1, { width: 600, height: 800 })}
    </div>
  ),
}));
vi.mock("../../ui/pdf", () => ({ readPageSizes: async () => [] }));

/** Saves wait up to a second for the files beside them. */
const SAVED = { timeout: 3_000 };
const PDF = "application/pdf";
const MATH = {
  department_code: "MATH",
  course_number: "1020",
  semester: "Spring",
  year: 2026,
  professor_name: "Priya Raman",
} as const;
const NAME = { x: 60, y: 20, width: 100, height: 20, why: "member" } as const;

const draft = (
  id: string,
  fields: NonNullable<BackworkDraft["draft_fields"]>,
  type = "pdf",
): BackworkDraft => ({
  id,
  storage_path: `chapters/c1/backwork/${id}/${id}.${type}`,
  is_redacted: false,
  created_at: "2027-01-01T00:00:00Z",
  draft_fields: { title: id, ...MATH, ...fields },
});

let drafts: BackworkDraft[];
let calls: Record<string, ReturnType<typeof vi.fn>>;
let batch: BackworkBatch<BackworkFile>;
const reads: Record<string, Partial<BackworkRead>> = {};

beforeEach(() => {
  state.search = "";
  state.permissions = ["backwork:upload"];
  state.permissionsFailed = false;
  state.hold = null;
  state.files = "beside";
  drafts = [];
  vi.clearAllMocks();
  calls = {
    links: vi.fn(async (files: unknown[]) =>
      files.map((_, n) => ({
        signedUrl: "https://s.test",
        storagePath: `${n}`,
      })),
    ),
    save: vi.fn(async (files: { storage_path: string; title?: string }[]) =>
      files.map(({ storage_path, ...fields }) => ({
        storage_path,
        resource: draft(fields.title ?? storage_path, fields),
      })),
    ),
    sort: vi.fn(
      async ({ files }: { files: { ref: string; path: string }[] }) => ({
        status: "ok",
        files: files.map(({ ref }) => ({
          ref,
          fields: { ...MATH, assignment_type: "Notes" },
          unsure: [],
        })),
      }),
    ),
    findNames: vi.fn(async () => ({ status: "ok", pages: [] })),
    edit: vi.fn(async () => undefined),
    check: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
    drafts: vi.fn(async () => drafts),
  };
  state.device = {
    read: async (file: BackworkFile) => ({
      hash: file.name,
      pages:
        file.contentType === PDF
          ? [{ width: 600, height: 800, chars: 90 }]
          : null,
      found: {},
      words: "",
      path: file.path,
      ...reads[file.name],
    }),
    picture: async () => ({ image: "/9j/", width: 1, height: 1 }),
    cover: async () => ({ body: null, size: 1, hash: "covered" }),
    original: async () => null,
    put: async () => undefined,
    stored: ({ id, name, contentType }: Record<string, string>) => ({
      name,
      path: id,
      size: 0,
      contentType,
    }),
    forget: () => undefined,
    open: async () => ({ doc: {}, close: () => undefined }),
    text: async ({ name }: BackworkFile) => `Words of ${name}`,
  };
  batch = new BackworkBatch<BackworkFile>({
    device: state.device as never,
    calls: () => calls as unknown as BackworkCalls,
    guard: () => undefined,
    onChangeLost: vi.fn(),
    onSaved: () => undefined,
  });
  state.batch = batch;
});
afterEach(() => {
  cleanup();
  batch.stop();
});

const published = vi.fn();
function draw(frame: PaneFrame | null = null) {
  const ok = { response: new Response(null, { status: 200 }) };
  const client = {
    GET: async (path: string) => ({
      ...ok,
      data: path === "/v1/backwork/drafts" ? drafts : [],
    }),
    POST: async (_: string, { body }: { body: { ids: string[] } }) => {
      published(body.ids);
      return {
        ...ok,
        data: { published: body.ids.map((id) => ({ id })), failed: [] },
      };
    },
  } as unknown as FrappClient;
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <FrappClientProvider client={client} chapterId="c1">
        <PaneFrameContext value={frame}>
          <BackworkUploadPage />
        </PaneFrameContext>
      </FrappClientProvider>
    </QueryClientProvider>,
  );
}
const list = () => screen.getByRole("region", { name: /^\d+ files?$/ });
const title = () => screen.getByRole("textbox", { name: "Title" });
const row = (name: string) =>
  within(list()).getByRole("button", { name: new RegExp(`^${name}`) });

describe("who may upload", () => {
  it("says so to a role that can't", () => {
    state.permissions = ["backwork:view"];
    draw();
    expect(screen.getByText(/Your role can't upload backwork/)).toBeVisible();
    expect(screen.queryByTestId("backwork-file-input")).toBeNull();
  });

  it("offers another try when the role couldn't be read", () => {
    state.permissions = undefined;
    state.permissionsFailed = true;
    draw();
    expect(
      screen.getByText("Couldn't check whether you can upload backwork"),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  it("greys adding and publishing while the chapter's plan holds writes", async () => {
    state.hold = "Read only";
    drafts = [draft("Exam 1", { assignment_type: "Notes" })];
    draw();
    await waitFor(() => list());
    expect(screen.getByRole("button", { name: "Add files" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /^Publish 1/ }),
    ).toHaveAccessibleDescription(/Read only/);
  });
});

describe("adding files", () => {
  it("starts as one place to drop them, and says which weren't added and why", async () => {
    draw();
    expect(await screen.findByText("Drop files or folders here")).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Publish/ })).toBeNull();
    fireEvent.change(screen.getByTestId("backwork-file-input"), {
      target: {
        files: [
          new File(["x"], "lecture 2.md"),
          new File(["x"], "recording.mp4", { type: "video/mp4" }),
        ],
      },
    });
    await screen.findByRole("button", { name: "Publish 1" }, SAVED);
    expect(calls.sort).toHaveBeenCalledOnce();
    expect(await screen.findByText("Words of lecture 2.md")).toBeVisible();
    const fold = screen.getByRole("button", { name: "1 file not added" });
    expect(screen.queryByText("recording.mp4")).toBeNull();
    await userEvent.click(fold);
    expect(screen.getByText("This kind of file can't be added")).toBeVisible();
    await userEvent.click(
      screen.getByRole("button", { name: "Remove: recording.mp4" }),
    );
    expect(screen.queryByText(/not added/)).toBeNull();
  });

  it("fills in the class it was opened from", async () => {
    state.search = "department=CHEM&number=1010";
    const add = vi.spyOn(batch, "add");
    draw();
    fireEvent.change(await screen.findByTestId("backwork-file-input"), {
      target: { files: [new File(["x"], "a.md")] },
    });
    expect(add.mock.calls[0]![1]).toMatchObject({
      department_code: "CHEM",
      course_number: "1010",
    });
  });
});

describe("a folder of files", () => {
  beforeEach(() => {
    drafts = [
      draft("Exam 1", {
        assignment_type: "Exam",
        document_variant: "Blank Copy",
      }),
      draft("Exam 2", {
        assignment_type: "Exam",
        document_variant: "Student Copy",
        pages_unchecked: true,
      }),
      draft("Exam 3", {
        assignment_type: "Exam",
        document_variant: "Student Copy",
        pages_unchecked: true,
      }),
      draft("Lecture 1", { assignment_type: "Notes" }, "md"),
    ];
  });

  it("opens what needs a person first, and the next one once it looks right", async () => {
    draw();
    await waitFor(() => expect(title()).toHaveValue("Exam 2"));
    expect(screen.getByText("1 of 4")).toBeVisible();
    expect(
      within(list()).getByRole("region", { name: "Check these" }),
    ).toHaveTextContent(/Exam 2.*Exam 3/);
    expect(screen.getByRole("button", { name: "Publish 2" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Looks right" }));
    expect(title()).toHaveValue("Exam 3");
    expect(screen.getByRole("button", { name: "Publish 3" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Looks right" }));
    expect(screen.queryByRole("region", { name: "Check these" })).toBeNull();
    expect(screen.getByRole("button", { name: "Publish 4" })).toBeEnabled();
  });

  it("steps through them with the arrow keys, but not from a field", async () => {
    draw();
    await waitFor(() => expect(title()).toHaveValue("Exam 2"));
    await userEvent.keyboard("{ArrowRight}");
    expect(title()).toHaveValue("Exam 3");
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(title()).toHaveValue("Exam 1");
    await userEvent.type(title(), "{ArrowRight}");
    expect(title()).toHaveValue("Exam 1");
  });

  it("sets a detail for all of them, and for the picked ones", async () => {
    draw();
    await waitFor(() => list());
    const all = within(list()).getByRole("region", { name: "For all" });
    await userEvent.click(within(all).getByText("Spring 2026"));
    await userEvent.keyboard("Fall 2025{Enter}");
    expect(state.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({ line: "Fall 2025 for all 4" }),
    );
    await userEvent.click(screen.getByLabelText("Select Exam 1"));
    const some = within(list()).getByRole("region", { name: "For 1 selected" });
    expect(screen.queryByRole("region", { name: "For all" })).toBeNull();
    await userEvent.click(within(some).getByText("Fall 2025"));
    await userEvent.keyboard("Spring 2024{Enter}");
    expect(row("Exam 1").closest("div")!.parentElement).toHaveTextContent(
      "Spring 2024",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Clear selection" }),
    );
    expect(screen.getByRole("region", { name: "For all" })).toBeVisible();
  });

  it("covers what is dragged across, moves a box, and uncovers what is pressed", async () => {
    draw();
    const page = await screen.findByTestId("page-boxes");
    page.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 300, height: 400 }) as DOMRect;
    let caught = false;
    page.setPointerCapture = () => void (caught = true);
    page.hasPointerCapture = () => caught;
    const drag = (type: string, x: number, y: number) =>
      fireEvent(
        page,
        Object.assign(
          new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }),
          {
            pointerId: 1,
            pointerType: "mouse",
          },
        ),
      );
    drag("pointerdown", 10, 10);
    drag("pointermove", 60, 20);
    drag("pointerup", 60, 20);
    const open = () =>
      batch.getState().items.find(({ draftId }) => draftId === "Exam 2")!;
    // The page is drawn at half its size.
    expect(open().boxes).toEqual({
      1: [{ x: 20, y: 20, width: 100, height: 20 }],
    });
    caught = false;
    drag("pointerdown", 20, 15);
    drag("pointermove", 70, 115);
    drag("pointerup", 70, 115);
    expect(open().boxes).toEqual({
      1: [{ x: 120, y: expect.closeTo(220), width: 100, height: 20 }],
    });
    await userEvent.click(screen.getByRole("button", { name: "Uncover" }));
    expect(open().boxes[1]).toEqual([]);
  });

  it("removes the picked ones from their menu", async () => {
    draw();
    await waitFor(() => list());
    await userEvent.click(screen.getByLabelText("Select all Exams"));
    await userEvent.click(screen.getByLabelText("Select Exam 3"));
    const remove = async (answer: string) => {
      await userEvent.click(screen.getByRole("button", { name: "More" }));
      await userEvent.click(screen.getByRole("menuitem", { name: "Remove" }));
      const asked = screen.getByRole("dialog", { name: "Remove 2 files?" });
      await userEvent.click(
        within(asked).getByRole("button", { name: answer }),
      );
    };
    await remove("Cancel");
    expect(calls.remove).not.toHaveBeenCalled();
    await remove("Remove");
    expect(list()).toHaveAccessibleName("2 files");
    await waitFor(() => expect(calls.remove).toHaveBeenCalledTimes(1));
    expect(calls.remove).toHaveBeenCalledWith([
      expect.any(String),
      expect.any(String),
    ]);
  });

  it("publishes what is ready and leaves the rest open", async () => {
    draw();
    await userEvent.click(
      await screen.findByRole("button", { name: "Publish 2" }),
    );
    await waitFor(() =>
      expect(published).toHaveBeenCalledWith(["Exam 1", "Lecture 1"]),
    );
    await waitFor(() => expect(list()).toHaveAccessibleName("2 files"));
    const said = state.toast.mock.lastCall![0];
    expect(said.line).toBe("2 published");
    act(() => said.action.onAction());
    expect(state.push).toHaveBeenCalledWith(
      expect.stringContaining("class=MATH"),
    );
  });

  it("keeps the class a file is alone in under a block of its own", async () => {
    drafts.push(
      draft("Lab 1", {
        assignment_type: "Lab",
        department_code: "PHYS",
        course_number: "1100",
      }),
    );
    draw();
    await waitFor(() => list());
    expect(screen.queryByRole("region", { name: "For all" })).toBeNull();
    expect(
      screen.getByRole("region", { name: "For MATH 1020" }),
    ).toHaveTextContent("4 files");
    expect(
      screen.getByRole("region", { name: "For PHYS 1100" }),
    ).toHaveTextContent("1 file");
  });
});

it("covers the names it finds without being asked, and says how many", async () => {
  reads["exam.pdf"] = { found: { 1: [NAME] } };
  draw();
  fireEvent.change(await screen.findByTestId("backwork-file-input"), {
    target: { files: [new File(["x"], "exam.pdf", { type: PDF })] },
  });
  expect(await screen.findByRole("button", { name: "Uncover" })).toBeVisible();
  expect(screen.getByRole("img", { name: "1 name covered" })).toBeVisible();
});

it("sorts once Frapp Intelligence is allowed", async () => {
  calls.sort!.mockResolvedValueOnce({ status: "unavailable", files: [] });
  draw();
  fireEvent.change(await screen.findByTestId("backwork-file-input"), {
    target: { files: [new File(["x"], "a.md")] },
  });
  await userEvent.click(
    await screen.findByRole(
      "button",
      { name: "Sort with Frapp Intelligence" },
      SAVED,
    ),
  );
  await waitFor(() => expect(calls.sort).toHaveBeenCalledTimes(2));
  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "Sort with Frapp Intelligence" }),
    ).toBeNull(),
  );
});

it("in a narrow window shows the list, and a file over it", async () => {
  state.files = "over";
  drafts = [
    draft("Exam 1", { assignment_type: "Notes" }),
    draft("Exam 2", { assignment_type: "Notes" }),
  ];
  draw();
  const open = await screen.findByRole("button", { name: /^Exam 1/ });
  expect(screen.queryByRole("textbox", { name: "Title" })).toBeNull();
  await userEvent.click(open);
  expect(title()).toHaveValue("Exam 1");
  expect(address.push).toHaveBeenCalledWith({ file: "Exam 1" });
  // The list that says it for all isn't in sight.
  screen.getByRole("button", { name: /^Term/ });
  await userEvent.click(screen.getByRole("button", { name: "Next file" }));
  expect(title()).toHaveValue("Exam 2");
  // One press back is the list again, however many were stepped through.
  expect(address.replace).toHaveBeenCalledWith({ file: "Exam 2" });
  await userEvent.click(screen.getByRole("button", { name: /2 files/ }));
  expect(screen.queryByRole("textbox", { name: "Title" })).toBeNull();
});

it("gives its files' place to what is opened over the page, and the arrow keys with it", async () => {
  state.files = "hidden";
  drafts = [
    draft("Exam 1", { assignment_type: "Notes" }),
    draft("Exam 2", { assignment_type: "Notes" }),
  ];
  draw({ spot: "middle", top: false } as PaneFrame);
  await waitFor(() => expect(title()).toHaveValue("Exam 1"));
  expect(screen.queryByRole("region", { name: /files$/ })).toBeNull();
  fireEvent.keyDown(document.body, { key: "ArrowRight" });
  expect(title()).toHaveValue("Exam 1");
  // The header's own still step through them.
  await userEvent.click(screen.getByRole("button", { name: "Next file" }));
  expect(title()).toHaveValue("Exam 2");
});
