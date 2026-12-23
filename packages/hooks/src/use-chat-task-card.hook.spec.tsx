/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CHAT_CARD_WORDS } from "@repo/validation";
import type { TaskPayload } from "@repo/chat-core/cards";
import { useChatTaskCard } from "./use-chat-task-card";

/**
 * The task card's rules, shared by web's card and the phone's, whose own
 * specs draw it. These hold what a drawn card doesn't show apart: whose
 * failure it was, what greys the buttons, and the live due line.
 */
const api = vi.hoisted(() => ({
  task: undefined as Record<string, unknown> | undefined,
  permissions: [] as string[],
  moving: false,
  confirming: false,
  move: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock("./use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-tasks")>()),
  useTask: (id: string) => ({ data: id ? api.task : undefined }),
  useUpdateTaskStatus: () => ({ mutate: api.move, isPending: api.moving }),
  useConfirmTask: () => ({ mutate: api.confirm, isPending: api.confirming }),
}));
vi.mock("./use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-user")>()),
  useMyPermissions: () => ({ data: { permissions: api.permissions } }),
}));
vi.mock("./use-chapters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-chapters")>()),
  useCurrentChapter: () => ({ data: {} }),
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
  assignee_id: "u1",
  due_date: "2026-12-12",
  proof_kind: "none",
  completed_at: null,
  confirmed_at: null,
  point_reward: null,
  subtasks: [],
  ...over,
});
const onFailed = vi.fn();
const card = (viewerId = "u1") =>
  renderHook(() =>
    useChatTaskCard({
      payload,
      confirmed: true,
      viewerId,
      nameOf: (id) => `name of ${id}`,
      hold: { hold: null, loading: false },
      onFailed,
    }),
  ).result.current;

beforeEach(() => {
  vi.clearAllMocks();
  api.task = live();
  api.permissions = [];
  api.moving = false;
  api.confirming = false;
});

describe("a step that failed", () => {
  it("says a move of its status under its own words", () => {
    card().start?.();
    api.move.mock.calls[0]![1].onError(new Error("boom"));
    expect(onFailed).toHaveBeenCalledWith(
      expect.stringContaining(CHAT_CARD_WORDS.startFailed),
      "status",
    );
  });

  it("says a Mark done under its own words", () => {
    api.task = live({ status: "IN_PROGRESS" });
    card().complete?.();
    expect(api.move.mock.calls[0]![0].body).toEqual({ status: "COMPLETED" });
    api.move.mock.calls[0]![1].onError(new Error("boom"));
    expect(onFailed).toHaveBeenCalledWith(
      expect.stringContaining(CHAT_CARD_WORDS.doneFailed),
      "status",
    );
  });

  it("says an officer's confirm apart from a move", () => {
    api.permissions = ["tasks:manage"];
    api.task = live({
      status: "COMPLETED",
      point_reward: 5,
      completed_at: "2026-12-09T00:00Z",
    });
    card("u2").confirm?.();
    api.confirm.mock.calls[0]![1].onError(new Error("boom"));
    expect(onFailed).toHaveBeenCalledWith(
      expect.stringContaining(CHAT_CARD_WORDS.confirmFailed),
      "confirm",
    );
  });
});

describe("the buttons", () => {
  it("follow whose task it is now, not whose it was when posted", () => {
    api.permissions = ["tasks:manage"];
    expect(card().start).not.toBeNull();
    api.task = live({ assignee_id: "u2" });
    expect(card().start).toBeNull();
    expect(card("u2").start).not.toBeNull();
  });

  it("wait while a move or a confirm is on its way", () => {
    expect(card().pending).toBe(false);
    api.moving = true;
    expect(card().pending).toBe(true);
    api.moving = false;
    api.confirming = true;
    expect(card().pending).toBe(true);
  });
});

describe("the due line", () => {
  it("is the task's own date once it can be read, else the posted one", () => {
    const posted = card("u2").due;
    expect(posted).toMatchObject({ overdue: false });
    api.task = live({ due_date: "2026-12-08" });
    expect(card().due).toMatchObject({ overdue: true });
    expect(card().due?.text).not.toBe(posted?.text);
  });

  it("stops calling a finished task overdue", () => {
    api.task = live({
      due_date: "2026-12-08",
      status: "COMPLETED",
      completed_at: "2026-12-09T00:00:00Z",
    });
    expect(card().due?.overdue ?? false).toBe(false);
  });
});
