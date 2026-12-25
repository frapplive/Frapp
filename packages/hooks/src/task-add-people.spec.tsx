import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WhoChoice } from "./event-who-choices";
import type { TaskPage } from "./use-task-page";

const state = vi.hoisted(() => ({
  add: vi.fn(),
  pending: false,
  loading: false,
  active: ["alex", "drew", "kai", "sam"],
}));
vi.mock("./use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-tasks")>()),
  useAddToTaskGroup: () => ({
    mutateAsync: state.add,
    isPending: state.pending,
  }),
}));
vi.mock("./task-who-finder", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./task-who-finder")>()),
  useTaskWhoChoices: () => ({
    loading: state.loading,
    directory: { people: state.active.map((userId) => ({ userId })) },
    choices: state.active.map((id) => person(id)),
  }),
}));

import {
  TASK_ADD_PEOPLE_WORDS,
  addPeopleLines,
  useTaskAddPeople,
} from "./task-add-people";

function person(id: string): WhoChoice {
  return { kind: "person", id, name: id, section: "People" };
}

type Ready = Extract<TaskPage, { status: "ready" }>;

function page(
  onTask: string[],
  over: { canManage?: boolean; group?: boolean } = {},
) {
  return {
    status: "ready",
    canManage: over.canManage ?? true,
    task: { id: "t-1", groupId: over.group === false ? null : "g-1" },
    people: onTask.length
      ? { rows: onTask.map((userId) => ({ userId })), count: "" }
      : null,
  } as unknown as Ready;
}

function open(ready: Ready, hold: string | null = null) {
  const say = vi.fn();
  const view = renderHook(({ now }) => useTaskAddPeople(now, { hold, say }), {
    initialProps: { now: ready },
  });
  return { ...view, say };
}

beforeEach(() => {
  state.add.mockReset();
  state.pending = false;
  state.loading = false;
  state.active = ["alex", "drew", "kai", "sam"];
});

describe("Add people on a group task (#8303)", () => {
  it("lists who can be added first, then who has it under On this task", () => {
    const lines = addPeopleLines(
      [
        { kind: "role", id: "r", name: "Exec" },
        person("alex"),
        person("drew"),
        person("sam"),
      ],
      new Set(["alex", "sam"]),
    );
    expect(lines.map((line) => [line.id, line.section])).toEqual([
      ["drew", undefined],
      ["alex", "On this task"],
      ["sam", "On this task"],
    ]);
  });

  it("is an officer's, on a group task somebody isn't on", () => {
    expect(open(page(["alex"])).result.current.offered).toBe(true);
    expect(
      open(page(["alex"], { canManage: false })).result.current.offered,
    ).toBe(false);
    expect(open(page(["alex"], { group: false })).result.current.offered).toBe(
      false,
    );
    expect(open(page(state.active)).result.current.offered).toBe(false);
  });

  it("counts the new picks, sends them together and says how many", async () => {
    state.add.mockResolvedValue({ added: ["drew", "kai"] });
    const { result, say } = open(page(["alex", "sam"]));
    expect(result.current.submit.label).toBe("Add");
    expect(result.current.submit.unmet).toBe(TASK_ADD_PEOPLE_WORDS.unmet);
    // Someone on it already is ticked and can't be changed.
    act(() => result.current.toggle(person("alex"), false));
    expect(result.current.picked(person("alex"))).toBe(true);
    expect(result.current.held(person("alex"))).toBe(true);
    act(() => result.current.toggle(person("drew"), true));
    act(() => result.current.toggle(person("kai"), true));
    expect(result.current.submit.label).toBe("Add 2");
    expect(result.current.submit.unmet).toBeNull();
    let went: boolean | undefined;
    await act(async () => {
      went = await result.current.submit.onPress();
    });
    expect(went).toBe(true);
    expect(state.add).toHaveBeenCalledWith({
      id: "t-1",
      assigneeIds: ["drew", "kai"],
    });
    expect(say).toHaveBeenCalledWith("Added 2 people to this task");
    expect(result.current.submit.label).toBe("Add");
  });

  it("keeps the picks when it didn't save, and drops the problem on the next pick", async () => {
    state.add.mockRejectedValue(new Error("offline"));
    const { result, say } = open(page(["alex"]));
    act(() => result.current.toggle(person("drew"), true));
    let went: boolean | undefined;
    await act(async () => {
      went = await result.current.submit.onPress();
    });
    expect(went).toBe(false);
    expect(say).not.toHaveBeenCalled();
    expect(result.current.failure?.line).toContain(
      TASK_ADD_PEOPLE_WORDS.failed,
    );
    expect(result.current.submit.label).toBe("Add 1");
    act(() => result.current.toggle(person("kai"), true));
    expect(result.current.failure).toBeNull();
  });

  it("drops the picks when it closes without Add", () => {
    const { result } = open(page(["alex"]));
    act(() => result.current.toggle(person("drew"), true));
    act(() => result.current.dismiss());
    expect(result.current.picked(person("drew"))).toBe(false);
  });

  it("neither counts nor sends a pick given the task meanwhile", () => {
    const { result, rerender } = open(page(["alex"]));
    act(() => result.current.toggle(person("drew"), true));
    act(() => result.current.toggle(person("kai"), true));
    rerender({ now: page(["alex", "drew"]) });
    expect(result.current.submit.label).toBe("Add 1");
  });

  it("is greyed with the reason while the chapter can't write", () => {
    const { result } = open(page(["alex"]), "You're offline");
    act(() => result.current.toggle(person("drew"), true));
    expect(result.current.submit.unmet).toBe("You're offline");
  });

  it("says each count in words", () => {
    expect(TASK_ADD_PEOPLE_WORDS.added(1)).toBe("Added 1 person to this task");
    expect(TASK_ADD_PEOPLE_WORDS.added(0)).toBe(
      "They were already on this task",
    );
  });

  it("leaves out a pick who has left the chapter, so the rest still go", async () => {
    state.add.mockResolvedValue({ added: ["kai"] });
    const ready = page(["alex"]);
    const { result, rerender } = open(ready);
    act(() => result.current.toggle(person("drew"), true));
    act(() => result.current.toggle(person("kai"), true));
    state.active = ["alex", "kai", "sam"];
    rerender({ now: ready });
    expect(result.current.submit.label).toBe("Add 1");
    await act(async () => {
      await result.current.submit.onPress();
    });
    expect(state.add).toHaveBeenCalledWith({ id: "t-1", assigneeIds: ["kai"] });
  });

  it("says it failed when the finder closed first, and Try again sends the same people", async () => {
    let fail = () => {};
    state.add.mockReturnValueOnce(
      new Promise((_, reject) => {
        fail = () => reject(new TypeError("Failed to fetch"));
      }),
    );
    const { result, say } = open(page(["alex"]));
    act(() => result.current.toggle(person("drew"), true));
    let sent: Promise<boolean> | undefined;
    act(() => {
      sent = result.current.submit.onPress();
    });
    act(() => result.current.dismiss());
    await act(async () => {
      fail();
      await sent;
    });
    expect(say).not.toHaveBeenCalled();
    expect(result.current.failure).toEqual({
      line: expect.stringContaining(TASK_ADD_PEOPLE_WORDS.failed),
      retry: true,
    });
    // The next opening is clean, and what failed is still to be sent.
    expect(result.current.submit.label).toBe("Add");
    state.add.mockResolvedValueOnce({ added: ["drew"] });
    await act(async () => result.current.tryAgain());
    expect(state.add).toHaveBeenLastCalledWith({
      id: "t-1",
      assigneeIds: ["drew"],
    });
    expect(say).toHaveBeenCalledWith("Added 1 person to this task");
    expect(result.current.failure).toBeNull();
  });
});
