import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { taskFormDraftFrom } from "@repo/chat-core/task-form";
import { TASK_SUBTASKS_MAX } from "@repo/validation";
import { toTaskRow } from "./task-page";
import { forgetCreateDrafts } from "./create-drafts";
import {
  useEditTaskForm,
  useNewTaskForm,
  useSuggestionTaskForm,
  useTaskDuplicate,
  withTypedStep,
  type TaskFormKit,
} from "./use-task-form";

const api = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn() }));
vi.mock("./use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-user")>()),
  useViewerUserId: () => "me",
}));
vi.mock("./use-frapp-client", () => ({ useActiveChapterId: () => "ch-1" }));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({ nameFor: () => "Sam Whitlock" }),
}));
vi.mock("./use-open-tasks", () => ({
  useCreateOpenTask: () => ({ mutateAsync: vi.fn() }),
  useUpdateOpenTask: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("./use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-tasks")>()),
  useCreateTask: () => ({ mutateAsync: api.create }),
  useUpdateTask: () => ({ mutateAsync: api.update }),
}));

const reads = vi.hoisted(() => ({ page: vi.fn(), who: vi.fn() }));
vi.mock("./use-task-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-task-page")>()),
  useTaskPage: () => reads.page(),
}));
vi.mock("./use-who-directory", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-who-directory")>()),
  useWhoDirectory: () => reads.who(),
}));

const kit = (hold: string | null = null): TaskFormKit => ({
  toast: vi.fn(),
  track: "task-form",
  report: vi.fn(),
  paid: { hold, loading: false },
});

beforeEach(() => {
  api.create.mockReset().mockResolvedValue({ id: "t-9" });
  api.update.mockReset().mockResolvedValue({ id: "t-1" });
  forgetCreateDrafts();
});

describe("New task", () => {
  const open = (
    options: Partial<Parameters<typeof useNewTaskForm>[1]> = {},
  ) => {
    const onClose = vi.fn();
    const hook = renderHook(() =>
      useNewTaskForm(kit(), { onClose, ...options }),
    );
    return { hook, onClose };
  };
  const filled = {
    ...taskFormDraftFrom(),
    title: "Wash the rags",
    assigneeIds: ["sam"],
  };

  it("refuses an unready draft under its row and sends nothing", async () => {
    const { hook, onClose } = open();
    await act(async () => hook.result.current.onAction());
    expect(hook.result.current.problem).not.toBeNull();
    expect(api.create).not.toHaveBeenCalled();
    act(() => hook.result.current.update(filled));
    expect(hook.result.current.problem).toBeNull();
    await act(async () => hook.result.current.onAction());
    expect(api.create).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("sends the draft handed to the press, over the one on screen", async () => {
    const { hook } = open();
    act(() => hook.result.current.update(filled));
    await act(async () =>
      hook.result.current.onAction({ ...filled, steps: ["Buy soap"] }),
    );
    expect(JSON.stringify(api.create.mock.calls[0])).toContain("Buy soap");
  });

  it("puts one person's task in the composer instead of giving it", async () => {
    const stage = vi.fn();
    const post = vi.fn();
    const { hook, onClose } = open({
      chat: { channelId: "c-1", post, stage },
    });
    act(() => hook.result.current.update(filled));
    await act(async () => hook.result.current.onAction());
    expect(stage).toHaveBeenCalledOnce();
    expect(stage.mock.calls[0]![0].draft.title).toBe("Wash the rags");
    expect(post).not.toHaveBeenCalled();
    expect(api.create).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("puts the step still being typed on the card and back in a refused draft (#8774)", async () => {
    const typed = { ...filled, steps: ["Buy soap"] };
    const stage = vi.fn();
    const chat = { channelId: "c-1", post: vi.fn(), stage };
    const { hook } = open({ chat });
    act(() => hook.result.current.update(filled));
    await act(async () => hook.result.current.onAction(typed));
    expect(stage.mock.calls[0]![0].draft.steps).toEqual(["Buy soap"]);

    api.create.mockRejectedValue(new TypeError("Failed to fetch"));
    const first = open();
    act(() => first.hook.result.current.update(filled));
    await act(async () => first.hook.result.current.onAction(typed));
    expect(first.hook.result.current.failure).not.toBeNull();
    first.hook.unmount();
    expect(open().hook.result.current.draft.steps).toEqual(["Buy soap"]);
  });

  it("takes the waiting card out once its task is given to several at once", async () => {
    const stage = vi.fn();
    const { hook } = open({
      chat: { channelId: "c-1", post: vi.fn(), stage, editing: filled },
    });
    act(() =>
      hook.result.current.update({ ...filled, assigneeIds: ["sam", "alex"] }),
    );
    await act(async () => hook.result.current.onAction());
    expect(api.create).toHaveBeenCalledOnce();
    expect(stage.mock.calls).toEqual([[null]]);
  });

  it("drops an Edit task's changes when it is closed", () => {
    const chat = { channelId: "c-1", post: vi.fn(), editing: filled };
    const { hook, onClose } = open({ chat });
    act(() => hook.result.current.update({ ...filled, title: "Changed" }));
    act(() => hook.result.current.onClose());
    expect(onClose).toHaveBeenCalledOnce();
    hook.unmount();
    expect(open({ chat }).hook.result.current.draft.title).toBe(filled.title);
  });

  it("says why the conversation refuses a card before why writes are paused", () => {
    const refused = { refused: "You can't post here", loading: false };
    const hook = renderHook(() =>
      useNewTaskForm(kit("Paused"), {
        chat: { channelId: "c-1", post: vi.fn(), hold: refused },
        onClose: vi.fn(),
      }),
    );
    expect(hook.result.current.hold).toBe("You can't post here");
  });
});

describe("Duplicate", () => {
  const row = toTaskRow({
    id: "t-1",
    title: "Wash the rags",
    status: "TODO",
    stored_status: "TODO",
    group_id: "g-1",
    assignee_id: "sam",
  })!;
  const page = (peopleReading: boolean) => ({
    status: "ready",
    task: row,
    peopleReading,
    people: peopleReading
      ? null
      : { rows: [{ userId: "sam" }, { userId: "alex" }] },
  });

  it("waits for the group's people and the From choices, then opens on them all", () => {
    reads.page.mockReturnValue(page(true));
    reads.who.mockReturnValue({ sets: "ready", followers: [] });
    const hook = renderHook(() => useTaskDuplicate("t-1"));
    expect(hook.result.current.duplicate).toBeNull();

    reads.page.mockReturnValue(page(false));
    reads.who.mockReturnValue({ sets: "loading", followers: [] });
    hook.rerender();
    expect(hook.result.current.duplicate).toBeNull();

    reads.who.mockReturnValue({ sets: "ready", followers: [] });
    hook.rerender();
    expect(hook.result.current.duplicate?.seed.assigneeIds).toEqual([
      "sam",
      "alex",
    ]);
  });
});

describe("a suggestion's form", () => {
  it("stays open with the reason when the accept is refused", async () => {
    const accept = vi.fn().mockRejectedValueOnce(new Error("offline"));
    const onCreated = vi.fn();
    const seed = {
      title: "Wash the rags",
      assigneeIds: ["sam"],
      due: null,
      dueAt: null,
    } as Parameters<typeof useSuggestionTaskForm>[1]["seed"];
    const hook = renderHook(() =>
      useSuggestionTaskForm(kit(), {
        seed,
        accept,
        onClose: vi.fn(),
        onCreated,
      }),
    );
    await act(async () => hook.result.current.onAction());
    expect(accept).toHaveBeenCalledOnce();
    expect(onCreated).not.toHaveBeenCalled();
    expect(hook.result.current.failure).not.toBeNull();
    expect(hook.result.current.pending).toBe(false);

    accept.mockResolvedValue({});
    await act(async () => hook.result.current.onAction());
    expect(onCreated).toHaveBeenCalledOnce();
  });

  it("leaves the window alone once it has gone, however the accept ends", async () => {
    let answer: () => void = () => undefined;
    const accept = vi.fn(
      () => new Promise<void>((resolve) => (answer = resolve)),
    );
    const onCreated = vi.fn();
    const hook = renderHook(() =>
      useSuggestionTaskForm(kit(), {
        seed: {
          title: "Wash the rags",
          description: null,
          assigneeIds: ["sam"],
          due: "2099-12-06",
        },
        accept,
        onClose: vi.fn(),
        onCreated,
      }),
    );
    act(() => hook.result.current.onAction());
    hook.unmount();
    await act(async () => answer());
    expect(accept).toHaveBeenCalledOnce();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("keeps what was typed where the seed says so, until it is made or discarded", async () => {
    const accept = vi.fn().mockResolvedValue({});
    const open = (keptAs?: string) =>
      renderHook(() =>
        useSuggestionTaskForm(kit(), {
          seed: {
            title: "Wash the rags",
            description: null,
            assigneeIds: ["sam"],
            due: "2099-12-06",
            keptAs,
          },
          mode: "ask",
          accept,
          onClose: vi.fn(),
          onCreated: vi.fn(),
        }),
      );
    const type = (hook: ReturnType<typeof open>, title: string) =>
      act(() =>
        hook.result.current.update({ ...hook.result.current.draft, title }),
      );
    const first = open("ask:s-1");
    type(first, "Wash the van");
    // Left with nothing to ask about: it is there on the way back.
    expect(first.result.current).toMatchObject({
      changed: false,
      restored: false,
    });
    first.unmount();
    const again = open("ask:s-1");
    expect(again.result.current).toMatchObject({
      restored: true,
      draft: { title: "Wash the van" },
    });
    act(() => again.result.current.onDiscard());
    expect(again.result.current).toMatchObject({
      restored: false,
      draft: { title: "Wash the rags" },
    });
    again.unmount();

    const made = open("ask:s-1");
    expect(made.result.current.restored).toBe(false);
    type(made, "Wash the van");
    await act(async () => made.result.current.onAction());
    made.unmount();
    expect(open("ask:s-1").result.current.restored).toBe(false);

    // With nowhere to keep it, leaving loses it.
    const unkept = open();
    type(unkept, "Wash the van");
    unkept.unmount();
    expect(open().result.current.draft.title).toBe("Wash the rags");
  });

  it("keeps a meeting's, and still asks before its X throws it away", () => {
    const open = () =>
      renderHook(() =>
        useSuggestionTaskForm(kit(), {
          seed: {
            title: "Wash the rags",
            description: null,
            assigneeIds: ["sam"],
            due: "2099-12-06",
            keptAs: "suggestion:s-1",
          },
          accept: vi.fn(),
          onClose: vi.fn(),
          onCreated: vi.fn(),
        }),
      );
    const first = open();
    expect(first.result.current).toMatchObject({
      heading: "New task",
      changed: false,
    });
    act(() =>
      first.result.current.update({
        ...first.result.current.draft,
        title: "Wash the van",
      }),
    );
    expect(first.result.current.changed).toBe(true);
    first.unmount();
    expect(open().result.current.draft.title).toBe("Wash the van");
  });

  it("keeps Ask's task up for grabs in its role, or from its group", async () => {
    const accept = vi.fn().mockResolvedValue({});
    const send = async (seed: object) => {
      const hook = renderHook(() =>
        useSuggestionTaskForm(kit(), {
          seed: {
            title: "Wash the rags",
            description: null,
            assigneeIds: [],
            due: "2099-12-06",
            ...seed,
          },
          mode: "ask",
          accept,
          onClose: vi.fn(),
          onCreated: vi.fn(),
        }),
      );
      await act(async () => hook.result.current.onAction());
      return accept.mock.lastCall?.[0];
    };
    expect(
      await send({ audience: { kind: "role", id: "cab" }, upForGrabs: true }),
    ).toMatchObject({
      audience: "someone",
      audience_role_id: "cab",
      followed_by: null,
    });
    expect(
      await send({ assigneeIds: ["sam"], followedBy: "role:cab" }),
    ).toMatchObject({ assignee_id: "sam", followed_by: "role:cab" });
  });
});

describe("Edit", () => {
  const open = (extra: Record<string, unknown> = {}) => {
    const task = toTaskRow({
      id: "t-1",
      title: "Wash the rags",
      status: "TODO",
      stored_status: "TODO",
      due_date: "2099-12-06",
      assignee_id: "sam",
      ...extra,
    })!;
    const onClose = vi.fn();
    const hook = renderHook(() => useEditTaskForm(kit(), { task, onClose }));
    return { hook, onClose };
  };
  const rename = (hook: ReturnType<typeof open>["hook"]) =>
    act(() => {
      const { form } = hook.result.current;
      form.update({ ...form.draft, title: "Wash the towels" });
    });

  it("closes without a write when nothing changed", async () => {
    const { hook, onClose } = open();
    await act(async () => hook.result.current.form.onAction());
    expect(api.update).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("asks This task or All upcoming on a repeating task, and sends the answer", async () => {
    const { hook } = open({
      series: {
        id: "s-1",
        recurrence_rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=SU;TZID=UTC",
        next_due_date: "2099-12-13",
        ended: false,
      },
    });
    rename(hook);
    await act(async () => hook.result.current.form.onAction());
    expect(hook.result.current.question.open).toBe(true);
    expect(api.update).not.toHaveBeenCalled();
    act(() => hook.result.current.question.onCancel());
    expect(hook.result.current.question.open).toBe(false);

    await act(async () => hook.result.current.form.onAction());
    await act(async () => hook.result.current.question.onPick("series"));
    expect(JSON.stringify(api.update.mock.calls[0])).toContain("series");
  });

  it("puts a step still being typed back when the save is refused (#8774)", async () => {
    api.update.mockRejectedValue(new TypeError("Failed to fetch"));
    const { hook } = open();
    rename(hook);
    const { draft } = hook.result.current.form;
    await act(async () =>
      hook.result.current.form.onAction({ ...draft, steps: ["Buy soap"] }),
    );
    hook.unmount();
    expect(open().hook.result.current.form.draft.steps).toEqual(["Buy soap"]);
  });
});

it("adds a typed step, never a blank one or one past the limit", () => {
  expect(withTypedStep(["a"], " b ")).toEqual(["a", "b"]);
  expect(withTypedStep(["a"], "  ")).toBeNull();
  const full = Array.from({ length: TASK_SUBTASKS_MAX }, (_, i) => `${i}`);
  expect(withTypedStep(full, "b")).toBeNull();
});
