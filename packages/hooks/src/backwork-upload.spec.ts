import { describe, expect, it } from "vitest";
import type { BackworkItem } from "./backwork-batch";
import {
  backworkAgreed,
  backworkApart,
  backworkDetail,
  backworkDetailFields,
  backworkDetailOptions,
  backworkPublishUnmet,
  backworkShared,
  backworkUploadView,
  forAll,
} from "./backwork-upload";

const ITWS = { department_code: "ITWS", course_number: "4310" };
const FALL = { semester: "Fall", year: 2026 } as const;
const SLIDES = { ...ITWS, ...FALL, assignment_type: "Slides" } as const;
const EXAM = {
  ...ITWS,
  ...FALL,
  assignment_type: "Exam",
  document_variant: "Answer Key",
} as const;

let made = 0;
function item(
  fields: BackworkItem["fields"],
  rest: Partial<BackworkItem> = {},
): BackworkItem {
  const id = rest.id ?? `i${++made}`;
  return {
    id,
    file: {
      name: `${id}.pdf`,
      path: `${id}.pdf`,
      size: 1,
      contentType: "application/pdf",
    },
    stage: "saved",
    reason: null,
    retryable: true,
    fields: { title: id, ...fields },
    unsure: [],
    coverable: true,
    pages: 1,
    boxes: {},
    look: false,
    lookAt: null,
    covered: false,
    covering: false,
    draftId: `d-${id}`,
    refusal: null,
    ...rest,
  };
}
const view = (items: BackworkItem[]) =>
  backworkUploadView({ items, turnedAway: [] });
const doubts = (items: BackworkItem[]) =>
  view(items).check.map(({ title, doubts: asked, page }) => [
    title,
    ...asked.map(({ detail, value }) => `${detail}: ${value}`),
    ...(page ? ["page"] : []),
  ]);

describe("the files of one class", () => {
  it("are listed by kind, each in the order its name counts", () => {
    const { groups, check, ready, order } = view([
      item({ ...EXAM, title: "Exam 1" }),
      item({ ...SLIDES, title: "Lecture 10" }),
      item({ ...SLIDES, title: "Lecture 2" }),
      item({ ...SLIDES, title: "Notes", assignment_type: "Notes" }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.code).toBeNull();
    expect(
      groups[0]!.sections.map(({ heading, rows }) => [
        heading,
        ...rows.map(({ title }) => title),
      ]),
    ).toEqual([
      ["Slides", "Lecture 2", "Lecture 10"],
      ["Notes", "Notes"],
      ["Exams", "Exam 1"],
    ]);
    expect(check).toEqual([]);
    expect(ready).toHaveLength(4);
    expect(order.map(({ fields }) => fields.title)).toEqual([
      "Lecture 2",
      "Lecture 10",
      "Notes",
      "Exam 1",
    ]);
  });

  it("say what sets one apart, and how many names are covered on it", () => {
    const box = { x: 1, y: 1, width: 1, height: 1 };
    const rows = view([
      item(SLIDES),
      item(SLIDES),
      item({ ...SLIDES, semester: "Spring", year: 2025, title: "old" }),
      item(EXAM, { boxes: { 1: [box], 2: [box] } }),
      item(
        { ...EXAM, document_variant: "Student Copy", title: "before" },
        { covered: true },
      ),
    ]).groups[0]!.sections.flatMap((section) => section.rows);
    const row = (title: string) => rows.find((one) => one.title === title)!;
    expect(row("old").notes).toEqual(["Spring 2025"]);
    expect(rows.find(({ covered }) => covered === 2)!.notes).toEqual([
      "Answer key",
    ]);
    expect(row("before")).toMatchObject({ notes: [], covered: 0 });
  });
});

describe("what a person is asked", () => {
  it("is each detail nobody is sure of, and nothing that is shared", () => {
    expect(
      doubts([
        item(
          { ...SLIDES, professor_name: "Dana Ito" },
          {
            unsure: ["professor_name", "semester"],
          },
        ),
        item(
          { ...SLIDES, professor_name: "Dana Ito" },
          {
            unsure: ["professor_name"],
          },
        ),
        item(
          { ...SLIDES, title: "term", semester: "Spring" },
          { unsure: ["semester"] },
        ),
        item({ ...SLIDES, title: "kind" }, { unsure: ["assignment_type"] }),
        item({ ...ITWS, ...FALL, title: "no kind" }),
        item({ ...EXAM, title: "no copy", document_variant: null }),
        item(
          { ...EXAM, title: "student?", document_variant: "Student Copy" },
          { unsure: ["document_variant"], look: true, lookAt: 2 },
        ),
      ]),
    ).toEqual([
      ["kind", "kind: Slides"],
      ["no copy", "copy: null"],
      ["no kind", "kind: null"],
      ["student?", "copy: Student Copy", "page"],
      ["term", "term: Spring 2026"],
    ]);
  });

  it("offers a file with no class the class of the rest", () => {
    expect(
      doubts([
        item(SLIDES),
        item(
          { title: "stray", assignment_type: "Slides", ...FALL },
          { unsure: ["department_code"] },
        ),
      ]),
    ).toEqual([["stray", "class: ITWS 4310"]]);
  });

  it("is a term or a professor nothing says, once another file says it", () => {
    const ASKED = { unsure: ["semester", "professor_name"] as const };
    const bare = { ...ITWS, assignment_type: "Slides" } as const;
    const files = [
      item({ ...SLIDES, professor_name: "Dana Ito" }),
      item({ ...bare, title: "blank" }, ASKED),
    ];
    expect(doubts(files)).toEqual([
      ["blank", "professor: Dana Ito", "term: Fall 2026"],
    ]);
    expect(view(files).ready).toHaveLength(1);
    // Asked once, over all of them, while none says it.
    expect(doubts([item(bare, ASKED), item(bare, ASKED)])).toEqual([]);
    // Nobody is asked again about one left blank on purpose.
    expect(doubts([files[0]!, item(bare)])).toEqual([]);
  });

  it("marks a guess the other files bear out, without holding it back", () => {
    const files = [
      item(SLIDES),
      item(SLIDES),
      item({ ...SLIDES, title: "guess" }, { unsure: ["semester"] }),
    ];
    const { check, ready, groups } = view(files);
    expect([check.length, ready.length]).toEqual([0, 3]);
    const notes = groups[0]!.sections[0]!.rows.map(({ title, notes }) => [
      title,
      ...notes,
    ]);
    expect(notes[0]).toEqual(["guess", "Fall 2026?"]);
    expect(notes.slice(1).flatMap((row) => row.slice(1))).toEqual([]);
    expect(backworkApart(view(files), files[2]!)).toEqual(["term"]);
  });

  it("is nothing while a file is still on its way", () => {
    const { check, ready, groups } = view([
      item({}, { stage: "sorting", draftId: null }),
      item(SLIDES, { stage: "saving", draftId: null }),
    ]);
    expect([check, ready]).toEqual([[], []]);
    expect(groups[0]!.sections.map(({ heading }) => heading)).toEqual([
      "Slides",
      "Sorting",
    ]);
  });

  it("comes back with why, when Publish left a file behind, and goes with the next", () => {
    const { check, ready, groups } = view([
      item(SLIDES, { refusal: "No." }),
      item(SLIDES, { refusal: "No.", look: true }),
    ]);
    expect(check).toHaveLength(2);
    expect(groups[0]!.sections).toEqual([]);
    expect(ready).toHaveLength(1);
  });
});

it("keeps two classes apart, the bigger one first", () => {
  const MATH = { department_code: "MATH", course_number: "1020" };
  const { groups, check } = view([
    item({ ...SLIDES, ...MATH }),
    item(SLIDES),
    item({ ...SLIDES, course_number: "4310" }),
    item({ ...SLIDES, ...MATH }, { unsure: ["department_code"] }),
    item(
      { ...SLIDES, department_code: "PHYS", title: "guess" },
      {
        unsure: ["department_code"],
      },
    ),
  ]);
  expect(groups.map(({ code, items }) => [code, items.length])).toEqual([
    ["ITWS 4310", 3],
    ["MATH 1020", 2],
  ]);
  expect(check.map(({ title }) => title)).toEqual(["guess"]);
});

it("lists what wasn't added, and whether trying again could help", () => {
  const { total, notAdded } = backworkUploadView({
    items: [
      item({}, { id: "a", stage: "failed", reason: "No connection." }),
      item({}, { id: "b", stage: "failed", reason: "Twice", retryable: false }),
    ],
    turnedAway: [{ id: "c", name: "c.mp4", reason: "Can't be added" }],
  });
  expect(total).toBe(0);
  expect(notAdded).toEqual([
    { id: "a", name: "a.pdf", reason: "No connection.", retryable: true },
    { id: "b", name: "b.pdf", reason: "Twice", retryable: false },
    { id: "c", name: "c.mp4", reason: "Can't be added", retryable: false },
  ]);
});

describe("one pick for all", () => {
  const files = [
    item(SLIDES),
    item(SLIDES, { unsure: ["semester"] }),
    item({ ...ITWS }),
    item({ ...SLIDES, semester: "Spring", year: 2025 }),
  ];

  it("changes what the rest say, and leaves one someone set apart", () => {
    const shared = backworkShared(files, "term");
    expect(shared).toEqual({ value: "Fall 2026", guess: false, all: false });
    const change = forAll("term", "Winter 2027", shared);
    const winter = { semester: "Winter", year: 2027 };
    expect(files.map(change)).toEqual([winter, winter, winter, null]);
  });

  it("is a guess while most of them are, or one still says nothing", () => {
    const unsure = { unsure: ["semester" as const] };
    expect(
      backworkShared(
        [item(SLIDES, unsure), item(SLIDES, unsure), item(SLIDES)],
        "term",
      ).guess,
    ).toBe(true);
    expect(
      backworkShared([item(SLIDES), item(SLIDES), item(ITWS, unsure)], "term"),
    ).toMatchObject({ value: "Fall 2026", guess: true });
    expect(backworkShared([], "term")).toMatchObject({
      value: null,
      all: false,
    });
  });
});

describe("a detail", () => {
  it.each([
    ["class", "itws 4310", "ITWS 4310"],
    ["class", "A&S 10 B", "A&S 10 B"],
    ["class", "CHEM", "CHEM"],
    ["class", "math1020h", "MATH 1020H"],
    ["professor", "Dana Ito", "Dana Ito"],
    ["term", "fall 2026", "Fall 2026"],
    ["term", "2019", "2019"],
    ["kind", "Final Exam", "Final Exam"],
    ["copy", "Blank Copy", "Blank Copy"],
    ["class", "", null],
    ["professor", "", null],
    ["term", "", null],
  ] as const)("%s typed as %s reads %s", (detail, typed, says) => {
    expect(backworkDetail(backworkDetailFields(detail, typed), detail)).toBe(
      says,
    );
  });

  it("taken off clears every field it stands for", () => {
    expect(backworkDetailFields("term", "")).toEqual({
      semester: null,
      year: null,
    });
    expect(backworkDetailFields("class", "")).toEqual({
      department_code: null,
      course_number: null,
      course_name: null,
    });
  });

  it("agreed with is set to what it already says", () => {
    expect(backworkAgreed(item(SLIDES), "term")).toEqual(FALL);
    expect(backworkAgreed(item(SLIDES), "class")).toEqual(ITWS);
  });

  it("offers what the library and these files say, and what is typed", () => {
    const now = new Date(2027, 0, 2);
    const classes = backworkDetailOptions("class", {
      items: [item(SLIDES)],
      known: ["MATH 1020", "ITWS 4310", "MATH 220"],
      now,
    });
    expect(classes.options.map(({ value }) => value)).toEqual([
      "ITWS 4310",
      "MATH 220",
      "MATH 1020",
      "",
    ]);
    expect(classes.options.at(-1)!.label).toBe("No class");
    expect(classes.adds!("phys 1100")).toEqual({
      value: "PHYS 1100",
      label: "Add PHYS 1100",
    });
    expect(classes.adds!("math 220")).toBeNull();
    const terms = backworkDetailOptions("term", { items: [], now });
    expect(terms.options[0]!.value).toBe("Winter 2027");
    expect(terms.options).toContainEqual({
      value: "Fall 2026",
      label: "Fall 2026",
    });
    expect(terms.adds!("Fall 2004")?.value).toBe("Fall 2004");
    expect(terms.adds!("Fall 204")).toBeNull();
  });

  it("never offers Student copy where no name can be covered", () => {
    const copies = (coverable: boolean) =>
      backworkDetailOptions("copy", {
        items: [item(EXAM, { coverable })],
        now: new Date(),
      }).options.map(({ label }) => label);
    expect(copies(true)).toContain("Student copy");
    expect(copies(false)).toEqual(["Blank", "Answer key"]);
  });
});

describe("what a file says apart from the rest", () => {
  const apart = (...items: BackworkItem[]) =>
    items.map((one) => backworkApart(view(items), one));

  it("is nothing while it agrees with them", () => {
    expect(apart(item(SLIDES), item(EXAM))).toEqual([[], []]);
  });

  it("is each shared detail that differs", () => {
    expect(
      apart(
        item(SLIDES),
        item(EXAM),
        item({ ...SLIDES, semester: "Spring", professor_name: "Priya Raman" }),
      ),
    ).toEqual([["professor"], ["professor"], ["term"]]);
  });
});

it("offers a term only once it can have begun", () => {
  const terms = (now: Date) =>
    backworkDetailOptions("term", { items: [], now }).options.map(
      ({ value }) => value,
    );
  const january = terms(new Date(2027, 0, 2));
  expect(january).toContain("Spring 2027");
  expect(january).toContain("Fall 2026");
  expect(january).not.toContain("Summer 2027");
  expect(january).not.toContain("Fall 2027");
  expect(terms(new Date(2027, 8, 1))).toContain("Fall 2027");
});

it("says why nothing can be published yet", () => {
  const says = (items: BackworkItem[], reading = false) =>
    backworkPublishUnmet(view(items), reading);
  expect(says([])).toBe("No files added");
  expect(says([item({})])).toBe("Check these first");
  expect(says([item(SLIDES)], true)).toBe("Still reading the files");
  expect(says([item(SLIDES), item({})])).toBeNull();
});
