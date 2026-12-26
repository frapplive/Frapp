/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CHAT_CARD_WORDS } from "@repo/validation";
import type { TaskPayload } from "@repo/chat-core/cards";
import { TASK_VIEW_WORDS } from "./calendar-task-view";
import { useChatTaskCard } from "./use-chat-task-card";

/**
 * The task card's rules, shared by web's card and the phone's, whose own
 * specs draw it.
 */
const api = vi.hoisted(() => ({
  task: undefined as Record<string, unknown> | undefined,
  permissions: [] as string[],
  confirming: false,
  modules: {} as Record<string, boolean>,
  move: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock("./use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-tasks")>()),
  useTask: (id: string) => ({ data: id ? api.task : undefined }),
  useUpdateTaskStatus: () => ({ mutateAsync: api.move, isPending: false }),
  useConfirmTask: () => ({ mutate: api.confirm, isPending: api.confirming }),
}));
vi.mock("./use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-user")>()),
  useMyPermissions: () => ({ data: { permissions: api.permissions } }),
}));
vi.mock("./use-chapters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-chapters")>()),
  useCurrentChapter: () => ({ data: { enabled_modules: api.modules } }),
}));
vi.mock("./use-now", () => ({
  useNow: () => new Date(2026, 11, 10, 12).getTime(),
}));

const payload: TaskPayload = {
  task_id: "t1",
  title: "Bring the banner",
  assigner_user_id: "u9",
  assigner_name: "Lee Park",
  assignee_user_id: "u1",
  assignee_name: "Sam Lee",
  due_date: "2026-12-12",
  status: "TODO",
  point_reward: null,
  created_at: "2026-12-01T00:00:00Z",
};
const live = (over: Record<string, unknown> = {}) => ({
  id: "t1",
  title: "Bring the banner",
  status: "TODO",
  stored_status: over.stored_status ?? over.status ?? "TODO",
  assignee_id: "u1",
  due_date: "2026-12-12",
  proof_kind: "none",
  completed_at: null,
  confirmed_at: null,
  point_reward: null,
  subtasks: [],
  ...over,
});
const notify = vi.fn();
const draw = (
  viewerId = "u1",
  { hold = null as string | null, confirmed = true, loading = false } = {},
) =>
  renderHook(() =>
    useChatTaskCard({
      payload,
      confirmed,
      viewerId,
      nameOf: (id) => `name of ${id}`,
      hold: { hold, loading },
      notify,
    }),
  ).result;
const card = (...given: Parameters<typeof draw>) => draw(...given).current;
const boxOf = ({ lead }: ReturnType<typeof card>) =>
  lead.kind === "box" ? lead.box : null;

beforeEach(() => {
  vi.clearAllMocks();
  api.move.mockResolvedValue(undefined);
  api.task = live();
  api.permissions = [];
  api.confirming = false;
  api.modules = {};
});

describe("one's own", () => {
  it("is ticked from the chat, both steps the server takes, with Undo", async () => {
    const result = draw();
    await act(async () => boxOf(result.current)!.onPress());
    expect(api.move.mock.calls.map(([{ body }]) => body)).toEqual([
      { status: "IN_PROGRESS" },
      { status: "COMPLETED" },
    ]);
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        line: TASK_VIEW_WORDS.markedDone,
        action: expect.anything(),
      }),
    );
    // Ticked from the press, whatever the task last read as.
    expect(result.current.lead).toMatchObject({ kind: "box", done: true });
  });

  it("says why a tick failed, and is open again", async () => {
    api.move.mockRejectedValue(new Error("boom"));
    const result = draw();
    await act(async () => boxOf(result.current)!.onPress());
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ failed: true }),
    );
    expect(result.current.lead).toMatchObject({ done: false });
  });

  it("is ticked on its page when it asks for more than a press", () => {
    for (const over of [
      { proof_kind: "photo" },
      { status: "IN_PROGRESS", sent_back_at: "2026-12-09T00:00:00Z" },
    ]) {
      api.task = live(over);
      expect(card().lead).toEqual({ kind: "box", done: false, box: null });
      expect(card().opens).toBe(true);
    }
  });

  it("can be taken back until an officer has confirmed it", () => {
    const at = "2026-12-09T00:00:00Z";
    const done = { status: "COMPLETED", completed_at: at, point_reward: 5 };
    api.task = live(done);
    boxOf(card())!.onPress();
    expect(api.move).toHaveBeenCalledWith({
      id: "t1",
      body: { status: "IN_PROGRESS" },
    });
    api.task = live({ ...done, points_awarded: true, confirmed_at: at });
    expect(card().lead).toEqual({ kind: "box", done: true, box: null });
  });

  it("waits for the message and the chapter, and says what else is in the way", () => {
    expect(boxOf(card("u1", { confirmed: false }))!.held).toBe(true);
    expect(boxOf(card("u1", { loading: true }))!.held).toBe(true);
    boxOf(card("u1", { hold: "No connection" }))!.onPress();
    expect(notify).toHaveBeenCalledWith({ line: "No connection" });
    expect(api.move).not.toHaveBeenCalled();
  });

  it("follows whose it is now, not whose it was when posted", () => {
    api.permissions = ["tasks:manage"];
    api.task = live({ assignee_id: "u2" });
    expect(card().lead).toEqual({
      kind: "face",
      userId: "u2",
      name: "name of u2",
    });
    expect(card("u2").lead).toMatchObject({ kind: "box" });
  });
});

describe("somebody else's", () => {
  const handedIn = { status: "COMPLETED", point_reward: 5, assignee_id: "u1" };

  it("is only as it was posted, for whoever can't read it", () => {
    expect(card("u2")).toMatchObject({
      lead: { kind: "face", userId: "u1", name: "Sam Lee" },
      opens: false,
      confirm: null,
    });
  });

  it("opens nothing and has no box until it is read, or once it can't be", () => {
    // Given to somebody else since, or deleted: the read is refused.
    api.task = undefined;
    expect(card("u1")).toMatchObject({
      lead: { kind: "face", userId: "u1", name: "Sam Lee" },
      opens: false,
    });
    api.permissions = ["tasks:manage"];
    expect(card("u2")).toMatchObject({ opens: false, confirm: null });
  });

  it("offers nothing while the chapter has Tasks off", () => {
    api.task = live();
    api.modules = { tasks: false };
    api.permissions = ["tasks:manage"];
    expect(card("u1")).toMatchObject({
      lead: { kind: "box", done: false, box: null },
      opens: false,
      confirm: null,
    });
    api.task = live({ status: "COMPLETED" });
    expect(card("u2")).toMatchObject({ opens: false, confirm: null });
  });

  it("is an officer's to confirm, who is told when that fails", () => {
    api.permissions = ["tasks:manage"];
    api.task = live(handedIn);
    card("u2").confirm!.onPress();
    api.confirm.mock.calls[0]![1].onError(new Error("boom"));
    expect(notify).toHaveBeenCalledWith({
      failed: true,
      line: expect.stringContaining(CHAT_CARD_WORDS.confirmFailed),
    });
    api.confirming = true;
    expect(card("u2").confirm).toMatchObject({ pending: true });
  });
});

describe("the line", () => {
  it("is the task's own day once it can be read, else the posted one", () => {
    const posted = card("u2");
    expect(posted.late).toBe(false);
    api.task = live({ due_date: "2026-12-08" });
    expect(card().late).toBe(true);
    expect(card().line).not.toBe(posted.line);
  });

  it("says how it stands, not its day, once it is done", () => {
    api.task = live({
      due_date: "2026-12-08",
      status: "COMPLETED",
      point_reward: 5,
    });
    expect(card()).toMatchObject({
      line: "Waiting on an officer · 5 points",
      late: false,
    });
  });
});
