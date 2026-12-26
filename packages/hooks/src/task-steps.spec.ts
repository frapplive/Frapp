import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TASK_FORM_LABELS } from "@repo/chat-core/task-form";
import { TASK_SUBTASKS_MAX } from "@repo/validation";
import { useTaskSteps, useStepsToWrite } from "./task-steps";
import type { TaskFormModel } from "./use-task-form";
import type { TaskPageSteps } from "./use-task-page";

const api = vi.hoisted(() => ({
  tick: vi.fn(),
  add: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("./use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-tasks")>()),
  useAddSubtask: () => ({ mutate: api.add }),
  useSetSubtaskDone: () => ({ mutate: api.tick }),
  useRemoveStepWithUndo: () => ({ remove: api.remove, pending: false }),
}));
beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
});

describe("a task's steps on its page", () => {
  const row = { id: "s-1", title: "Rinse the bins", done: false };
  const open = (
    given: Partial<TaskPageSteps> = {},
    hold: string | null = null,
  ) => {
    const notify = vi.fn();
    const steps = {
      rows: [row],
      canTick: true,
      canEdit: true,
      full: false,
      ...given,
    };
    const { result } = renderHook(() =>
      useTaskSteps("t-1", steps, { hold, notify }),
    );
    return { result, notify };
  };

  it("ticks one, and takes one back", () => {
    const { result } = open();
    result.current.onTick!(result.current.steps[0]!);
    result.current.onTick!({ ...result.current.steps[0]!, done: true });
    expect(api.tick.mock.calls.map(([sent]) => sent)).toEqual([
      { taskId: "t-1", subtaskId: "s-1", done: true },
      { taskId: "t-1", subtaskId: "s-1", done: false },
    ]);
  });

  it("adds a trimmed step, empties its line, and ignores a blank one", () => {
    const { result } = open();
    act(() => result.current.add!.onType("  "));
    act(() => result.current.add!.onAdd());
    expect(api.add).not.toHaveBeenCalled();
    act(() => result.current.add!.onType(" Buy soap "));
    act(() => result.current.add!.onAdd());
    expect(api.add.mock.calls[0]![0]).toEqual({
      taskId: "t-1",
      title: "Buy soap",
    });
    expect(result.current.add!.typed).toBe("");
  });

  it("has no line to add one once they are full, and holds them for whoever can't tick", () => {
    expect(open({ full: true }).result.current.add).toBeUndefined();
    const { held, add, onRemove } = open({ canTick: false, canEdit: false })
      .result.current;
    expect([held, add, onRemove]).toEqual([true, undefined, undefined]);
  });

  it("says why nothing changes while the chapter can't change anything", () => {
    const { result, notify } = open({}, "Paused");
    expect(result.current.held).toBe(false);
    result.current.onTick!(result.current.steps[0]!);
    expect(notify).toHaveBeenCalledWith({ line: "Paused" });
    expect(api.tick).not.toHaveBeenCalled();
    expect(result.current.add).toBeUndefined();
    expect(result.current.onRemove).toBeUndefined();
  });
});

describe("a new task's steps", () => {
  const onAction = vi.fn();
  const open = (steps: string[], shown = true) =>
    renderHook(() => {
      const [draft, update] = useState({ steps } as TaskFormModel["draft"]);
      return {
        draft,
        ...useStepsToWrite({ draft, update, onAction }, shown),
      };
    }).result;
  beforeEach(() => onAction.mockReset());

  it("adds the one typed, on Enter or on leaving its line, and takes one off", () => {
    const form = open([]);
    expect(form.current.steps!.add!.placeholder).toBe(TASK_FORM_LABELS.addStep);
    act(() => form.current.steps!.add!.onType("Load the van"));
    act(() => form.current.steps!.add!.onAdd());
    act(() => form.current.steps!.add!.onType("Sweep"));
    act(() => form.current.steps!.add!.onBlur!());
    act(() => form.current.steps!.add!.onBlur!());
    expect(form.current.draft.steps).toEqual(["Load the van", "Sweep"]);
    act(() => form.current.steps!.onRemove!(form.current.steps!.steps[0]!));
    expect(form.current.draft.steps).toEqual(["Sweep"]);
  });

  it("sends the step still being typed with the form", () => {
    const form = open(["Sweep"]);
    act(() => form.current.act());
    expect(onAction).toHaveBeenLastCalledWith(undefined);
    act(() => form.current.steps!.add!.onType("Load the van"));
    act(() => form.current.act());
    expect(onAction).toHaveBeenLastCalledWith({
      steps: ["Sweep", "Load the van"],
    });
  });

  it("has no line to add one once they are full, and none on a form without steps", () => {
    const full = Array.from({ length: TASK_SUBTASKS_MAX }, (_, i) => `${i}`);
    expect(open(full).current.steps!.add).toBeUndefined();
    expect(open([], false).current.steps).toBeNull();
  });
});
