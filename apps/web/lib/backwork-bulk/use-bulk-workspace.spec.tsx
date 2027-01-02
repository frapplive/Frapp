import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BackworkCourseFields } from "@repo/hooks";
import { BulkUploadQueue } from "@/lib/bulk-upload/queue";
import type { Prepared, Submission } from "./session";

/**
 * The batch's queue outlives the page (`session.ts`), so files left from one
 * class are still in hand when Upload is opened from another.
 */
const state = vi.hoisted(() => ({
  queue: null as unknown,
  finished: [] as { name: string; fields: unknown }[],
}));
const queue = () => state.queue as BulkUploadQueue<Prepared, Submission>;

vi.mock("./session", () => ({
  getBulkSession: () => ({
    queue: queue(),
    bind: vi.fn(),
    setOnScreen: vi.fn(),
    ended: () => false,
  }),
}));
vi.mock("./use-suggested-boxes", () => ({
  useSuggestedBoxes: (item: { id: string } | null) =>
    item && { id: item.id, boxes: {}, textLength: 500 },
}));
vi.mock("@repo/ui/web/toast", () => ({ toast: vi.fn(), errorToast: vi.fn() }));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useRequestBackworkUploadUrl: () => ({}),
  useConfirmBackworkUpload: () => ({}),
}));

import { useBulkWorkspace } from "./use-bulk-workspace";

const CHEM = { department_code: "CHEM", course_number: "101" };
const MATH = { department_code: "MATH", course_number: "1010" };
const pdf = (name: string) =>
  new File(["%PDF"], name, { type: "application/pdf" });

/** Upload, opened from a class or from Backwork itself. */
const openFrom = (course: BackworkCourseFields | null) => {
  const view = renderHook(() =>
    useBulkWorkspace({ userId: "u", chapterId: "c", allowed: true, course }),
  );
  const now = () => view.result.current;
  return {
    now,
    leave: view.unmount,
    add: (...names: string[]) =>
      act(async () =>
        now().addCollected({ files: names.map(pdf), skipped: 0 }),
      ),
    saveAndNext: () => act(async () => now().submitCurrent()),
    inHand: (name: string) =>
      waitFor(() => {
        expect(now().current?.file.name).toBe(name);
        expect(now().current?.status).toBe("ready");
      }),
  };
};

beforeEach(() => {
  state.finished = [];
  state.queue = new BulkUploadQueue<Prepared, Submission>({
    prepare: async () => ({}) as Prepared,
    finish: async ({ file, submission }) => {
      state.finished.push({ name: file.name, fields: submission.fields });
    },
  });
});

describe("the class Upload was opened from", () => {
  it("is filled in on every file added there, and none is without one", async () => {
    const plain = openFrom(null);
    await plain.add("Loose.pdf");
    await plain.inHand("Loose.pdf");
    expect(plain.now().fields).toMatchObject({
      title: "Loose",
      department_code: "",
      course_number: "",
    });
    await plain.saveAndNext();
    plain.leave();

    const page = openFrom(CHEM);
    await page.add("Exam 1.pdf", "Exam 2.pdf");
    await page.inHand("Exam 1.pdf");
    expect(page.now().fields).toMatchObject({ title: "Exam 1", ...CHEM });
    await page.saveAndNext();
    await page.inHand("Exam 2.pdf");
    expect(page.now().fields).toMatchObject({ title: "Exam 2", ...CHEM });
  });

  it("stays with the files it was for when Upload opens from another", async () => {
    const chem = openFrom(CHEM);
    await chem.add("Exam 1.pdf", "Exam 2.pdf");
    await chem.inHand("Exam 1.pdf");
    chem.leave();

    const math = openFrom(MATH);
    await math.add("Quiz 1.pdf", "Quiz 2.pdf");
    await math.inHand("Exam 1.pdf");
    expect(math.now().fields).toMatchObject({ title: "Exam 1", ...CHEM });
    await act(async () =>
      math.now().setFields({ ...math.now().fields, semester: "Fall" }),
    );
    await math.saveAndNext();
    await math.inHand("Exam 2.pdf");
    expect(math.now().fields).toMatchObject({
      title: "Exam 2",
      semester: "Fall",
      ...CHEM,
    });
    await math.saveAndNext();
    // The next class starts over: nothing of the last one's comes along.
    await math.inHand("Quiz 1.pdf");
    expect(math.now().fields).toMatchObject({
      title: "Quiz 1",
      semester: "",
      ...MATH,
    });
  });

  it("carries what was corrected to the next file, over the class's own", async () => {
    const page = openFrom(CHEM);
    await page.add("Exam 1.pdf", "Exam 2.pdf");
    await page.inHand("Exam 1.pdf");
    await act(async () =>
      page.now().setFields({ ...page.now().fields, course_number: "102" }),
    );
    await page.saveAndNext();
    await page.inHand("Exam 2.pdf");
    expect(page.now().fields).toMatchObject({
      department_code: "CHEM",
      course_number: "102",
    });
  });

  it("files each of the rest under its own class", async () => {
    const chem = openFrom(CHEM);
    await chem.add("Exam 1.pdf", "Exam 2.pdf");
    await chem.inHand("Exam 1.pdf");
    chem.leave();
    const math = openFrom(MATH);
    await math.add("Quiz 1.pdf");
    await math.inHand("Exam 1.pdf");
    await act(async () => math.now().saveRest());
    await waitFor(() => expect(state.finished).toHaveLength(3));
    expect(state.finished).toEqual([
      { name: "Exam 1.pdf", fields: expect.objectContaining(CHEM) },
      { name: "Exam 2.pdf", fields: expect.objectContaining(CHEM) },
      { name: "Quiz 1.pdf", fields: expect.objectContaining(MATH) },
    ]);
  });
});
