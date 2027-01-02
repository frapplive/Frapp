import type { ComponentProps } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";
import type { BackworkResource } from "@repo/hooks";
import { saveBlob } from "@/lib/backwork-zip";
import { BackworkPage } from "./backwork-page";

/**
 * Backwork on web (3C12, #7304): its classes and one class's own page, the
 * search and filters, the zip only once narrowed and only for 50 or fewer,
 * the drafts line, the header and the menu per permission, a lapsed
 * chapter's writes greyed, Delete asking first, and its loading, empty and
 * error states.
 */

const state = vi.hoisted(() => ({
  resources: undefined as unknown,
  departments: undefined as unknown,
  professors: undefined as unknown,
  courses: undefined as unknown,
  drafts: undefined as unknown,
  failed: false,
  push: vi.fn(),
  fetchResource: vi.fn(),
  fetchUrls: vi.fn(),
  deleteFile: vi.fn(),
  saveCourse: vi.fn(),
  zip: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: vi.fn() }),
}));

vi.mock("../../shell/read-only-row", () => ({ ReadOnlyRow: () => null }));

vi.mock("@/lib/backwork-zip", () => ({
  ZipTooLargeError: class extends Error {},
  buildBackworkZip: state.zip,
  saveBlob: vi.fn(),
  zipEntryNames: (sources: { title: string }[]) => sources.map((s) => s.title),
}));

const read = (data: () => unknown) => ({
  get data() {
    return state.failed ? undefined : data();
  },
  get isError() {
    return state.failed;
  },
  error: state.failed ? new Error("down") : null,
  isFetching: false,
  refetch: vi.fn(),
});

const mutation = (mutate: (...args: unknown[]) => void) => ({
  mutate,
  mutateAsync: vi.fn(async () => ({})),
  isPending: false,
});

// At the module's own path, so the shared view's reads (`backwork-view.ts`
// imports them from there) are these too.
vi.mock("@repo/hooks/use-backwork", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-backwork")>()),
  useBackworkResources: () => read(() => state.resources),
  useDepartments: () => read(() => state.departments),
  useProfessors: () => read(() => state.professors),
  useBackworkCourses: () => read(() => state.courses),
  useBackworkDrafts: () => ({ data: state.drafts }),
  useFetchBackworkResource: () => state.fetchResource,
  useFetchBackworkDownloadUrls: () => state.fetchUrls,
  useDeleteBackworkResource: () => mutation(state.deleteFile),
  useSaveBackworkCourse: () => mutation(state.saveCourse),
  useUpdateDepartment: () => mutation(vi.fn()),
  useUpdateProfessor: () => mutation(vi.fn()),
  useMergeDepartments: () => mutation(vi.fn()),
  useMergeProfessors: () => mutation(vi.fn()),
}));

let nextId = 0;
function file(over: Partial<BackworkResource>): BackworkResource {
  nextId += 1;
  return {
    id: `bw-${nextId}`,
    title: null,
    department_id: null,
    course_number: null,
    professor_id: null,
    year: null,
    semester: null,
    assignment_type: null,
    assignment_number: null,
    document_variant: null,
    tags: null,
    is_redacted: false,
    storage_path: `chapters/c/backwork/${nextId}/f.pdf`,
    created_at: "2026-01-01T00:00:00Z",
    ...over,
  };
}

const MEMBER = { uploads: true, admin: false };
const ADMIN = { uploads: true, admin: true };

beforeEach(() => {
  nextId = 0;
  state.failed = false;
  state.push.mockReset();
  state.deleteFile.mockReset();
  state.fetchResource.mockReset();
  state.fetchUrls.mockReset();
  state.zip.mockReset();
  state.departments = [{ id: "d-math", code: "MATH", name: "Mathematics" }];
  state.professors = [{ id: "p-1", name: "Dr. Alvarez" }];
  state.courses = [
    {
      id: "c-1",
      department_id: "d-math",
      course_number: "1010",
      course_key: "1010",
      name: "Calculus I",
      nicknames: [],
    },
  ];
  state.drafts = [];
  state.resources = [
    file({
      title: "Midterm 2",
      department_id: "d-math",
      course_number: "1010",
      professor_id: "p-1",
      year: 2025,
      semester: "Fall",
      assignment_type: "Midterm",
      assignment_number: 2,
      document_variant: "Student Copy",
      is_redacted: true,
    }),
    file({
      title: "Quiz 4 key",
      department_id: "d-math",
      course_number: "2210",
      year: 2024,
      semester: "Spring",
      assignment_type: "Quiz",
      document_variant: "Answer Key",
    }),
  ];
});

afterEach(cleanup);

const draw = (over: Partial<ComponentProps<typeof BackworkPage>> = {}) =>
  render(
    <BackworkPage
      viewer={MEMBER}
      hold={null}
      chatOnly={false}
      classKey={null}
      inResources
      {...over}
    />,
  );
/** What is under a heading, which its count follows. */
const section = (title: string) =>
  within(
    screen
      .getByRole("heading", { name: new RegExp(`^${title}( \\d+)?$`) })
      .closest("section")!,
  );
const rows = (title: string) => section(title).getAllByRole("listitem");

describe("the classes", () => {
  it("draws each class as a card that goes to its own page, then what was added last", () => {
    draw();
    expect(
      screen.getByRole("link", { name: "MATH 1010, Calculus I, 1 file" }),
    ).toHaveAttribute("href", "/documents?view=backwork&class=MATH%201010");
    expect(
      screen.getByRole("link", { name: /^MATH 2210/ }),
    ).toBeInTheDocument();
    const [first] = rows("Added lately");
    expect(first).toHaveTextContent("Midterm 2");
    expect(first).toHaveTextContent("MATH 1010 · Fall 2025 · Student Copy");
    expect(
      within(first!).getByRole("link", { name: /, Redacted$/ }),
    ).toBeInTheDocument();
    // No zip until something narrows the list.
    expect(screen.queryByRole("button", { name: /as a zip/ })).toBeNull();
    const path = screen.getByRole("navigation", { name: "Resources" });
    expect(path).toHaveTextContent("Resources/Backwork");
  });

  it("shows 24 classes, then all of them", async () => {
    state.resources = Array.from({ length: 30 }, (_, i) =>
      file({ department_id: "d-math", course_number: String(1000 + i) }),
    );
    draw();
    const cards = () =>
      screen
        .getAllByRole("link", { name: /^MATH/ })
        .filter((link) => link.getAttribute("href")!.includes("class="));
    expect(cards()).toHaveLength(24);
    await userEvent.click(screen.getByRole("button", { name: "Show all 30" }));
    expect(cards()).toHaveLength(30);
  });

  it("has no way back to Resources for a member with only Backwork", () => {
    draw({ inResources: false });
    expect(screen.queryByRole("navigation", { name: "Resources" })).toBeNull();
  });
});

describe("one class", () => {
  it("lists its files by kind, with its own search and zip", async () => {
    draw({ classKey: "MATH 1010" });
    expect(
      screen.getByRole("navigation", { name: "Resources" }),
    ).toHaveTextContent("Resources/Backwork/Calculus I");
    expect(rows("Midterms")).toHaveLength(1);
    expect(screen.queryByText("Quiz 4 key")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Download 1 as a zip" }),
    ).toBeInTheDocument();
    await userEvent.type(
      screen.getByPlaceholderText("Search MATH 1010"),
      "zzzz",
    );
    expect(await screen.findByText('Nothing for "zzzz"')).toBeInTheDocument();
  });

  it("says so when there is no such class, with the way to all of them", () => {
    draw({ classKey: "ZOO 1" });
    expect(screen.getByText("This class isn't here")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All classes" })).toHaveAttribute(
      "href",
      "/documents?view=backwork",
    );
  });
});

describe("a class's own Upload", () => {
  it("opens Upload with the class's department and number", async () => {
    draw({ classKey: "MATH 1010" });
    await userEvent.click(screen.getByRole("button", { name: "Upload" }));
    expect(state.push).toHaveBeenCalledWith(
      "/backwork/upload?department=MATH&number=1010",
    );
  });

  it("waits for the class it fills in, and isn't there for one that isn't", () => {
    state.resources = undefined;
    draw({ classKey: "MATH 1010" });
    expect(screen.queryByRole("button", { name: "Upload" })).toBeNull();
    cleanup();
    draw();
    expect(screen.getByRole("button", { name: "Upload" })).toBeInTheDocument();
  });
});

describe("the header", () => {
  it("opens bulk upload for an uploader, held on a lapsed chapter", async () => {
    draw();
    await userEvent.click(screen.getByRole("button", { name: "Upload" }));
    expect(state.push).toHaveBeenCalledWith("/backwork/upload");
    cleanup();
    draw({ hold: "Payment past due" });
    expect(screen.getByRole("button", { name: /^Upload/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("gives an admin the clean-up list as its own button (#7900)", async () => {
    draw({ viewer: { uploads: false, admin: true } });
    expect(screen.queryByRole("button", { name: "Upload" })).toBeNull();
    await userEvent.click(
      screen.getByRole("button", {
        name: "Clean up courses, professors and departments",
      }),
    );
    expect(state.push).toHaveBeenCalledWith(
      "/documents?view=backwork&panel=cleanup",
    );
  });

  it("offers neither while the chapter is chat only", () => {
    draw({ viewer: ADMIN, chatOnly: true });
    expect(screen.queryByRole("button", { name: "Upload" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Clean up/ })).toBeNull();
  });
});

describe("a search", () => {
  it("lists what it finds as it is typed, and offers the zip", async () => {
    draw();
    await userEvent.type(screen.getByPlaceholderText("Search"), "quiz");
    expect(
      await screen.findByRole("button", { name: "Download 1 as a zip" }),
    ).toBeInTheDocument();
    expect(rows("Files")).toHaveLength(1);
    expect(rows("Files")[0]).toHaveTextContent("Quiz 4 key");
    expect(screen.queryByRole("link", { name: /^MATH/ })).toBeNull();
  });

  it("says nothing matches, with the way back", async () => {
    draw();
    await userEvent.type(screen.getByPlaceholderText("Search"), "zzzz");
    expect(await screen.findByText("No files match")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Clear search and filters" }),
    );
    expect(screen.getByPlaceholderText("Search")).toHaveValue("");
  });

  it("filters from the Filter button, and shows what is on as a chip", async () => {
    draw();
    await userEvent.click(screen.getByRole("button", { name: "Filter" }));
    await userEvent.click(screen.getByRole("button", { name: /^Type/ }));
    await userEvent.click(screen.getByRole("option", { name: "Quiz" }));
    expect(
      await screen.findByRole("button", { name: "Filter, 1 on" }),
    ).toBeInTheDocument();
    expect(rows("Files")).toHaveLength(1);
    const chips = screen.getByRole("group", { name: "Filters on" });
    await userEvent.click(
      within(chips).getByRole("button", { name: "Remove filter Type: Quiz" }),
    );
    expect(
      screen.getByRole("link", { name: /^MATH 1010/ }),
    ).toBeInTheDocument();
  });

  it("finishes a zip under way when the search it was asked from changes", async () => {
    let finish: (made: object) => void = () => {};
    let stopped: AbortSignal | undefined;
    state.fetchUrls.mockResolvedValue([]);
    state.zip.mockImplementation((_files, { signal }) => {
      stopped = signal;
      return new Promise((resolve) => {
        finish = resolve;
      });
    });
    draw();
    const field = screen.getByPlaceholderText("Search");
    await userEvent.type(field, "quiz");
    await userEvent.click(
      await screen.findByRole("button", { name: "Download 1 as a zip" }),
    );
    await userEvent.clear(field);
    await screen.findByRole("heading", { name: "Added lately" });
    expect(stopped?.aborted).toBe(false);
    finish({ blob: new Blob(), added: 1, missed: 0 });
    await vi.waitFor(() => expect(saveBlob).toHaveBeenCalled());
  });

  it("holds the zip past 50 files, saying to narrow", async () => {
    state.resources = Array.from({ length: 60 }, (_, i) =>
      file({ title: `Quiz ${i + 1}`, assignment_type: "Quiz" }),
    );
    draw();
    await userEvent.type(screen.getByPlaceholderText("Search"), "quiz");
    expect(
      await screen.findByText("Narrow to 50 files or fewer for a zip"),
    ).toBeInTheDocument();
    // And the first 50 show, then Show all.
    expect(rows("Files")).toHaveLength(50);
    await userEvent.click(screen.getByRole("button", { name: "Show all 60" }));
    expect(rows("Files")).toHaveLength(60);
  });

  it("saves a file from its menu, in a tab opened by the press", async () => {
    const tab = { opener: {}, location: { href: "" }, close: vi.fn() };
    const open = vi
      .spyOn(window, "open")
      .mockReturnValue(tab as unknown as Window);
    state.fetchResource.mockResolvedValue({
      downloadUrl: "https://files.test/a",
    });
    draw();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Midterm 2" }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "Download" }));
    expect(open).toHaveBeenCalledWith("", "_blank");
    await vi.waitFor(() =>
      expect(tab.location.href).toBe("https://files.test/a"),
    );
    expect(tab.opener).toBeNull();
    open.mockRestore();
  });
});

describe("the drafts line", () => {
  it("tells an uploader about their drafts and opens the review", async () => {
    state.drafts = [{ id: "d1" }, { id: "d2" }];
    draw();
    expect(
      screen.getByText("2 of your uploads are drafts only you can see"),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Review and publish" }),
    );
    expect(state.push).toHaveBeenCalledWith("/backwork/upload");
  });
});

describe("the menu", () => {
  const openMenu = async (title: string) => {
    await userEvent.click(
      screen.getByRole("button", { name: `More for ${title}` }),
    );
    return screen.getByRole("menu");
  };

  it("gives an uploader Download, Details and the course's nickname", async () => {
    draw();
    const menu = await openMenu("Midterm 2");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Download", "Details", "Add a nicknameMATH 1010"]);
  });

  it("gives an admin the tidying and Delete, greyed on a lapsed chapter", async () => {
    draw({ viewer: ADMIN, hold: "Payment past due" });
    const menu = await openMenu("Midterm 2");
    const items = within(menu).getAllByRole("menuitem");
    expect(items.map((item) => item.textContent?.split("Payment")[0])).toEqual([
      "Download",
      "Details",
      "Rename the course",
      "Rename the professor",
      "Merge the professor into another",
      "Name the department",
      "Merge the department into another",
      "Delete",
    ]);
    expect(items[0]).not.toHaveAttribute("aria-disabled", "true");
    expect(items.at(-1)).toHaveAttribute("aria-disabled", "true");
  });

  it("asks before Delete, then deletes", async () => {
    draw({ viewer: ADMIN });
    const menu = await openMenu("Quiz 4 key");
    await userEvent.click(
      within(menu).getByRole("menuitem", { name: "Delete" }),
    );
    const dialog = screen.getByRole("dialog", { name: "Delete Quiz 4 key?" });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete" }),
    );
    expect(state.deleteFile).toHaveBeenCalledWith("bw-2", expect.anything());
  });

  it("shows a file's Details", async () => {
    draw();
    const menu = await openMenu("Midterm 2");
    await userEvent.click(
      within(menu).getByRole("menuitem", { name: "Details" }),
    );
    const dialog = screen.getByRole("dialog", { name: "Midterm 2" });
    expect(dialog).toHaveTextContent("ProfessorDr. Alvarez");
    expect(dialog).toHaveTextContent("Names blacked outYes");
  });
});

describe("states", () => {
  it("draws the page's shape while the library loads", () => {
    state.resources = undefined;
    draw();
    expect(screen.getByLabelText("Loading Backwork")).toBeInTheDocument();
  });

  it("says it didn't load", () => {
    state.failed = true;
    draw();
    expect(screen.getByText("Backwork didn't load")).toBeInTheDocument();
  });

  it("shows its empty place, with one Upload only for who may", () => {
    state.resources = [];
    draw();
    expect(screen.getByText(EMPTY_PLACES.backwork.line)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Upload/ })).toHaveLength(1);
    cleanup();
    draw({ viewer: { uploads: false, admin: true } });
    expect(screen.getByText(EMPTY_PLACES.backwork.line)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Upload/ })).toBeNull();
  });
});
