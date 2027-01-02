import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BackworkBatch,
  coveredFileName,
  type BackworkBatchDeps,
  type BackworkCalls,
  type BackworkDevice,
  type BackworkFile,
  type BackworkRead,
} from "./backwork-batch";
import type { BackworkDraft, BackworkDraftFields } from "./use-backwork";

const PDF = "application/pdf";
const PPTX =
  "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const TYPED = { width: 600, height: 800, chars: 900 };
const SCAN = { width: 600, height: 800, chars: 0 };
const NAME = { x: 10, y: 20, width: 100, height: 12 };

const refusal = (status: number, code?: string) =>
  Object.assign(new Error("refused"), { status, code });

const file = (path: string, contentType = PDF): BackworkFile => ({
  name: path.split("/").pop()!,
  path,
  size: 1_000,
  contentType,
});

const draft = (
  id: string,
  fields: BackworkDraft["draft_fields"] = {},
  rest: Partial<BackworkDraft> = {},
): BackworkDraft => ({
  id,
  storage_path: `chapters/c/backwork/${id}/file.pdf`,
  is_redacted: false,
  created_at: "2027-01-01T00:00:00Z",
  draft_fields: fields,
  ...rest,
});

type Sorted = Awaited<ReturnType<BackworkCalls["sort"]>>["files"][number];

function setUp({
  reads = {},
  sorted = {},
}: {
  /** What the device reads in a file, by its name. */
  reads?: Record<string, Partial<BackworkRead>>;
  /** What the AI says of a file, by its path. */
  sorted?: Record<string, Omit<Sorted, "ref">>;
} = {}) {
  const server = new Map<string, BackworkDraft>();
  let tickets = 0;
  const device = {
    read: vi.fn(async (one: BackworkFile) => ({
      hash: `hash-of-${one.name}`,
      pages: one.contentType === PDF ? [TYPED] : null,
      found: {},
      words: `words of ${one.name}`,
      path: one.path,
      ...reads[one.name],
    })),
    picture: vi.fn<BackworkDevice<BackworkFile>["picture"]>(async () => ({
      image: "/9j/",
      width: 60,
      height: 80,
    })),
    cover: vi.fn(async (one: BackworkFile, boxes: unknown) => ({
      body: { covered: one.name, boxes },
      size: 500,
      hash: `covered-${one.name}`,
    })),
    original: vi.fn(async (one: BackworkFile) => ({ original: one.name })),
    put: vi.fn(async () => undefined),
    stored: ({ id, name, contentType }) => ({
      name,
      path: id,
      size: 0,
      contentType,
    }),
    forget: vi.fn(),
  } satisfies BackworkDevice<BackworkFile>;
  const calls = {
    links: vi.fn(async (files: unknown[]) =>
      files.map(() => {
        const storagePath = `chapters/c/backwork/up-${++tickets}/file.pdf`;
        return { signedUrl: `https://storage.test/${tickets}`, storagePath };
      }),
    ),
    save: vi.fn(async (files: Parameters<BackworkCalls["save"]>[0]) =>
      files.map((one) => {
        const { storage_path, is_redacted, pages_checked, ...rest } = one;
        const fields: Record<string, unknown> = { ...rest };
        delete fields.file_hash;
        delete fields.draft;
        const resource = draft(
          `saved-${server.size + 1}`,
          {
            ...fields,
            ...(pages_checked === false ? { pages_unchecked: true } : {}),
          },
          { storage_path, is_redacted },
        );
        server.set(resource.id, resource);
        return { storage_path, resource } as Awaited<
          ReturnType<BackworkCalls["save"]>
        >[number];
      }),
    ),
    sort: vi.fn(async ({ files }: Parameters<BackworkCalls["sort"]>[0]) => ({
      status: "ok" as const,
      files: files.flatMap(({ ref, path }) => {
        const answer = sorted[path];
        return answer ? [{ ref, ...answer }] : [];
      }),
    })),
    findNames: vi.fn<BackworkCalls["findNames"]>(async (pages) => ({
      status: "ok" as const,
      pages: pages.map(({ ref }) => ({
        ref,
        boxes: [],
        sure: true,
        filled_in: false,
        heading: null,
      })),
    })),
    edit: vi.fn<BackworkCalls["edit"]>(async () => undefined),
    check: vi.fn<BackworkCalls["check"]>(async () => undefined),
    remove: vi.fn<BackworkCalls["remove"]>(async () => undefined),
    drafts: vi.fn(async () => [...server.values()]),
  };
  const deps = {
    device,
    calls: () => calls as unknown as BackworkCalls,
    guard: vi.fn(),
    onChangeLost: vi.fn(),
    onSaved: vi.fn(),
  } satisfies BackworkBatchDeps<BackworkFile>;
  const batch = new BackworkBatch(deps);
  return {
    batch,
    device,
    calls,
    deps,
    server,
    item: (name: string) =>
      batch.getState().items.find((one) => one.file.name === name)!,
    saved: (name: string) =>
      calls.save.mock.calls
        .flatMap(([files]) => files)
        .find(({ file_hash }) => file_hash.endsWith(name)),
  };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const settle = () => vi.advanceTimersByTimeAsync(20_000);

const EXAM = { assignment_type: "Exam" } as const;
const STUDENT = { ...EXAM, document_variant: "Student Copy" } as const;
const answer = (
  fields: BackworkDraftFields,
  unsure: Sorted["unsure"] = [],
) => ({ fields, unsure });

describe("a folder on its way in", () => {
  it("is read, sorted in one call and saved in one call", async () => {
    const all = Array.from({ length: 20 }, (_, at) =>
      file(`ITWS 4310/lecture${at + 1}.pptx`, PPTX),
    );
    const { batch, calls } = setUp({
      sorted: Object.fromEntries(
        all.map(({ path }) => [
          path,
          answer({ assignment_type: "Slides", professor_name: "Dana Ito" }, [
            "professor_name",
          ]),
        ]),
      ),
    });
    batch.add(all, null);
    expect(batch.getState().items[0]).toMatchObject({
      stage: "reading",
      fields: { title: "Lecture 1", department_code: "ITWS" },
    });
    expect(batch.getState().progress).toEqual({ done: 0, total: 20 });
    await settle();
    expect(calls.sort).toHaveBeenCalledTimes(1);
    expect(calls.links).toHaveBeenCalledTimes(1);
    expect(calls.save).toHaveBeenCalledTimes(1);
    expect(batch.getState().progress).toBeNull();
    for (const item of batch.getState().items) {
      expect(item).toMatchObject({
        stage: "saved",
        // Nothing said a term, so it is asked for.
        unsure: ["professor_name", "semester"],
        fields: { assignment_type: "Slides", professor_name: "Dana Ito" },
      });
    }
  });

  it("starts with the class it was opened from", async () => {
    const { batch, calls, item } = setUp();
    batch.add([file("exam.pdf")], {
      department_code: "CHEM",
      course_number: "1010",
    });
    await settle();
    expect(calls.sort.mock.calls[0]![0]).toMatchObject({ course: "CHEM 1010" });
    expect(item("exam.pdf").fields).toMatchObject({
      department_code: "CHEM",
      course_number: "1010",
    });
  });

  it("keeps a detail someone set while it was being sorted", async () => {
    const { batch, item } = setUp({
      sorted: { "a.pdf": answer({ assignment_type: "Notes", year: 2020 }) },
    });
    batch.add([file("a.pdf")], null);
    batch.edit([item("a.pdf").id], () => ({ assignment_type: "Slides" }));
    await settle();
    expect(item("a.pdf").fields).toMatchObject({
      assignment_type: "Slides",
      year: 2020,
    });
  });

  it("turns away a second copy of a file, and only that one", async () => {
    const { batch, item } = setUp({
      reads: { "a.pdf": { hash: "same" }, "b.pdf": { hash: "same" } },
    });
    batch.add([file("a.pdf"), file("b.pdf"), file("c.pdf")], null);
    await settle();
    expect(item("a.pdf").stage).toBe("saved");
    expect(item("b.pdf")).toMatchObject({
      stage: "failed",
      retryable: false,
      reason: "It's already in this upload.",
    });
    expect(item("c.pdf").stage).toBe("saved");
  });

  it("says what the server said of a file it turned down", async () => {
    const { batch, calls, item } = setUp();
    calls.save.mockImplementationOnce(async (files) =>
      files.map(({ storage_path }) => ({
        storage_path,
        error: "It's already in Backwork.",
      })),
    );
    batch.add([file("a.pdf")], null);
    await settle();
    expect(item("a.pdf")).toMatchObject({
      stage: "failed",
      reason: "It's already in Backwork.",
      retryable: false,
    });
  });

  it("goes on from where it stopped when it is tried again", async () => {
    const { batch, device, calls, item } = setUp();
    device.put.mockRejectedValueOnce(new Error("no"));
    batch.add([file("a.pdf"), file("b.pdf")], null);
    await settle();
    expect(item("a.pdf")).toMatchObject({ stage: "failed", retryable: true });
    expect(item("b.pdf").stage).toBe("saved");
    batch.retry(item("a.pdf").id);
    await settle();
    expect(item("a.pdf").stage).toBe("saved");
    expect(device.read).toHaveBeenCalledTimes(2);
    expect(calls.sort).toHaveBeenCalledTimes(1);
  });

  it("finds its files when the answer to a save is lost", async () => {
    const { batch, calls, item } = setUp();
    const save = calls.save.getMockImplementation()!;
    calls.save.mockImplementationOnce(async (files) => {
      await save(files);
      throw new TypeError("Failed to fetch");
    });
    batch.add([file("a.pdf")], null);
    await settle();
    expect(calls.save).toHaveBeenCalledTimes(1);
    expect(item("a.pdf")).toMatchObject({
      stage: "saved",
      draftId: "saved-1",
    });
  });

  it("takes a file off the page and out of the drafts while it is saving", async () => {
    const { batch, calls, item } = setUp();
    batch.add([file("a.pdf")], null);
    await vi.advanceTimersByTimeAsync(900);
    expect(item("a.pdf").stage).toBe("saving");
    batch.remove(item("a.pdf").id);
    await settle();
    expect(batch.getState().items).toEqual([]);
    expect(calls.remove).toHaveBeenCalledWith(["saved-1"]);
  });

  it.each([
    ["waits out the limit", 429, 2, 0],
    ["says so once when it can't be", 500, 1, 1],
  ])(
    "%s to delete one removed while it was saving",
    async (_, status, asked, said) => {
      const { batch, calls, deps, item, server } = setUp();
      calls.remove.mockRejectedValueOnce(refusal(status));
      batch.add([file("a.pdf")], null);
      await vi.advanceTimersByTimeAsync(900);
      batch.remove(item("a.pdf").id);
      await vi.advanceTimersByTimeAsync(1_000);
      batch.adopt([...server.values()]);
      // It comes back only once it is known to be staying.
      expect(batch.getState().items).toHaveLength(said);
      await settle();
      expect(calls.remove).toHaveBeenCalledTimes(asked);
      expect(deps.onChangeLost).toHaveBeenCalledTimes(said);
    },
  );

  it("still deletes one removed while it was saving after they move on", async () => {
    const { batch, calls, deps } = setUp();
    const save = calls.save.getMockImplementation()!;
    calls.save.mockImplementationOnce(async (files) => {
      await new Promise((done) => setTimeout(done, 5_000));
      return save(files);
    });
    batch.add([file("a.pdf")], null);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(calls.save).toHaveBeenCalledTimes(1);
    deps.guard.mockImplementation(() => {
      throw new Error("Switched");
    });
    batch.stop();
    await settle();
    expect(calls.remove).toHaveBeenCalledWith(["saved-1"]);
  });
});

describe("Frapp Intelligence", () => {
  it("waits for a yes, and sorts what is here once it has one", async () => {
    const { batch, calls, item } = setUp({
      sorted: { "a.pdf": answer({ assignment_type: "Notes" }) },
    });
    calls.sort.mockRejectedValueOnce(refusal(403, "ai.consent.required"));
    batch.add([file("a.pdf")], null);
    await settle();
    expect(batch.getState().sorting).toBe("ask");
    expect(item("a.pdf").stage).toBe("saved");
    batch.sortAgain();
    await settle();
    expect(batch.getState().sorting).toBe("on");
    expect(calls.edit).toHaveBeenCalledWith([
      {
        id: "saved-1",
        fields: expect.objectContaining({ assignment_type: "Notes" }),
      },
    ]);
  });

  it.each([
    [403, "ai.chapter_off", "off"],
    [404, "ai.not_available", "off"],
    [500, undefined, "failed"],
  ] as const)("on a %i (%s) is %s, and files still save", async (...given) => {
    const [status, code, sorting] = given;
    const { batch, calls, item } = setUp();
    calls.sort.mockRejectedValue(refusal(status, code));
    batch.add([file("CHEM 1010/quiz 2 key.pdf")], null);
    await settle();
    expect(batch.getState().sorting).toBe(sorting);
    expect(item("quiz 2 key.pdf")).toMatchObject({
      stage: "saved",
      fields: { assignment_type: "Quiz", document_variant: "Answer Key" },
    });
  });
});

describe("names", () => {
  const student = {
    reads: {
      "jrivers_exam2.pdf": {
        found: { 1: [{ ...NAME, why: "other" as const }] },
        path: "exam2.pdf",
        words: "Exam 2",
      },
    },
    sorted: { "exam2.pdf": answer({ title: "Exam 2", ...STUDENT }) },
  };

  it("never sends a Student copy's original bytes, hash or file name", async () => {
    const { batch, device, calls, saved } = setUp(student);
    batch.add([file("jrivers_exam2.pdf")], null);
    await settle();
    expect(device.original).not.toHaveBeenCalled();
    expect(calls.links.mock.calls[0]![0]).toEqual([
      { filename: "Exam-2.pdf", content_type: PDF },
    ]);
    expect(saved("jrivers_exam2.pdf")).toMatchObject({
      file_hash: "covered-jrivers_exam2.pdf",
      is_redacted: true,
      title: "Exam 2",
    });
    expect(JSON.stringify(calls.sort.mock.calls)).not.toContain("jrivers");
    expect(JSON.stringify(device.put.mock.calls)).not.toContain("original");
  });

  it("covers the name line on an exam, and leaves the one on a slide", async () => {
    const found = { 1: [{ ...NAME, why: "other" as const }] };
    const { batch, item } = setUp({
      reads: { "exam.pdf": { found }, "lecture 1.pdf": { found } },
      sorted: {
        "exam.pdf": answer({ ...EXAM, document_variant: "Blank Copy" }),
        "lecture 1.pdf": answer({ assignment_type: "Slides" }),
      },
    });
    batch.add([file("exam.pdf"), file("lecture 1.pdf")], null);
    await settle();
    expect(item("exam.pdf")).toMatchObject({
      boxes: { 1: [NAME] },
      covered: true,
    });
    expect(item("lecture 1.pdf")).toMatchObject({ boxes: {}, covered: false });
  });

  it("covers a member's own name on anything", async () => {
    const { batch, item } = setUp({
      reads: {
        "notes.pdf": { found: { 1: [{ ...NAME, why: "member" as const }] } },
      },
    });
    batch.add([file("notes.pdf")], null);
    await settle();
    expect(item("notes.pdf").covered).toBe(true);
  });

  it("reads scanned pages for names, and takes one as filled in", async () => {
    const { batch, calls, device, item } = setUp({
      reads: { "scan.pdf": { pages: [SCAN, TYPED, SCAN], words: "" } },
      sorted: { "scan.pdf": answer(EXAM) },
    });
    calls.findNames.mockImplementation(async (pages) => ({
      status: "ok",
      pages: pages.map(({ ref }) => ({
        ref,
        boxes: [{ x: 0.1, y: 0.05, width: 0.5, height: 0.02 }],
        sure: true,
        filled_in: true,
        heading: "Exam 2",
      })),
    }));
    batch.add([file("scan.pdf")], null);
    await settle();
    expect(device.picture.mock.calls.map(([, page]) => page)).toEqual([1, 3]);
    expect(calls.sort.mock.calls[0]![0].files[0]).toMatchObject({
      text: "Exam 2",
    });
    const box = { x: 60, y: 40, width: 300, height: 16 };
    expect(item("scan.pdf")).toMatchObject({
      fields: { document_variant: "Student Copy" },
      boxes: { 1: [box], 3: [box] },
      look: false,
      covered: true,
    });
  });

  it("covers a name once when the page's text and its picture both show it", async () => {
    const { batch, calls, item } = setUp({
      reads: {
        "scan.pdf": {
          pages: [SCAN],
          found: {
            1: [{ x: 50, y: 40, width: 100, height: 20, why: "member" }],
          },
        },
      },
      sorted: { "scan.pdf": answer(EXAM) },
    });
    calls.findNames.mockImplementation(async (pages) => ({
      status: "ok",
      pages: pages.map(({ ref }) => ({
        ref,
        boxes: [{ x: 0.1, y: 0.05, width: 0.5, height: 0.02 }],
        sure: true,
        filled_in: true,
        heading: null,
      })),
    }));
    batch.add([file("scan.pdf")], null);
    await settle();
    expect(item("scan.pdf").boxes).toEqual({
      1: [{ x: 50, y: 40, width: 310, height: 20 }],
    });
  });

  it("asks for a look at a scan nobody could read", async () => {
    const { batch, calls, item, saved } = setUp({
      reads: { "scan.pdf": { pages: [TYPED, SCAN] } },
      sorted: { "scan.pdf": answer(EXAM) },
    });
    calls.findNames.mockRejectedValue(refusal(500));
    batch.add([file("scan.pdf")], null);
    await settle();
    expect(item("scan.pdf")).toMatchObject({ look: true, lookAt: 2 });
    expect(saved("scan.pdf")).toMatchObject({ pages_checked: false });
    batch.looked(item("scan.pdf").id);
    await settle();
    expect(calls.check).toHaveBeenCalledWith("saved-1");
    expect(item("scan.pdf").look).toBe(false);
  });

  it("covers a file again when its boxes change, once for a run of changes", async () => {
    const { batch, calls, device, item } = setUp(student);
    batch.add([file("jrivers_exam2.pdf")], null);
    await settle();
    const { id } = item("jrivers_exam2.pdf");
    const more = { 1: [NAME, { ...NAME, y: 60 }] };
    batch.setBoxes(id, { 1: [NAME, { ...NAME, y: 50 }] });
    batch.setBoxes(id, more);
    expect(item("jrivers_exam2.pdf").covering).toBe(true);
    expect(batch.unsaved()).toBe(1);
    await settle();
    expect(device.cover).toHaveBeenCalledTimes(2);
    expect(device.cover.mock.calls[1]![1]).toEqual(more);
    expect(calls.check).toHaveBeenCalledExactlyOnceWith("saved-1", {
      storage_path: "chapters/c/backwork/up-2/file.pdf",
      file_hash: "covered-jrivers_exam2.pdf",
      pages_checked: true,
    });
    expect(item("jrivers_exam2.pdf").covering).toBe(false);
  });

  it("puts the boxes back when the covered copy is refused", async () => {
    const { batch, calls, deps, item } = setUp(student);
    batch.add([file("jrivers_exam2.pdf")], null);
    await settle();
    calls.check.mockRejectedValueOnce(refusal(409));
    batch.setBoxes(item("jrivers_exam2.pdf").id, {});
    // Publish waits on this, and stops.
    const settled = batch.settled();
    await settle();
    await expect(settled).resolves.toBe(false);
    expect(item("jrivers_exam2.pdf").boxes).toEqual({ 1: [NAME] });
    expect(deps.onChangeLost).toHaveBeenCalledTimes(1);
  });

  it("asks again when the answer to a covered copy is lost, and never shows the other file's boxes", async () => {
    const { batch, calls, deps, item } = setUp(student);
    batch.add([file("jrivers_exam2.pdf")], null);
    await settle();
    const { id } = item("jrivers_exam2.pdf");
    calls.check.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    batch.setBoxes(id, {});
    await settle();
    // The same file, which the server answers the same if it already has it.
    expect(calls.check.mock.calls[0]).toEqual(calls.check.mock.calls[1]);
    expect(deps.onChangeLost).not.toHaveBeenCalled();
    expect(item("jrivers_exam2.pdf").boxes).toEqual({});

    // Nobody knows which file is stored, so it goes again before a publish.
    calls.check.mockClear();
    calls.check
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));
    batch.setBoxes(id, { 1: [NAME] });
    await settle();
    expect(deps.onChangeLost).toHaveBeenCalledTimes(1);
    expect(item("jrivers_exam2.pdf").boxes).toEqual({ 1: [NAME] });
    expect(batch.unsaved()).toBe(1);
    const settled = batch.settled();
    await settle();
    await expect(settled).resolves.toBe(true);
    expect(calls.check).toHaveBeenCalledTimes(3);
    expect(batch.unsaved()).toBe(0);
  });

  it("covers a file before it says it is a Student copy", async () => {
    const { batch, calls, item } = setUp({
      sorted: {
        "exam.pdf": answer({ ...EXAM, document_variant: "Blank Copy" }),
      },
    });
    batch.add([file("exam.pdf")], null);
    await settle();
    expect(item("exam.pdf").covered).toBe(false);
    const order: string[] = [];
    calls.check.mockImplementation(async () => void order.push("covered"));
    calls.edit.mockImplementation(async () => void order.push("said"));
    batch.edit([item("exam.pdf").id], () => ({
      document_variant: "Student Copy",
    }));
    await settle();
    expect(order).toEqual(["covered", "said"]);
    expect(item("exam.pdf").covered).toBe(true);
  });

  const unsure: BackworkCalls["findNames"] = async (pages) => ({
    status: "ok",
    pages: pages.map(({ ref }) => ({
      ref,
      boxes: [],
      sure: false,
      filled_in: false,
      heading: null,
    })),
  });

  it.each(["Exam", "Notes", "Slides"] as const)(
    "asks for a look at a scan of %s the AI wasn't sure of",
    async (assignment_type) => {
      const { batch, calls, device, item, saved } = setUp({
        reads: { "scan.pdf": { pages: [SCAN, SCAN, SCAN] } },
        sorted: {
          "scan.pdf": answer({
            assignment_type,
            document_variant: "Blank Copy",
          }),
        },
      });
      calls.findNames.mockImplementation(unsure);
      batch.add([file("scan.pdf")], null);
      await settle();
      expect(device.picture).toHaveBeenCalledTimes(3);
      expect(item("scan.pdf")).toMatchObject({ look: true, lookAt: 1 });
      expect(saved("scan.pdf")).toMatchObject({ pages_checked: false });
    },
  );

  it("doesn't take a typed deck's pictures for scans", async () => {
    const { batch, calls, item } = setUp({
      reads: { "deck.pdf": { pages: [TYPED, SCAN, TYPED, TYPED] } },
      sorted: { "deck.pdf": answer({ assignment_type: "Slides" }) },
    });
    batch.add([file("deck.pdf")], null);
    await settle();
    expect(calls.findNames).not.toHaveBeenCalled();
    expect(item("deck.pdf").look).toBe(false);
  });

  it("asks for a look at a Student copy with no name found on it", async () => {
    const { batch, item } = setUp({
      sorted: { "exam.pdf": answer(STUDENT) },
    });
    batch.add([file("exam.pdf")], null);
    await settle();
    expect(item("exam.pdf")).toMatchObject({ look: true, lookAt: 1 });
  });

  it("asks for the same look when a person says it is a Student copy", async () => {
    const { batch, calls, item } = setUp();
    calls.sort.mockRejectedValue(refusal(404));
    batch.add([file("exam 1.pdf")], null);
    await settle();
    expect(item("exam 1.pdf").look).toBe(false);
    batch.edit([item("exam 1.pdf").id], () => ({
      document_variant: "Student Copy",
    }));
    const settled = batch.settled();
    await settle();
    await expect(settled).resolves.toBe(true);
    expect(item("exam 1.pdf").look).toBe(true);
    expect(calls.check).toHaveBeenLastCalledWith(
      "saved-1",
      expect.objectContaining({ pages_checked: false }),
    );
  });

  it("reads a draft from before when a person says it is a Student copy", async () => {
    const found = { 1: [{ ...NAME, why: "other" as const }] };
    const { batch, device, item } = setUp({
      reads: { "file.pdf": { found } },
    });
    batch.adopt([draft("d1", { ...EXAM, document_variant: "Blank Copy" })]);
    batch.edit(["draft-d1"], () => ({ document_variant: "Student Copy" }));
    await settle();
    expect(device.cover.mock.calls[0]![1]).toEqual({ 1: [NAME] });
    expect(item("file.pdf")).toMatchObject({ covered: true, look: false });
  });

  it("holds a draft it can't read back for a look", async () => {
    const { batch, calls, device, deps, item } = setUp();
    device.read.mockRejectedValue(new Error("no"));
    batch.adopt([draft("d1", { title: "a", assignment_type: "Notes" })]);
    batch.edit(["draft-d1"], () => ({
      ...EXAM,
      document_variant: "Blank Copy",
    }));
    const settled = batch.settled();
    await settle();
    await expect(settled).resolves.toBe(false);
    expect(deps.onChangeLost).toHaveBeenCalledTimes(1);
    expect(item("file.pdf").look).toBe(true);
    // So another visit can't publish it either.
    expect(calls.edit).toHaveBeenCalledWith([
      expect.objectContaining({ id: "d1", pages_checked: false }),
    ]);
  });

  it("looks for names when a file is said to be an exam while it is saving", async () => {
    const found = { 1: [{ ...NAME, why: "other" as const }] };
    const { batch, calls, item } = setUp({
      reads: { "a.pdf": { pages: [TYPED, SCAN, TYPED], found } },
      sorted: { "a.pdf": answer({ assignment_type: "Notes" }) },
    });
    batch.add([file("a.pdf")], null);
    await vi.advanceTimersByTimeAsync(900);
    expect(item("a.pdf").stage).toBe("saving");
    batch.edit([item("a.pdf").id], () => EXAM);
    await settle();
    expect(calls.findNames).toHaveBeenCalled();
    expect(item("a.pdf")).toMatchObject({
      stage: "saved",
      boxes: { 1: [NAME] },
      covered: true,
    });
    expect(batch.getState().progress).toBeNull();
  });

  it("waits to be covered before it is settled", async () => {
    const { batch, calls, item } = setUp(student);
    batch.add([file("jrivers_exam2.pdf")], null);
    await settle();
    let stored = () => {};
    calls.check.mockImplementationOnce(
      () => new Promise((done) => (stored = () => done(undefined))),
    );
    batch.setBoxes(item("jrivers_exam2.pdf").id, {
      1: [NAME, { ...NAME, y: 60 }],
    });
    const done = vi.fn();
    void batch.settled().then(done);
    await settle();
    expect(calls.check).toHaveBeenCalledTimes(1);
    expect(done).not.toHaveBeenCalled();
    stored();
    await settle();
    expect(done).toHaveBeenCalledWith(true);
  });

  it("looks for names once a file turns out to be an exam", async () => {
    const found = { 1: [{ ...NAME, why: "other" as const }] };
    const { batch, calls, item } = setUp({
      reads: { "a.pdf": { found } },
      sorted: { "a.pdf": answer({ assignment_type: "Notes" }) },
    });
    batch.add([file("a.pdf")], null);
    await settle();
    expect(calls.findNames).not.toHaveBeenCalled();
    batch.edit([item("a.pdf").id], () => EXAM);
    await settle();
    expect(calls.findNames).toHaveBeenCalledTimes(1);
    expect(item("a.pdf")).toMatchObject({ covered: true, covering: false });
  });
});

describe("an edit", () => {
  const two = async () => {
    const all = setUp({
      sorted: {
        "a.pdf": answer({ assignment_type: "Notes", semester: "Fall" }, [
          "semester",
        ]),
        "b.pdf": answer({ assignment_type: "Notes" }),
      },
    });
    all.batch.add([file("a.pdf"), file("b.pdf")], null);
    await settle();
    return all;
  };

  it("to many files is one call, and can be put back", async () => {
    const { batch, calls, item } = await two();
    const undo = batch.edit([item("a.pdf").id, item("b.pdf").id], () => ({
      semester: "Spring",
      year: 2026,
    }));
    expect(item("a.pdf")).toMatchObject({
      fields: { semester: "Spring", year: 2026 },
      unsure: expect.not.arrayContaining(["semester"]),
    });
    await settle();
    expect(calls.edit).toHaveBeenCalledTimes(1);
    expect(calls.edit.mock.calls[0]![0]).toHaveLength(2);
    batch.edit([item("a.pdf").id], () => ({ title: "Week 3" }));
    undo();
    expect(item("a.pdf")).toMatchObject({
      fields: { semester: "Fall", title: "Week 3" },
      unsure: expect.arrayContaining(["semester"]),
    });
    expect(item("a.pdf").fields.year).toBeUndefined();
    await settle();
    expect(calls.edit).toHaveBeenCalledTimes(2);
  });

  it("to a kind gives back which copy it was when it is undone", async () => {
    const { batch, item } = setUp({
      sorted: {
        "a.pdf": answer({ ...EXAM, document_variant: "Answer Key" }, [
          "document_variant",
        ]),
      },
    });
    batch.add([file("a.pdf")], null);
    await settle();
    const undo = batch.edit([item("a.pdf").id], () => ({
      assignment_type: "Slides",
    }));
    await settle();
    expect(item("a.pdf").fields.document_variant).toBeUndefined();
    undo();
    await settle();
    expect(item("a.pdf")).toMatchObject({
      fields: { ...EXAM, document_variant: "Answer Key" },
    });
    expect(item("a.pdf").unsure).toContain("document_variant");
  });

  it("to a title takes its number along", async () => {
    const { batch, item } = setUp();
    batch.add([file("CHEM 1010/Week 12 HW 3.pdf")], null);
    await settle();
    const { id } = item("Week 12 HW 3.pdf");
    batch.edit([id], () => ({ title: "Homework 3" }));
    expect(item("Week 12 HW 3.pdf").fields.assignment_number).toBe(3);
    batch.edit([id], () => ({ title: "Recursion" }));
    expect(item("Week 12 HW 3.pdf").fields).not.toHaveProperty(
      "assignment_number",
    );
  });

  it("that leaves a detail out isn't asked about again", async () => {
    const { batch, item } = setUp();
    batch.add([file("a.pdf")], null);
    await settle();
    expect(item("a.pdf").unsure).toContain("professor_name");
    batch.edit([item("a.pdf").id], () => ({ professor_name: null }));
    batch.sortAgain();
    await settle();
    expect(item("a.pdf").unsure).not.toContain("professor_name");
    expect(item("a.pdf").unsure).toContain("semester");
  });

  it("the server refuses goes back to what it has", async () => {
    const { batch, calls, deps, item } = await two();
    calls.edit.mockRejectedValueOnce(refusal(500));
    batch.edit([item("a.pdf").id], () => ({ title: "Week 3" }));
    await settle();
    expect(item("a.pdf").fields.title).not.toBe("Week 3");
    expect(deps.onChangeLost).toHaveBeenCalledTimes(1);
  });

  it("is with the server once it is settled", async () => {
    const { batch, calls, item } = await two();
    batch.edit([item("a.pdf").id], () => ({ title: "Week 3" }));
    expect(batch.unsaved()).toBe(1);
    await batch.settled();
    expect(calls.edit).toHaveBeenCalledWith([
      expect.objectContaining({
        fields: expect.objectContaining({ title: "Week 3" }),
      }),
    ]);
    expect(batch.unsaved()).toBe(0);
  });

  it("made while a file was saving goes up after it", async () => {
    const { batch, calls, item } = setUp();
    batch.add([file("a.pdf")], null);
    await vi.advanceTimersByTimeAsync(900);
    batch.edit([item("a.pdf").id], () => ({ title: "Week 3" }));
    await settle();
    expect(calls.edit.mock.calls.flat(2)).toEqual([
      expect.objectContaining({
        id: "saved-1",
        fields: expect.objectContaining({ title: "Week 3" }),
      }),
    ]);
  });
});

describe("drafts from before", () => {
  it("join the page, and leave it once they are gone elsewhere", () => {
    const { batch } = setUp();
    batch.adopt([draft("d1", { title: "Exam 1" }), draft("d2")]);
    expect(batch.getState().items.map(({ draftId }) => draftId)).toEqual([
      "d1",
      "d2",
    ]);
    batch.adopt([draft("d2")]);
    expect(batch.getState().items.map(({ draftId }) => draftId)).toEqual([
      "d2",
    ]);
  });

  it("don't come back from an older list once they are published or removed", async () => {
    const { batch, calls } = setUp();
    const all = [draft("d1"), draft("d2"), draft("d3")];
    batch.adopt(all);
    batch.published(["d1"], new Map([["d2", "Say which copy it is."]]));
    batch.remove("draft-d3");
    batch.adopt(all);
    await settle();
    expect(batch.getState().items).toEqual([
      expect.objectContaining({
        draftId: "d2",
        refusal: "Say which copy it is.",
      }),
    ]);
    expect(calls.remove).toHaveBeenCalledWith(["d3"]);
  });

  it("go fifty to a call however many are removed, and wait out the limit", async () => {
    const { batch, calls, deps } = setUp();
    const all = Array.from({ length: 120 }, (_, at) => draft(`d${at}`));
    calls.remove.mockRejectedValueOnce(refusal(429));
    batch.adopt(all);
    for (const { id } of batch.getState().items) batch.remove(id);
    expect(batch.getState().items).toEqual([]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(batch.removing()).toBe(true);
    await settle();
    expect(batch.removing()).toBe(false);
    expect(calls.remove.mock.calls.map(([ids]) => ids.length)).toEqual([
      50, 50, 50, 20,
    ]);
    expect(new Set(calls.remove.mock.calls.flatMap(([ids]) => ids)).size).toBe(
      120,
    );
    expect(deps.onChangeLost).not.toHaveBeenCalled();
    batch.adopt(all);
    expect(batch.getState().items).toEqual([]);
  });

  it("come back when removing them fails, and it is said once", async () => {
    const { batch, calls, deps } = setUp();
    const all = Array.from({ length: 120 }, (_, at) => draft(`d${at}`));
    calls.remove.mockResolvedValueOnce(undefined);
    calls.remove.mockRejectedValue(refusal(500));
    batch.adopt(all);
    const { putBack } = batch.getState();
    for (const { id } of batch.getState().items) batch.remove(id);
    await settle();
    expect(deps.onChangeLost).toHaveBeenCalledTimes(1);
    expect(deps.onSaved).toHaveBeenCalledTimes(1);
    expect(batch.getState().putBack).not.toBe(putBack);
    batch.adopt(all);
    expect(batch.getState().items).toHaveLength(70);
    // Removing them again is a run of its own.
    calls.remove.mockResolvedValue(undefined);
    for (const { id } of batch.getState().items) batch.remove(id);
    await settle();
    batch.adopt(all);
    expect(batch.getState().items).toEqual([]);
  });

  it("never undo a change that is still on its way", () => {
    const { batch } = setUp();
    batch.adopt([draft("d1", { title: "Exam 1" })]);
    batch.edit(["draft-d1"], () => ({ title: "Exam 2" }));
    batch.adopt([draft("d1", { title: "Exam 1" })]);
    expect(batch.getState().items[0]!.fields.title).toBe("Exam 2");
  });
});

it("counts a file that can be tried again as not uploaded, and no other failure", async () => {
  const { batch, device, item } = setUp({
    reads: { "b.pdf": { hash: "same" }, "c.pdf": { hash: "same" } },
  });
  device.put.mockRejectedValueOnce(new Error("offline"));
  batch.add([file("a.pdf"), file("b.pdf"), file("c.pdf")], null);
  await settle();
  expect(item("a.pdf").stage).toBe("failed");
  expect(item("c.pdf").stage).toBe("failed");
  expect(batch.unsaved()).toBe(1);
});

it("sends nothing more once it has ended", async () => {
  const { batch, calls } = setUp();
  batch.add([file("a.pdf")], null);
  await vi.advanceTimersByTimeAsync(0);
  batch.stop();
  await settle();
  expect(calls.save).not.toHaveBeenCalled();
  expect(batch.getState().items).toEqual([]);
});

it("names a covered file by its title, never by the file it came from", () => {
  expect(coveredFileName("Exam 2: Série & limits")).toBe(
    "Exam-2-Serie-limits.pdf",
  );
  expect(coveredFileName("..")).toBe("backwork.pdf");
  expect(coveredFileName(null)).toBe("backwork.pdf");
});
