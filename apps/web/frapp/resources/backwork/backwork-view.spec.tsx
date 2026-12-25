import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";
import type { BackworkResource } from "@repo/hooks";
import { BackworkView } from "./backwork-view";

/**
 * Backwork, Resources' second view on web (3C12, #7304): its rows, the
 * search and filters, the zip only once narrowed and only for 50 or fewer,
 * the drafts line, the menu per permission, a lapsed chapter's writes
 * greyed, Delete asking first, and its loading, empty and error states.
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

const list = () => screen.getByRole("list");

describe("the list", () => {
  it("draws each file in the row language, newest term first", () => {
    render(<BackworkView viewer={MEMBER} hold={null} />);
    expect(screen.getByPlaceholderText("Search 2 files")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "2 files" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Newest term first")).toBeInTheDocument();
    const rows = within(list()).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Midterm 2");
    expect(rows[0]).toHaveTextContent(
      "MATH 1010 · Calculus I · Midterm 2 · Student Copy",
    );
    expect(rows[0]).toHaveTextContent("Fall 2025");
    expect(
      within(rows[0]!).getByRole("img", { name: "Redacted" }),
    ).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent("Quiz 4 key");
    // No zip until something narrows the list.
    expect(screen.queryByRole("button", { name: /as a zip/ })).toBeNull();
  });

  it("searches as it is typed, best match first, and offers the zip", async () => {
    render(<BackworkView viewer={MEMBER} hold={null} />);
    await userEvent.type(screen.getByPlaceholderText("Search 2 files"), "quiz");
    expect(
      await screen.findByRole("heading", { name: "1 of 2 files" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Best match first")).toBeInTheDocument();
    expect(within(list()).getAllByRole("listitem")).toHaveLength(1);
    expect(
      screen.getByRole("button", { name: "Download 1 as a zip" }),
    ).toBeInTheDocument();
  });

  it("says nothing matches, with the way back", async () => {
    render(<BackworkView viewer={MEMBER} hold={null} />);
    await userEvent.type(screen.getByPlaceholderText("Search 2 files"), "zzzz");
    expect(await screen.findByText("No files match")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Clear search and filters" }),
    );
    expect(screen.getByPlaceholderText("Search 2 files")).toHaveValue("");
  });

  it("filters from the Filter button, and shows what is on as a chip", async () => {
    render(<BackworkView viewer={MEMBER} hold={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Filter" }));
    await userEvent.click(screen.getByRole("button", { name: /^Type/ }));
    await userEvent.click(screen.getByRole("option", { name: "Quiz" }));
    expect(
      await screen.findByRole("heading", { name: "1 of 2 files" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Filter, 1 on" }),
    ).toBeInTheDocument();
    const chips = screen.getByRole("group", { name: "Filters on" });
    await userEvent.click(
      within(chips).getByRole("button", { name: "Remove filter Type: Quiz" }),
    );
    expect(
      screen.getByRole("heading", { name: "2 files" }),
    ).toBeInTheDocument();
  });

  it("holds the zip past 50 files, saying to narrow", async () => {
    state.resources = Array.from({ length: 60 }, (_, i) =>
      file({ title: `Quiz ${i + 1}`, assignment_type: "Quiz" }),
    );
    render(<BackworkView viewer={MEMBER} hold={null} />);
    await userEvent.type(
      screen.getByPlaceholderText("Search 60 files"),
      "quiz",
    );
    expect(
      await screen.findByText("Narrow to 50 files or fewer for a zip"),
    ).toBeInTheDocument();
    // And the first 50 show, then Show all.
    expect(within(list()).getAllByRole("listitem")).toHaveLength(50);
    await userEvent.click(screen.getByRole("button", { name: "Show all 60" }));
    expect(within(list()).getAllByRole("listitem")).toHaveLength(60);
  });

  it("saves a file in a tab opened by the press", async () => {
    const tab = { opener: {}, location: { href: "" }, close: vi.fn() };
    const open = vi
      .spyOn(window, "open")
      .mockReturnValue(tab as unknown as Window);
    state.fetchResource.mockResolvedValue({
      downloadUrl: "https://files.test/a",
    });
    render(<BackworkView viewer={MEMBER} hold={null} />);
    await userEvent.click(screen.getByRole("button", { name: /^Midterm 2/ }));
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
    render(<BackworkView viewer={MEMBER} hold={null} />);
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
    render(<BackworkView viewer={MEMBER} hold={null} />);
    const menu = await openMenu("Midterm 2");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Download", "Details", "Add a nicknameMATH 1010"]);
  });

  it("gives an admin the tidying and Delete, greyed on a lapsed chapter", async () => {
    render(<BackworkView viewer={ADMIN} hold="Payment past due" />);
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
    render(<BackworkView viewer={ADMIN} hold={null} />);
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
    render(<BackworkView viewer={MEMBER} hold={null} />);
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
  it("draws the rows' shape while the library loads", () => {
    state.resources = undefined;
    render(<BackworkView viewer={MEMBER} hold={null} />);
    expect(screen.getByLabelText("Loading Backwork")).toBeInTheDocument();
  });

  it("says it didn't load", () => {
    state.failed = true;
    render(<BackworkView viewer={MEMBER} hold={null} />);
    expect(screen.getByText("Backwork didn't load")).toBeInTheDocument();
  });

  it("shows its empty place, with Upload only for who may", () => {
    state.resources = [];
    render(<BackworkView viewer={MEMBER} hold={null} />);
    expect(screen.getByText(EMPTY_PLACES.backwork.line)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upload" })).toBeNull();
    cleanup();
    render(
      <BackworkView viewer={{ uploads: false, admin: true }} hold={null} />,
    );
    expect(screen.getByText(EMPTY_PLACES.backwork.line)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upload" })).toBeNull();
  });
});
