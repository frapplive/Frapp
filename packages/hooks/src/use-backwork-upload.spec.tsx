/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import {
  BackworkBatch,
  type BackworkCalls,
  type BackworkDevice,
  type BackworkFile,
} from "./backwork-batch";
import { createHookWrapper } from "./test-utils";
import type { BackworkDraft } from "./use-backwork";
import { useBackworkUpload } from "./use-backwork-upload";

const FALL = { semester: "Fall", year: 2026 } as const;
const SLIDES = {
  department_code: "ITWS",
  course_number: "4310",
  assignment_type: "Slides",
} as const;
const draft = (
  id: string,
  draft_fields: BackworkDraft["draft_fields"],
): BackworkDraft => ({
  id,
  storage_path: `chapters/c/backwork/${id}/${id}.pdf`,
  is_redacted: false,
  created_at: "2027-01-01T00:00:00Z",
  draft_fields: { title: id, ...draft_fields },
});

const edit = vi.fn<(drafts: unknown) => Promise<undefined>>(
  async () => undefined,
);
const remove = vi.fn<(ids: string[]) => Promise<undefined>>(
  async () => undefined,
);
const publish = vi.fn();
const tell = vi.fn();
const onSeeThem = vi.fn();

let batch: BackworkBatch<BackworkFile>;

async function setUp(drafts: BackworkDraft[]) {
  const reads: Record<string, unknown> = { "/v1/backwork/drafts": drafts };
  batch = new BackworkBatch<BackworkFile>({
    device: {
      stored: ({
        id,
        name,
        contentType,
      }: Parameters<BackworkDevice<BackworkFile>["stored"]>[0]) => ({
        name,
        path: id,
        size: 0,
        contentType,
      }),
      read: () => new Promise(() => undefined),
      forget: () => undefined,
    } as unknown as BackworkDevice<BackworkFile>,
    calls: () => ({ edit, remove }) as unknown as BackworkCalls,
    guard: () => undefined,
    onChangeLost: vi.fn(),
    onSaved: vi.fn(),
  });
  const ok = { response: new Response(null, { status: 200 }) };
  const { result } = renderHook(
    () =>
      useBackworkUpload({
        batch,
        access: {
          permissions: ["backwork:upload"],
          enabledModules: null,
        } as unknown as Parameters<typeof useBackworkUpload>[0]["access"],
        tell,
        onSeeThem,
      }),
    {
      wrapper: createHookWrapper({
        client: {
          GET: async (path: string) => ({ ...ok, data: reads[path] ?? [] }),
          POST: async (_: string, { body }: { body: { ids: string[] } }) => ({
            ...ok,
            data: publish(body.ids),
          }),
        },
        chapterId: "c",
      }),
    },
  );
  await waitFor(() => expect(result.current.view.total).toBe(drafts.length));
  return result;
}

beforeEach(() => void vi.clearAllMocks());

it("sets a term for all, says for how many, and puts it back", async () => {
  const page = await setUp([
    draft("a", { ...SLIDES, ...FALL }),
    draft("b", SLIDES),
    draft("c", { ...SLIDES, semester: "Spring", year: 2025 }),
  ]);
  const terms = () =>
    page.current.view.groups[0]!.items.map(({ fields }) => fields.semester);
  const term = page.current
    .shared(page.current.view.groups[0]!.items)
    .find(({ detail }) => detail === "term")!;
  expect(term).toMatchObject({ value: "Fall 2026", onAgree: undefined });
  act(() => term.onPick("Winter 2027"));
  expect(terms()).toEqual(["Winter", "Winter", "Spring"]);
  expect(tell).toHaveBeenCalledWith({
    line: "Winter 2027 for all 2",
    action: { label: "Undo", onAction: expect.any(Function) },
  });
  act(() => tell.mock.calls[0]![0].action.onAction());
  expect(terms()).toEqual(["Fall", undefined, "Spring"]);
});

it("asks for a term only one file says, and fills in the rest with one press", async () => {
  const blank = { ...SLIDES, unsure: ["semester" as const] };
  const page = await setUp([
    draft("a", { ...SLIDES, ...FALL }),
    draft("b", blank),
    draft("c", blank),
  ]);
  expect(page.current.view.check).toHaveLength(2);
  const term = page.current
    .shared(page.current.view.groups[0]!.items)
    .find(({ detail }) => detail === "term")!;
  expect(term.value).toBe("Fall 2026");
  act(() => term.onAgree!());
  expect(page.current.view.ready).toHaveLength(3);
  expect(tell.mock.calls[0]![0].line).toBe("Fall 2026 for all 3");
});

it("takes a wrong guess off", async () => {
  const page = await setUp([
    draft("a", SLIDES),
    draft("b", {
      ...SLIDES,
      professor_name: "Jordan Lee",
      unsure: ["professor_name"],
    }),
  ]);
  const pill = page.current.filePill(
    page.current.view.ready.find(({ draftId }) => draftId === "b")!,
    "professor",
  );
  expect(pill.options.at(-1)).toEqual({ value: "", label: "No professor" });
  act(() => pill.onPick(""));
  const [, b] = page.current.view.groups[0]!.items;
  expect(b!.fields.professor_name).toBeUndefined();
  expect(b!.unsure).toEqual([]);
});

it("doesn't publish once a change couldn't be saved", async () => {
  const page = await setUp([draft("a", SLIDES)]);
  edit.mockRejectedValueOnce(Object.assign(new Error("no"), { status: 500 }));
  act(
    () =>
      void page.current
        .filePill(page.current.view.ready[0]!, "kind")
        .onPick("Notes"),
  );
  act(() => page.current.publish());
  await waitFor(() => expect(page.current.publishing).toBe(false));
  expect(edit).toHaveBeenCalled();
  expect(publish).not.toHaveBeenCalled();
});

it("sets the picked files, whatever each said", async () => {
  const page = await setUp([
    draft("a", SLIDES),
    draft("b", { ...SLIDES, assignment_type: "Notes" }),
    draft("c", SLIDES),
  ]);
  act(() => page.current.pick(["draft-a", "draft-b"], true));
  const kind = page.current
    .selectedPills()
    .find(({ detail }) => detail === "kind")!;
  expect(kind.value).toBeNull();
  act(() => kind.onPick("Activity"));
  expect(
    page.current.view.groups[0]!.items.map(
      ({ fields }) => fields.assignment_type,
    ),
  ).toEqual(["Activity", "Activity", "Slides"]);
  expect(tell.mock.calls[0]![0].line).toBe("Activity for 2 files");
});

it("shows files again when they couldn't be removed", async () => {
  const page = await setUp([draft("a", SLIDES), draft("b", SLIDES)]);
  remove.mockRejectedValueOnce(
    Object.assign(new Error("down"), { status: 500 }),
  );
  act(() => {
    for (const { id } of page.current.view.order) batch.remove(id);
  });
  expect(page.current.view.total).toBe(0);
  await waitFor(() => expect(page.current.view.total).toBe(2));
  expect(remove).toHaveBeenCalledExactlyOnceWith(["a", "b"]);
});

it("agrees with a guess on one file", async () => {
  const page = await setUp([
    draft("a", { ...SLIDES, ...FALL }),
    draft("b", { ...SLIDES, ...FALL }),
    draft("c", {
      ...SLIDES,
      semester: "Spring",
      year: 2025,
      unsure: ["semester"],
    }),
  ]);
  const [asked] = page.current.view.check;
  expect(asked!.doubts).toEqual([{ detail: "term", value: "Spring 2025" }]);
  act(() => page.current.filePill(asked!.item, "term").onAgree!());
  expect(page.current.view.check).toEqual([]);
  expect(page.current.view.ready).toHaveLength(3);
});

it("publishes what is ready, and leaves the rest here with why", async () => {
  const page = await setUp([
    draft("a", SLIDES),
    draft("b", SLIDES),
    draft("c", { ...SLIDES, assignment_type: undefined }),
  ]);
  publish.mockImplementation(() => ({
    published: [{ id: "a" }],
    failed: [{ id: "b", message: "It's already in Backwork." }],
  }));
  act(() => page.current.publish());
  await waitFor(() => expect(page.current.publishing).toBe(false));
  expect(publish).toHaveBeenCalledWith(["a", "b"]);
  expect(
    page.current.view.check.map(({ title, item }) => [title, item.refusal]),
  ).toEqual([
    ["b", "It's already in Backwork."],
    ["c", null],
  ]);
  expect(tell.mock.calls[0]![0].line).toBe("1 published");
  tell.mock.calls[0]![0].action.onAction();
  expect(onSeeThem).toHaveBeenCalledWith("ITWS 4310");
});

it("says so when nothing could be published, and can try again", async () => {
  const page = await setUp([draft("a", SLIDES)]);
  publish.mockImplementation(() => {
    throw new TypeError("Failed to fetch");
  });
  act(() => page.current.publish());
  await waitFor(() => expect(tell).toHaveBeenCalled());
  expect(tell.mock.calls[0]![0]).toMatchObject({
    failed: true,
    again: expect.any(Function),
  });
  expect(page.current.view.ready).toHaveLength(1);
});
