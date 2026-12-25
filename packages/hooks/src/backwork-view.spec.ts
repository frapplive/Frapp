import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { toLibraryRows, type BackworkResource } from "./backwork-library";
import {
  backworkCourseTarget,
  backworkDetails,
  backworkMenu,
  backworkRowLines,
  backworkViewer,
  mayBrowseBackwork,
  resourcesViews,
  useBackworkSearch,
  zipAllowed,
} from "./backwork-view";

function resource(overrides: Partial<BackworkResource>): BackworkResource {
  return {
    id: "r",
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
    storage_path: "chapters/c/backwork/r/r.pdf",
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

const departments = [
  { id: "d-math", code: "MATH", name: "Mathematics" },
  { id: "d-chem", code: "CHEM", name: null },
];
const professors = [{ id: "p-alv", name: "Dr. Alvarez" }];
const courses = [
  {
    id: "c-1",
    department_id: "d-math",
    course_number: "1010",
    course_key: "1010",
    name: "Calculus I",
    nicknames: ["Calc"],
  },
];

const rows = toLibraryRows(
  [
    resource({
      id: "a",
      title: "Midterm review",
      department_id: "d-math",
      course_number: "1010",
      professor_id: "p-alv",
      year: 2025,
      semester: "Fall",
      assignment_type: "Midterm",
      assignment_number: 2,
      document_variant: "Student Copy",
      is_redacted: true,
      tags: ["limits"],
    }),
    resource({
      id: "b",
      department_id: "d-chem",
      course_number: "2250",
      year: 2024,
      semester: "Spring",
      assignment_type: "Quiz",
    }),
    resource({ id: "c", title: "Loose notes" }),
  ],
  departments,
  professors,
  courses,
);

describe("who has which view", () => {
  const base = { enabledModules: {}, kind: "chapter" as const };
  it("gives Backwork only to a member who may browse it, with it on", () => {
    expect(
      resourcesViews({ ...base, permissions: ["backwork:upload"] }),
    ).toEqual(["documents", "backwork"]);
    expect(
      resourcesViews({ ...base, permissions: ["backwork:admin"] }),
    ).toEqual(["documents", "backwork"]);
    expect(resourcesViews({ ...base, permissions: [] })).toEqual(["documents"]);
    expect(
      resourcesViews({
        ...base,
        enabledModules: { backwork: false },
        permissions: ["backwork:upload"],
      }),
    ).toEqual(["documents"]);
  });

  it("opens on Backwork alone when documents and minutes are off", () => {
    expect(
      resourcesViews({
        enabledModules: { documents: false, meetings: false },
        permissions: ["backwork:upload"],
      }),
    ).toEqual(["backwork"]);
  });

  it("never gives a council Backwork", () => {
    expect(
      mayBrowseBackwork({
        kind: "council",
        enabledModules: {},
        permissions: ["*"],
      }),
    ).toBe(false);
  });
});

describe("a row's lines", () => {
  it("says the course with its name, the type with its number, and the copy", () => {
    const lines = backworkRowLines({
      item: rows[0]!,
      score: 0,
      hits: [],
      nickname: null,
      courseHits: [],
    });
    expect(lines).toEqual({
      title: "Midterm review",
      meta: "MATH 1010 · Calculus I · Midterm 2 · Student Copy",
      term: "Fall 2025",
      redacted: true,
    });
  });

  it("puts the nickname a search matched in brackets", () => {
    const lines = backworkRowLines({
      item: rows[0]!,
      score: 0,
      hits: [],
      nickname: "Calc",
      courseHits: [],
    });
    expect(lines.meta).toBe(
      "MATH 1010 · Calculus I (Calc) · Midterm 2 · Student Copy",
    );
  });

  it("names an untitled file by its type and course, and a bare one plainly", () => {
    const chem = rows.find((row) => row.resource.id === "b")!;
    expect(
      backworkRowLines({
        item: chem,
        score: 0,
        hits: [],
        nickname: null,
        courseHits: [],
      }),
    ).toMatchObject({ title: "Quiz · CHEM 2250", meta: "CHEM 2250 · Quiz" });
    const bare = rows.find((row) => row.resource.id === "c")!;
    expect(
      backworkRowLines({
        item: bare,
        score: 0,
        hits: [],
        nickname: null,
        courseHits: [],
      }),
    ).toEqual({ title: "Loose notes", meta: "", term: null, redacted: false });
  });
});

describe("Details", () => {
  it("lists only the facts a file has", () => {
    expect(backworkDetails(rows[0]!).map((line) => line.label)).toEqual([
      "Course",
      "Professor",
      "Term",
      "Type",
      "Copy",
      "Names blacked out",
      "Tags",
      "Added",
    ]);
    expect(backworkDetails(rows[2]!).map((line) => line.label)).toEqual([
      "Added",
    ]);
  });
});

describe("the menu", () => {
  const member = backworkViewer(["backwork:upload"]);
  const admin = backworkViewer(["backwork:admin"]);
  const both = backworkViewer(["backwork:upload", "backwork:admin"]);
  const actions = (menu: ReturnType<typeof backworkMenu>) =>
    menu.map((row) => row.action);

  it("gives an uploader Download, Details and the course's entry", () => {
    const menu = backworkMenu(rows[0]!, member, { coursesReady: true });
    expect(actions(menu)).toEqual(["download", "details", "name-course"]);
    // The course is named: an uploader only adds a nickname.
    expect(menu[2]).toMatchObject({
      label: "Add a nickname",
      detail: "MATH 1010",
    });
  });

  it("names an unnamed course, and waits for the course list first", () => {
    const chem = rows.find((row) => row.resource.id === "b")!;
    expect(backworkMenu(chem, member, { coursesReady: true })[2]).toMatchObject(
      {
        label: "Name the course",
        detail: "CHEM 2250",
      },
    );
    expect(
      actions(backworkMenu(chem, member, { coursesReady: false })),
    ).toEqual(["download", "details"]);
  });

  it("gives an admin the tidying, then Delete last, every write marked", () => {
    const menu = backworkMenu(rows[0]!, both, { coursesReady: true });
    expect(actions(menu)).toEqual([
      "download",
      "details",
      "name-course",
      "rename-professor",
      "merge-professor",
      "name-department",
      "merge-department",
      "delete",
    ]);
    expect(menu[2]!.label).toBe("Rename the course");
    expect(menu[3]).toMatchObject({
      label: "Rename the professor",
      detail: "Dr. Alvarez",
    });
    expect(menu.filter((row) => row.write).map((row) => row.action)).toEqual(
      actions(menu).slice(2),
    );
    expect(menu.at(-1)).toMatchObject({ group: 2, destructive: true });
  });

  it("leaves a row with no course or professor only what it has", () => {
    expect(
      actions(backworkMenu(rows[2]!, admin, { coursesReady: true })),
    ).toEqual(["download", "details", "delete"]);
  });

  it("keeps the phone's menu to saving, Details and an admin's Delete", () => {
    expect(
      backworkMenu(rows[0]!, both, { coursesReady: true, phone: true }).map(
        (row) => row.label,
      ),
    ).toEqual(["Save or share", "Details", "Delete"]);
    expect(
      actions(
        backworkMenu(rows[0]!, member, { coursesReady: true, phone: true }),
      ),
    ).toEqual(["download", "details"]);
  });

  it("aims the course entry at the number as stored", () => {
    expect(backworkCourseTarget(rows[0]!)).toEqual({
      departmentId: "d-math",
      courseNumber: "1010",
      label: "MATH 1010",
    });
    expect(backworkCourseTarget(rows[2]!)).toBeNull();
  });
});

describe("search and filters", () => {
  it("narrows by a filter and by a query, and counts the filters on", () => {
    const { result } = renderHook(
      ({ query }) => useBackworkSearch(rows, query),
      { initialProps: { query: "" } },
    );
    expect(result.current.results).toHaveLength(3);
    expect(result.current.narrowed).toBe(false);
    expect(result.current.filterRows.map((row) => row.label)).toEqual([
      "Course",
      "Professor",
      "Term",
      "Type",
      "Copy",
    ]);
    act(() => result.current.setFilter("type", "Quiz"));
    expect(result.current.results.map((r) => r.item.resource.id)).toEqual([
      "b",
    ]);
    expect(result.current.filterCount).toBe(1);
    expect(result.current.narrowed).toBe(true);
    act(() => result.current.clearFilters());
    expect(result.current.filterCount).toBe(0);
  });

  it("drops a filter whose value no file has any more", () => {
    const { result, rerender } = renderHook(
      ({ list }) => useBackworkSearch(list, ""),
      { initialProps: { list: rows as readonly (typeof rows)[number][] } },
    );
    act(() => result.current.setFilter("professorId", "p-alv"));
    expect(result.current.results).toHaveLength(1);
    rerender({ list: rows.filter((row) => row.resource.id !== "a") });
    expect(result.current.filterCount).toBe(0);
    expect(result.current.results).toHaveLength(2);
  });

  it("offers a zip only for 1 to 50 files", () => {
    expect(zipAllowed(0)).toBe(false);
    expect(zipAllowed(1)).toBe(true);
    expect(zipAllowed(50)).toBe(true);
    expect(zipAllowed(51)).toBe(false);
  });
});
