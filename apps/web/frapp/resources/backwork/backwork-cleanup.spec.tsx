import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BackworkCleanupPane } from "./backwork-cleanup";

/**
 * Backwork's clean-up list over the view (#7713): every named course, with
 * Rename and Delete whatever its files; every department and professor with
 * how many files it holds, Rename and Merge on each, Delete only for one no
 * file uses; every Delete only after asking, a lapsed chapter's writes
 * greyed, and Back to the view.
 */

const state = vi.hoisted(() => ({
  resources: [] as unknown[],
  departments: [] as unknown[],
  professors: [] as unknown[],
  courses: [] as unknown[],
  failed: false,
  deleteDepartment: vi.fn(),
  deleteProfessor: vi.fn(),
  deleteCourse: vi.fn(),
  saveCourse: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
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

vi.mock("@repo/hooks/use-backwork", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-backwork")>()),
  useBackworkResources: () => read(() => state.resources),
  useDepartments: () => read(() => state.departments),
  useProfessors: () => read(() => state.professors),
  useBackworkCourses: () => read(() => state.courses),
  useSaveBackworkCourse: () => mutation(state.saveCourse),
  useDeleteBackworkCourse: () => mutation(state.deleteCourse),
  useUpdateDepartment: () => mutation(vi.fn()),
  useUpdateProfessor: () => mutation(vi.fn()),
  useMergeDepartments: () => mutation(vi.fn()),
  useMergeProfessors: () => mutation(vi.fn()),
  useDeleteDepartment: () => mutation(state.deleteDepartment),
  useDeleteProfessor: () => mutation(state.deleteProfessor),
}));

function resource(department_id: string | null, professor_id: string | null) {
  return {
    id: `bw-${department_id}-${professor_id}`,
    title: "Midterm",
    department_id,
    course_number: "1010",
    professor_id,
    year: 2025,
    semester: "fall",
    assignment_type: "exam",
    assignment_number: null,
    document_variant: null,
    tags: null,
    is_redacted: false,
    storage_path: "chapters/c/backwork/1/f.pdf",
    created_at: "2026-01-01T00:00:00Z",
  };
}

beforeEach(() => {
  state.failed = false;
  state.deleteDepartment.mockReset();
  state.deleteProfessor.mockReset();
  state.deleteCourse.mockReset();
  state.saveCourse.mockReset();
  state.courses = [
    {
      id: "c-calc",
      department_id: "d-math",
      course_number: "1010",
      course_key: "1010",
      name: "Calculus I",
      nicknames: ["Calc 1"],
    },
    {
      id: "c-old",
      department_id: "d-cogs",
      course_number: "2120",
      course_key: "2120",
      name: "Old name",
      nicknames: [],
    },
  ];
  state.departments = [
    { id: "d-math", code: "MATH", name: "Mathematics" },
    { id: "d-cogs", code: "COGS", name: null },
  ];
  state.professors = [
    { id: "p-alvarez", name: "Dr. Alvarez" },
    { id: "p-unused", name: "Dr. Nobody" },
  ];
  state.resources = [resource("d-math", "p-alvarez"), resource("d-math", "p-alvarez")];
});

afterEach(cleanup);

const section = (title: string) =>
  screen.getByRole("heading", { name: title }).closest("section")!;

const menuOf = async (label: string) => {
  await userEvent.click(screen.getByRole("button", { name: new RegExp(`More.*${label}$`) }));
  return screen.getAllByRole("menuitem").map((item) => item.textContent);
};

describe("BackworkCleanupPane", () => {
  it("lists every department and professor with how many files each holds", () => {
    render(<BackworkCleanupPane hold={null} onBack={vi.fn()} />);
    const departments = section("Departments");
    expect(within(departments).getByText("COGS")).toBeInTheDocument();
    expect(within(departments).getByText("Mathematics · 2 files")).toBeInTheDocument();
    expect(within(departments).getByText("No files")).toBeInTheDocument();
    const professors = section("Professors");
    expect(within(professors).getByText("Dr. Alvarez")).toBeInTheDocument();
    expect(within(professors).getByText("Dr. Nobody")).toBeInTheDocument();
  });

  it("offers Delete only for one no file uses", async () => {
    render(<BackworkCleanupPane hold={null} onBack={vi.fn()} />);
    expect(await menuOf("MATH")).toEqual(["Name", "Merge into another"]);
    await userEvent.keyboard("{Escape}");
    expect(await menuOf("Dr. Nobody")).toEqual([
      "Rename",
      "Merge into another",
      "Delete",
    ]);
  });

  it("deletes an unused professor once asked", async () => {
    render(<BackworkCleanupPane hold={null} onBack={vi.fn()} />);
    await menuOf("Dr. Nobody");
    await userEvent.click(screen.getByRole("menuitem", { name: /Delete/ }));
    const dialog = screen.getByRole("dialog", { name: "Delete Dr. Nobody?" });
    expect(state.deleteProfessor).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(state.deleteProfessor).toHaveBeenCalledWith("p-unused", expect.anything());
    expect(state.deleteDepartment).not.toHaveBeenCalled();
  });

  it("lists every named course with its name and files", () => {
    render(<BackworkCleanupPane hold={null} onBack={vi.fn()} />);
    const courses = section("Courses");
    expect(within(courses).getByText("MATH 1010")).toBeInTheDocument();
    expect(within(courses).getByText("Calculus I · 2 files")).toBeInTheDocument();
    expect(within(courses).getByText("COGS 2120")).toBeInTheDocument();
    expect(within(courses).getByText("Old name · No files")).toBeInTheDocument();
  });

  it("offers a course Rename and Delete even while files use it", async () => {
    render(<BackworkCleanupPane hold={null} onBack={vi.fn()} />);
    expect(await menuOf("MATH 1010")).toEqual(["Rename", "Delete"]);
  });

  it("deletes a course's name once asked, saying its files stay", async () => {
    render(<BackworkCleanupPane hold={null} onBack={vi.fn()} />);
    await menuOf("MATH 1010");
    await userEvent.click(screen.getByRole("menuitem", { name: /Delete/ }));
    const dialog = screen.getByRole("dialog", { name: "Delete MATH 1010?" });
    expect(
      within(dialog).getByText("Its name and nicknames go. Its 2 files stay under MATH 1010."),
    ).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(state.deleteCourse).toHaveBeenCalledWith("c-calc", expect.anything());
    expect(state.deleteDepartment).not.toHaveBeenCalled();
  });

  it("renames a course in the course dialog", async () => {
    render(<BackworkCleanupPane hold={null} onBack={vi.fn()} />);
    await menuOf("MATH 1010");
    await userEvent.click(screen.getByRole("menuitem", { name: /Rename/ }));
    const dialog = screen.getByRole("dialog", { name: /MATH 1010/ });
    const name = within(dialog).getByRole("textbox", { name: "Course name" });
    expect(name).toHaveValue("Calculus I");
    await userEvent.clear(name);
    await userEvent.type(name, "Calculus 1");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(state.saveCourse).toHaveBeenCalledWith(
      expect.objectContaining({ department_id: "d-math", course_number: "1010", name: "Calculus 1" }),
      expect.anything(),
    );
  });

  it("leaves Courses out while no course is named", () => {
    state.courses = [];
    render(<BackworkCleanupPane hold={null} onBack={vi.fn()} />);
    expect(screen.queryByRole("heading", { name: "Courses" })).toBeNull();
  });

  it("opens the shared rename and merge dialogs", async () => {
    render(<BackworkCleanupPane hold={null} onBack={vi.fn()} />);
    await menuOf("Dr. Alvarez");
    await userEvent.click(screen.getByRole("menuitem", { name: /Rename/ }));
    const rename = screen.getByRole("dialog", { name: "Rename Dr. Alvarez" });
    expect(within(rename).getByRole("textbox")).toHaveValue("Dr. Alvarez");
    await userEvent.click(within(rename).getByRole("button", { name: "Cancel" }));

    await menuOf("MATH");
    await userEvent.click(screen.getByRole("menuitem", { name: /Merge into another/ }));
    expect(screen.getByRole("dialog", { name: "Merge MATH" })).toBeInTheDocument();
  });

  it("greys every write while the chapter's plan holds them", async () => {
    render(<BackworkCleanupPane hold="Payment past due" onBack={vi.fn()} />);
    await menuOf("Dr. Nobody");
    for (const item of screen.getAllByRole("menuitem")) {
      expect(item).toHaveAttribute("aria-disabled", "true");
    }
  });

  it("goes back to the view", async () => {
    const onBack = vi.fn();
    render(<BackworkCleanupPane hold={null} onBack={onBack} />);
    await userEvent.click(screen.getByRole("button", { name: /Backwork/ }));
    expect(onBack).toHaveBeenCalled();
  });

  it("says so when the lists don't load", () => {
    state.failed = true;
    render(<BackworkCleanupPane hold={null} onBack={vi.fn()} />);
    expect(screen.getByText("Backwork didn't load")).toBeInTheDocument();
  });
});
