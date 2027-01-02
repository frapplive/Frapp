import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_BACKWORK_FIELDS, type BackworkDraft } from "@repo/hooks";
import { MemberFacingError } from "@repo/hooks/error-copy";
import { BackworkUploadPage } from "./backwork-upload-page";

/**
 * Backwork's bulk upload in the new look (3C13, #7305; P3HBackworkUpload):
 * who may open it, the empty drop, the files with a state each, the one in
 * hand described beside them, a saved draft opened and corrected, Select
 * with Set for selected, and Publish greyed with its reason. The batch and
 * the drafts are today's logic (`lib/backwork-bulk/`), stood in for here.
 */

const state = vi.hoisted(() => ({
  params: new URLSearchParams(),
  /** The page Upload was opened over, where one was. */
  over: null as string | null,
  replace: vi.fn(),
  workspace: vi.fn(),
  permissions: ["backwork:upload"] as string[] | undefined,
  hold: null as string | null,
  items: [] as unknown[],
  currentId: null as string | null,
  drafts: [] as BackworkDraft[],
  publishTargets: [] as string[],
  selected: new Set<string>(),
  push: vi.fn(),
  submit: vi.fn(),
  remove: vi.fn(),
  retry: vi.fn(),
  save: vi.fn(async () => true),
  publish: vi.fn(),
  toggle: vi.fn(),
  setCheckingId: vi.fn(),
  setSelected: vi.fn(),
  narrow: false,
  permissionsFailed: false,
  refetchPermissions: vi.fn(),
  addCollected: vi.fn(),
  requestUpload: vi.fn(),
  confirmUpload: vi.fn(),
  put: vi.fn(),
  guard: vi.fn(async () => undefined),
  held: new Set<string>(),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  // A file that isn't a PDF goes straight up as it is (#7835).
  useRequestBackworkUploadUrl: () => ({ mutateAsync: state.requestUpload }),
  useConfirmBackworkUpload: () => ({ mutateAsync: state.confirmUpload }),
  putSignedUpload: state.put,
  useMyPermissions: () => ({
    isError: state.permissionsFailed,
    error: state.permissionsFailed ? new TypeError("Failed to fetch") : null,
    isFetching: false,
    refetch: state.refetchPermissions,
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: state.replace }),
  useSearchParams: () => state.params,
  usePathname: () => "/backwork/upload",
}));
vi.mock("../../shell/place-address", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../shell/place-address")>()),
  useOpenedOver: () => state.over,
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
vi.mock("@repo/ui/web/window-form", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/ui/web/window-form")>()),
  useWholeWindowForm: () => (state.narrow ? "rail" : "wide"),
}));
vi.mock("../../shell/use-window-form", () => ({
  useWindowForm: () => (state.narrow ? "rail" : "wide"),
}));
vi.mock("../../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
vi.mock("./box-editor", () => ({ BoxEditor: () => <div>Pages editor</div> }));
vi.mock("@/lib/bulk-upload/hash", () => ({ sha256Hex: async () => "hash-1" }));
vi.mock("@/lib/backwork-bulk/session", () => ({
  batchGuard: () => state.guard,
  holdOtherFile: (id: string) => {
    state.held.add(id);
    return () => state.held.delete(id);
  },
}));

vi.mock("@/lib/backwork-bulk/use-bulk-workspace", () => ({
  useBulkWorkspace: (opened: unknown) => {
    state.workspace(opened);
    const current =
      (state.items as { id: string }[]).find((it) => it.id === state.currentId) ??
      null;
    return {
      queue: { remove: state.remove, retry: state.retry },
      snapshot: { items: state.items, currentId: state.currentId },
      current,
      fields: {
        ...EMPTY_BACKWORK_FIELDS,
        document_variant: "Student Copy",
        title: "CHEM 101 exam 3",
      },
      setFields: vi.fn(),
      boxes: {},
      setBoxes: vi.fn(),
      suggestion: { boxes: {}, textLength: 500 },
      searched: true,
      savingRest: false,
      setSavingRest: vi.fn(),
      savingStopped: false,
      saveRest: vi.fn(),
      pending: false,
      addCollected: state.addCollected,
      loadPreview: vi.fn(),
      submitCurrent: state.submit,
      counts: { total: 0, done: 0, failed: 0 },
      flatten: true,
    };
  },
}));

vi.mock("@/lib/backwork-bulk/use-drafts-review", () => ({
  useDraftsReview: () => ({
    drafts: state.drafts,
    autofill: { running: new Set(), stopped: null },
    selected: state.selected,
    setSelected: state.setSelected,
    liveSelected: [...state.selected],
    toggle: state.toggle,
    failures: new Map(),
    publishing: false,
    busy: false,
    setCheckingId: state.setCheckingId,
    checking: null,
    save: state.save,
    publishIds: state.publish,
    deleteDraft: vi.fn(),
    unchecked: state.drafts.filter((d) => d.draft_fields?.pages_unchecked),
    publishTargets: state.publishTargets,
  }),
}));
vi.mock("@/lib/backwork-bulk/use-check-pages", () => ({
  useCheckPages: () => ({ loaded: { status: "loading" } }),
}));

function draft(id: string, fields: BackworkDraft["draft_fields"]): BackworkDraft {
  return {
    id,
    storage_path: `chapters/c1/backwork/${id}/${id}.pdf`,
    is_redacted: true,
    created_at: "2026-12-01T00:00:00Z",
    draft_fields: fields,
  };
}

const file = (name: string) => new File(["%PDF"], name, { type: "application/pdf" });

beforeEach(() => {
  state.params = new URLSearchParams();
  state.over = null;
  state.permissions = ["backwork:upload"];
  state.hold = null;
  state.items = [];
  state.currentId = null;
  state.drafts = [];
  state.publishTargets = [];
  state.selected = new Set();
  state.narrow = false;
  state.permissionsFailed = false;
  for (const fn of [state.push, state.replace, state.workspace, state.submit, state.remove, state.save, state.publish, state.toggle, state.addCollected]) {
    fn.mockClear();
  }
  state.requestUpload.mockReset().mockResolvedValue({
    upload_url: "https://put/1",
    storage_path: "chapters/c1/backwork/x/Exam.docx",
  });
  state.confirmUpload.mockReset().mockResolvedValue({});
  state.put.mockReset().mockResolvedValue(undefined);
  state.guard.mockReset().mockResolvedValue(undefined);
  state.held.clear();
});

afterEach(cleanup);

describe("who may open it", () => {
  it("says so to a role that can't upload", () => {
    state.permissions = ["backwork:admin"];
    render(<BackworkUploadPage />);
    expect(screen.getByText(/Your role can't upload backwork/)).toBeInTheDocument();
  });

  it("goes back to Backwork", async () => {
    render(<BackworkUploadPage />);
    await userEvent.click(screen.getByRole("button", { name: /Backwork/ }));
    expect(state.push).toHaveBeenCalledWith("/documents?view=backwork");
  });
});

describe("where it was opened from", () => {
  const back = (to: string) =>
    userEvent.click(screen.getByRole("button", { name: `Back to ${to}` }));

  it("fills in a class's department and number, and goes back to it", async () => {
    state.params = new URLSearchParams("department=CHEM&number=101");
    render(<BackworkUploadPage />);
    expect(state.workspace).toHaveBeenLastCalledWith(
      expect.objectContaining({
        course: { department_code: "CHEM", course_number: "101" },
      }),
    );
    await back("CHEM 101");
    expect(state.push).toHaveBeenCalledWith(
      "/documents?view=backwork&class=CHEM%20101",
    );
  });

  it("goes back to Resources from the plus there, and back to Backwork from Backwork", async () => {
    state.over = "/documents";
    render(<BackworkUploadPage />);
    expect(state.workspace).toHaveBeenLastCalledWith(
      expect.objectContaining({ course: null }),
    );
    await back("Resources");
    expect(state.replace).toHaveBeenCalledWith("/documents");
    expect(state.push).not.toHaveBeenCalled();
    cleanup();
    state.over = "/documents?view=backwork";
    render(<BackworkUploadPage />);
    await back("Backwork");
    expect(state.push).toHaveBeenCalledWith("/documents?view=backwork");
  });
});

describe("the files", () => {
  it("offers to drop or choose files while there are none", () => {
    render(<BackworkUploadPage />);
    expect(
      screen.getByRole("heading", { name: "Drop files or folders here" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Choose files" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish" })).toHaveAccessibleDescription(
      "No saved documents",
    );
  });

  it("lists each with its state, the one in hand described beside them", async () => {
    state.items = [
      { id: "q1", file: file("CHEM 101 exam 3.pdf"), status: "ready", prepared: { pageCount: 2 } },
      { id: "q2", file: file("ECON 202 final.pdf"), status: "finishing" },
      { id: "q3", file: file("Lab report.pdf"), status: "failed", failedStage: "finish" },
    ];
    state.currentId = "q1";
    state.drafts = [
      draft("d1", {
        title: "CHEM 101 exam 2",
        department_code: "CHEM",
        course_number: "101",
        assignment_type: "Exam",
        assignment_number: 2,
        semester: "Fall",
        year: 2025,
      }),
    ];
    state.publishTargets = ["d1"];
    render(<BackworkUploadPage />);
    expect(screen.getByText("4 · 1 ready")).toBeInTheDocument();
    const rows = within(screen.getAllByRole("list")[0]!).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining("Needs its details"),
      expect.stringContaining("Uploading"),
      expect.stringContaining("Upload failed"),
      expect.stringContaining("CHEM 101 · Exam 2 · Fall 2025"),
    ]);
    expect(rows[0]).toHaveAttribute("aria-current", "true");
    // The one in hand, beside the list, and its pages under it.
    const pane = screen.getByRole("region", { name: "CHEM 101 exam 3.pdf" });
    expect(within(pane).getByDisplayValue("CHEM 101 exam 3")).toBeInTheDocument();
    expect(screen.getByText("Pages editor")).toBeInTheDocument();
    await userEvent.click(within(pane).getByRole("button", { name: "Save and next" }));
    expect(state.submit).toHaveBeenCalled();
    await userEvent.click(within(pane).getByRole("button", { name: "Skip" }));
    expect(state.remove).toHaveBeenCalledWith("q1");
    // Publish says how many.
    await userEvent.click(screen.getByRole("button", { name: "Publish 1 document" }));
    expect(state.publish).toHaveBeenCalledWith(["d1"]);
  });

  it("greys every paid write on a lapsed chapter, saying why", async () => {
    const held = "Payment past due";
    state.hold = held;
    state.items = [
      { id: "q1", file: file("A.pdf"), status: "ready", prepared: { pageCount: 1 } },
      { id: "q2", file: file("B.pdf"), status: "failed", failedStage: "finish" },
    ];
    state.currentId = "q1";
    state.drafts = [draft("d1", { title: "Quiz" })];
    state.publishTargets = ["d1"];
    render(<BackworkUploadPage />);
    expect(screen.getByRole("button", { name: "Publish 1 document" })).toHaveAccessibleDescription(held);
    const pane = screen.getByRole("region", { name: "A.pdf" });
    const save = within(pane).getByRole("button", { name: "Save and next" });
    expect(save).toHaveAccessibleDescription(held);
    await userEvent.click(save);
    expect(state.submit).not.toHaveBeenCalled();
    expect(within(pane).getByRole("button", { name: "Save all the rest" })).toBeDisabled();
    // A retried upload is a paid write too.
    await userEvent.click(screen.getByRole("button", { name: "More for B.pdf" }));
    expect(screen.getByRole("menuitem", { name: /Try again/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("lets the list fill the room beside the one in hand, so no band is left on the right", () => {
    state.items = [
      { id: "q1", file: file("A.pdf"), status: "ready", prepared: { pageCount: 1 } },
    ];
    state.currentId = "q1";
    render(<BackworkUploadPage />);
    const side = screen.getByRole("region", { name: "A.pdf" });
    expect(side).toHaveClass("fr:w-side-pane");
    const main = side.previousElementSibling;
    expect(main?.tagName).toBe("SECTION");
    expect(main).toHaveClass("fr:flex-1");
    expect(main).not.toHaveClass("fr:w-pane-narrow");
  });

  it("keeps the list and the pages on screen in a narrow window", () => {
    state.narrow = true;
    state.items = [
      { id: "q1", file: file("A.pdf"), status: "ready", prepared: { pageCount: 1 } },
    ];
    state.currentId = "q1";
    render(<BackworkUploadPage />);
    expect(screen.getByText("Pages editor")).toBeVisible();
    expect(screen.getByText("Needs its details")).toBeVisible();
    // The details are a section of the same pane, under the pages.
    const details = screen.getByRole("region", { name: "A.pdf" });
    expect(details.tagName).toBe("SECTION");
    expect(within(details).getByRole("button", { name: "Save and next" })).toBeInTheDocument();
  });

  it("says when it can't check the role, with Try again", async () => {
    state.permissions = undefined;
    state.permissionsFailed = true;
    render(<BackworkUploadPage />);
    expect(
      screen.getByText("Couldn't check whether you can upload backwork"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(state.refetchPermissions).toHaveBeenCalled();
  });
});

describe("a saved draft", () => {
  it("opens beside the list, and saves a field when it loses focus", async () => {
    state.drafts = [
      draft("d1", { title: "Quiz 4", department_code: "MATH", ai_filled: ["department_code"] }),
    ];
    render(<BackworkUploadPage />);
    await userEvent.click(screen.getByRole("button", { name: "Quiz 4" }));
    const pane = screen.getByRole("region", { name: "Quiz 4" });
    // The AI's value carries its mark until edited.
    const department = within(pane).getByRole("textbox", {
      name: "Department, filled in by AI",
    });
    await userEvent.clear(department);
    await userEvent.type(department, "STAT");
    await userEvent.tab();
    expect(state.save).toHaveBeenCalledWith(["d1"], { department_code: "STAT" });
  });

  it("asks for a page check before it can be published", async () => {
    state.drafts = [draft("d1", { title: "Final", pages_unchecked: true })];
    render(<BackworkUploadPage />);
    expect(
      screen.getByText(/1 draft was saved without opening it/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish" })).toHaveAccessibleDescription(
      "Drafts not checked",
    );
    await userEvent.click(screen.getByRole("button", { name: "Final" }));
    await userEvent.click(screen.getByRole("button", { name: "Check pages" }));
    expect(state.setCheckingId).toHaveBeenCalledWith("d1");
  });
});

describe("Select", () => {
  it("never lets a selection it doesn't show narrow Publish", async () => {
    // Left picked by a refused publish, outside Select.
    state.drafts = [draft("d1", { title: "A" }), draft("d2", { title: "B" })];
    state.selected = new Set(["d1"]);
    state.publishTargets = ["d1"];
    render(<BackworkUploadPage />);
    await userEvent.click(screen.getByRole("button", { name: "Publish 2 documents" }));
    expect(state.publish).toHaveBeenCalledWith(["d1", "d2"]);
  });

  it("sets one field across the picked drafts", async () => {
    state.drafts = [draft("d1", { title: "A" }), draft("d2", { title: "B" })];
    state.selected = new Set(["d1", "d2"]);
    state.publishTargets = ["d1", "d2"];
    render(<BackworkUploadPage />);
    await userEvent.click(screen.getByRole("button", { name: "Select" }));
    const pane = screen.getByRole("region", { name: "2 selected" });
    await userEvent.click(within(pane).getByRole("button", { name: /^Semester/ }));
    await userEvent.click(screen.getByRole("option", { name: "Fall" }));
    await userEvent.click(within(pane).getByRole("button", { name: "Apply" }));
    expect(state.save).toHaveBeenCalledWith(["d1", "d2"], { semester: "Fall" });
    expect(screen.getByRole("button", { name: "Publish 2 selected" })).toBeInTheDocument();
  });
});

describe("a file that isn't a PDF (#7835)", () => {
  const word = (name: string) =>
    new File(["doc"], name, {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
  const pick = async (files: File[]) => {
    const input = screen.getByTestId("backwork-file-input") as HTMLInputElement;
    expect(input.accept).toContain(".docx");
    await userEvent.upload(input, files);
  };

  it("saves it as it is, a draft with no details, and sends only the PDFs to the boxes", async () => {
    render(<BackworkUploadPage />);
    await pick([word("Exam 2.docx"), file("Quiz.pdf")]);
    expect(state.addCollected).toHaveBeenCalledWith(
      expect.objectContaining({ files: [expect.objectContaining({ name: "Quiz.pdf" })] }),
    );
    await vi.waitFor(() =>
      expect(state.confirmUpload).toHaveBeenCalledWith(
        expect.objectContaining({
          storage_path: "chapters/c1/backwork/x/Exam.docx",
          file_hash: "hash-1",
          title: "Exam 2.docx",
          is_redacted: false,
          draft: true,
        }),
      ),
    );
    expect(state.confirmUpload.mock.calls[0]![0].document_variant).toBeUndefined();
  });

  it("is filed under the class Upload was opened from", async () => {
    state.params = new URLSearchParams("department=CHEM&number=101");
    render(<BackworkUploadPage />);
    await pick([word("Exam 2.docx")]);
    await vi.waitFor(() =>
      expect(state.confirmUpload).toHaveBeenCalledWith(
        expect.objectContaining({
          department_code: "CHEM",
          course_number: "101",
          draft: true,
        }),
      ),
    );
  });

  it("sends them one at a time, holding each until it is saved", async () => {
    let answer: (value: unknown) => void = () => undefined;
    const first = new Promise((resolve) => {
      answer = resolve;
    });
    const signed = {
      upload_url: "https://put/1",
      storage_path: "chapters/c1/backwork/x/Exam.docx",
    };
    state.requestUpload.mockImplementationOnce(() => first);
    render(<BackworkUploadPage />);
    await pick([word("A.docx"), word("B.docx"), word("C.docx")]);
    await vi.waitFor(() => expect(state.requestUpload).toHaveBeenCalledTimes(1));
    expect(state.held.size).toBe(1);
    answer(signed);
    await vi.waitFor(() => expect(state.confirmUpload).toHaveBeenCalledTimes(3));
    expect(state.requestUpload).toHaveBeenCalledTimes(3);
    await vi.waitFor(() => expect(state.held.size).toBe(0));
  });

  it("files nothing once the chapter or account changed", async () => {
    state.guard.mockRejectedValue(
      new MemberFacingError("You switched chapters or accounts, so this one wasn't uploaded."),
    );
    render(<BackworkUploadPage />);
    await pick([word("Exam 2.docx")]);
    expect(
      await screen.findByText("You switched chapters or accounts, so this one wasn't uploaded."),
    ).toBeInTheDocument();
    expect(state.requestUpload).not.toHaveBeenCalled();
    expect(state.confirmUpload).not.toHaveBeenCalled();
  });

  it("leaves a draft with no copy out of Publish until one is picked", async () => {
    state.drafts = [
      draft("d1", { title: "Quiz", document_variant: "Blank Copy" }),
      { ...draft("d2", { title: "Exam 2.docx" }), is_redacted: false },
    ];
    render(<BackworkUploadPage />);
    expect(screen.getByText("Copy not picked")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Publish 1 document" }));
    expect(state.publish).toHaveBeenCalledWith(["d1"]);
  });

  it("says nothing of PDFs when only other files were picked", async () => {
    render(<BackworkUploadPage />);
    await pick([word("Exam 2.docx")]);
    expect(state.addCollected).not.toHaveBeenCalled();
  });

  it("keeps a failed one with Try again and Remove", async () => {
    state.confirmUpload.mockRejectedValueOnce(new Error("Storage is down"));
    render(<BackworkUploadPage />);
    await pick([word("Exam 2.docx")]);
    await screen.findByText("Couldn't upload.");
    await userEvent.click(
      screen.getByRole("button", { name: "More for Exam 2.docx" }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "Try again" }));
    await vi.waitFor(() => expect(state.confirmUpload).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(screen.queryByText("Exam 2.docx")).toBeNull());
  });

  it("turns away a type Backwork doesn't take, without sending it", async () => {
    render(<BackworkUploadPage />);
    const input = screen.getByTestId("backwork-file-input") as HTMLInputElement;
    await userEvent
      .setup({ applyAccept: false })
      .upload(input, [new File(["x"], "tool.exe", { type: "application/x-msdownload" })]);
    expect(await screen.findByText("Unsupported file type")).toBeInTheDocument();
    expect(state.requestUpload).not.toHaveBeenCalled();
  });
});
