import { describe, expect, it, vi } from "vitest";
import {
  TASK_FORM_LABELS,
  TASK_FORM_WORDS,
  taskFormDraftFrom,
  taskFormDraftOfSeed,
  type OpenTaskFormBody,
  type TaskFormBody,
  type TaskFormDraft,
} from "@repo/chat-core/task-form";
import { CREATE_CARD_WORDS, taskFirstDue } from "@repo/validation";
import { failureLine } from "./error-copy";
import { TASK_PAGE_WORDS } from "./use-task-page";
import { POSTING_PAGE_WORDS } from "./posting-page";
import {
  checkSeededTaskForm,
  createTaskFromForm,
  postOpenTaskFromForm,
  savePostingEdit,
  saveTaskEdit,
  submitSeededTaskForm,
  taskFormFirstDue,
  taskFormNewStep,
  taskFormStages,
} from "./task-form-submit";

const NOW = new Date("2030-06-01T12:00:00.000Z");

function draftOf(overrides: Partial<TaskFormDraft> = {}): TaskFormDraft {
  return {
    ...taskFormDraftFrom({
      title: "Sweep the porch",
      assigneeIds: ["u2"],
      due: "2030-06-10",
    }),
    ...overrides,
  };
}

describe("taskFormStages", () => {
  it("is true for a refused draft and for one person", () => {
    expect(taskFormStages(draftOf({ title: "" }), NOW)).toBe(true);
    expect(taskFormStages(draftOf({ assigneeIds: ["u2"] }), NOW)).toBe(true);
    // Up for grabs is forced off inside a conversation.
    expect(
      taskFormStages(draftOf({ assigneeIds: ["u2"], upForGrabs: true }), NOW),
    ).toBe(true);
  });

  it("is false for several people and for a set", () => {
    expect(taskFormStages(draftOf({ assigneeIds: ["u2", "u3"] }), NOW)).toBe(
      false,
    );
    expect(
      taskFormStages(
        draftOf({
          assigneeIds: [],
          audience: { kind: "role", id: "r-treas" },
        }),
        NOW,
      ),
    ).toBe(false);
  });
});

describe("taskFormNewStep", () => {
  it("returns refused when the draft fails checks", () => {
    expect(
      taskFormNewStep(draftOf({ title: "" }), {
        inChat: false,
        canStage: false,
        now: NOW,
      }),
    ).toEqual({
      kind: "refused",
      problem: { field: "title", text: TASK_FORM_WORDS.needsTitle },
    });
  });

  it("routes up-for-grabs outside chat to open-tasks", () => {
    const step = taskFormNewStep(
      draftOf({ upForGrabs: true, assigneeIds: ["u2"] }),
      { inChat: false, canStage: false, now: NOW },
    );
    expect(step).toEqual({
      kind: "open",
      body: {
        title: "Sweep the porch",
        due_date: "2030-06-10",
        user_ids: ["u2"],
      },
    });
  });

  it("turns upForGrabs off in chat before checking", () => {
    // Up for grabs without a due day would be refused outside chat; inside
    // chat it is forced off and stages for one person.
    const step = taskFormNewStep(
      draftOf({ upForGrabs: true, due: null, assigneeIds: ["u2"] }),
      { inChat: true, canStage: true, now: NOW },
    );
    expect(step).toEqual({
      kind: "stage",
      input: { title: "Sweep the porch", assignee_id: "u2" },
    });
  });

  it("returns stage in chat when canStage is true for one person", () => {
    const step = taskFormNewStep(draftOf({ assigneeIds: ["u2"], due: null }), {
      inChat: true,
      canStage: true,
      now: NOW,
    });
    expect(step).toEqual({
      kind: "stage",
      input: { title: "Sweep the porch", assignee_id: "u2" },
    });
  });

  it("returns post in chat when canStage is false for one person", () => {
    const step = taskFormNewStep(draftOf({ assigneeIds: ["u2"], due: null }), {
      inChat: true,
      canStage: false,
      now: NOW,
    });
    expect(step).toEqual({
      kind: "post",
      input: { title: "Sweep the porch", assignee_id: "u2" },
    });
  });

  it("returns create for several people in chat and any task outside chat", () => {
    expect(
      taskFormNewStep(draftOf({ assigneeIds: ["u2", "u3"], due: null }), {
        inChat: true,
        canStage: true,
        now: NOW,
      }),
    ).toEqual({
      kind: "create",
      body: { title: "Sweep the porch", assignee_ids: ["u2", "u3"] },
    });

    expect(
      taskFormNewStep(draftOf({ assigneeIds: ["u2"], due: null }), {
        inChat: false,
        canStage: false,
        now: NOW,
      }),
    ).toEqual({
      kind: "create",
      body: { title: "Sweep the porch", assignee_id: "u2" },
    });
  });
});

describe("postOpenTaskFromForm", () => {
  const open: OpenTaskFormBody = {
    title: "Sweep the porch",
    due_date: "2030-06-10",
  };

  it.each(["task-form", "task-form-screen"] as const)(
    "toasts posted with the %s track prefix on success",
    async (track) => {
      const create = vi.fn(async () => ({ id: "o1" }));
      const toast = vi.fn();
      const failure = await postOpenTaskFromForm(open, {
        create,
        toast,
        track,
      });
      expect(failure).toBeNull();
      expect(create).toHaveBeenCalledWith(open);
      expect(toast).toHaveBeenCalledWith({
        line: TASK_FORM_LABELS.posted("Sweep the porch"),
        track: `${track}: posted`,
      });
    },
  );

  it("returns the postFailed fallback line when create throws", async () => {
    const toast = vi.fn();
    const failure = await postOpenTaskFromForm(open, {
      create: async () => {
        throw new Error("boom");
      },
      toast,
      track: "task-form",
    });
    expect(failure?.line).toBe(CREATE_CARD_WORDS.postFailed);
    expect(toast).not.toHaveBeenCalled();
  });
});

describe("createTaskFromForm", () => {
  const onePerson: TaskFormBody = {
    title: "Sweep the porch",
    assignee_id: "u2",
  };
  const manyPeople: TaskFormBody = {
    title: "Sweep the porch",
    assignee_ids: ["u2", "u3"],
  };

  it.each(["task-form", "task-form-screen"] as const)(
    "toasts given with %s track prefix and runs madeInstead after success",
    async (track) => {
      const order: string[] = [];
      const create = vi.fn(async () => {
        order.push("create");
      });
      const madeInstead = vi.fn(() => {
        order.push("madeInstead");
      });
      const toast = vi.fn();
      const failure = await createTaskFromForm(onePerson, {
        create,
        inChat: false,
        madeInstead,
        toast,
        track,
      });
      expect(failure).toBeNull();
      expect(order).toEqual(["create", "madeInstead"]);
      expect(toast).toHaveBeenCalledWith({
        line: TASK_FORM_LABELS.given("Sweep the porch"),
        track: `${track}: given no card`,
      });
    },
  );

  it("uses givenNoCard only when inChat with assignee_ids", async () => {
    const toastChat = vi.fn();
    await createTaskFromForm(manyPeople, {
      create: async () => undefined,
      inChat: true,
      toast: toastChat,
      track: "task-form",
    });
    expect(toastChat).toHaveBeenCalledWith({
      line: TASK_FORM_LABELS.givenNoCard(2),
      track: "task-form: given no card",
    });

    const toastOutside = vi.fn();
    await createTaskFromForm(manyPeople, {
      create: async () => undefined,
      inChat: false,
      toast: toastOutside,
      track: "task-form-screen",
    });
    expect(toastOutside).toHaveBeenCalledWith({
      line: TASK_FORM_LABELS.given("Sweep the porch"),
      track: "task-form-screen: given no card",
    });
  });

  it("returns postFailed and skips madeInstead when create throws", async () => {
    const madeInstead = vi.fn();
    const toast = vi.fn();
    const failure = await createTaskFromForm(onePerson, {
      create: async () => {
        throw new Error("boom");
      },
      inChat: false,
      madeInstead,
      toast,
      track: "task-form",
    });
    expect(failure?.line).toBe(CREATE_CARD_WORDS.postFailed);
    expect(madeInstead).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });
});

describe("checkSeededTaskForm", () => {
  const start = taskFormDraftOfSeed({
    title: "Book the bus",
    description: null,
    assigneeIds: ["u2"],
    due: "2020-12-10",
  });

  it("returns a check problem when the draft is refused", () => {
    expect(checkSeededTaskForm({ ...start, title: "" }, start, NOW)).toEqual({
      ok: false,
      problem: { field: "title", text: TASK_FORM_WORDS.needsTitle },
    });
  });

  it("allows an older start day to stand", () => {
    expect(checkSeededTaskForm(start, start, NOW)).toEqual({
      ok: true,
      body: expect.objectContaining({
        title: "Book the bus",
        assignee_id: "u2",
        due_date: "2020-12-10",
      }),
    });
  });
});

describe("submitSeededTaskForm", () => {
  const start = taskFormDraftOfSeed({
    title: "Book the bus",
    description: null,
    assigneeIds: ["u2"],
    due: "2020-12-10",
  });
  const body: TaskFormBody = {
    title: "Book the bus",
    assignee_id: "u2",
    due_date: "2020-12-10",
  };

  it("returns refusal(error) when save throws", async () => {
    const toast = vi.fn();
    const refusal = vi.fn(() => "Already made");
    const err = { status: 409 };
    const result = await submitSeededTaskForm(body, start, {
      save: async () => {
        throw err;
      },
      refusal,
      toast,
      track: "task-form",
    });
    expect(refusal).toHaveBeenCalledWith(err);
    expect(result).toEqual({ line: "Already made", retry: false });
    expect(toast).not.toHaveBeenCalled();
  });

  it.each(["task-form", "task-form-screen"] as const)(
    "saves and toasts with %s: name on success",
    async (track) => {
      const save = vi.fn(async () => "Task created");
      const toast = vi.fn();
      const result = await submitSeededTaskForm(body, start, {
        save,
        refusal: () => "refused",
        toast,
        track,
      });
      expect(result).toBeNull();
      expect(save).toHaveBeenCalledWith(body, start);
      expect(toast).toHaveBeenCalledWith({
        line: "Task created",
        track: `${track}: name`,
      });
    },
  );
});

describe("saveTaskEdit", () => {
  const ONE = { id: "t1", groupId: null };
  const COPY = { id: "t1", groupId: "g1" };

  it("sends the body as is for instance scope and toasts saved with no track", async () => {
    const update = vi.fn(async () => undefined);
    const toast = vi.fn();
    const failure = await saveTaskEdit(ONE, { title: "Updated" }, "instance", {
      update,
      toast,
    });
    expect(failure).toBeNull();
    expect(update).toHaveBeenCalledWith({
      id: "t1",
      body: { title: "Updated" },
    });
    expect(toast).toHaveBeenCalledWith({ line: TASK_FORM_LABELS.saved });
  });

  it("sends taskSeriesBody(body) for series scope", async () => {
    const update = vi.fn(async () => undefined);
    const toast = vi.fn();
    const failure = await saveTaskEdit(ONE, { title: "Updated" }, "series", {
      update,
      toast,
    });
    expect(failure).toBeNull();
    expect(update).toHaveBeenCalledWith({
      id: "t1",
      body: { title: "Updated", scope: "series" },
    });
    expect(toast).toHaveBeenCalledWith({ line: TASK_FORM_LABELS.saved });
  });

  it("says what failed and why when update throws", async () => {
    const toast = vi.fn();
    const err = { status: 403, message: "No permission" };
    const failure = await saveTaskEdit(ONE, { title: "Updated" }, "instance", {
      update: async () => {
        throw err;
      },
      toast,
    });
    expect(failure).toEqual({
      line: failureLine(err, TASK_PAGE_WORDS.failed),
      retry: false,
    });
    expect(toast).not.toHaveBeenCalled();
  });

  it("changes everyone's copy of a task given to several people (#8626)", async () => {
    const update = vi.fn(async () => undefined);
    const body = { title: "Updated", due_date: "2026-12-23", due_at: null };
    await saveTaskEdit(COPY, body, "instance", { update, toast: vi.fn() });
    expect(update.mock.calls).toEqual([
      [{ id: "t1", body: { ...body, scope: "group" } }],
    ]);
  });

  it("hands over one person's copy alone, after the edit everyone gets", async () => {
    const update = vi.fn(async () => undefined);
    await saveTaskEdit(
      COPY,
      { title: "Updated", assignee_id: "u2" },
      "instance",
      { update, toast: vi.fn() },
    );
    expect(update.mock.calls).toEqual([
      [{ id: "t1", body: { title: "Updated", scope: "group" } }],
      [{ id: "t1", body: { assignee_id: "u2" } }],
    ]);
    update.mockClear();
    await saveTaskEdit(COPY, { assignee_id: "u2" }, "instance", {
      update,
      toast: vi.fn(),
    });
    expect(update.mock.calls).toEqual([
      [{ id: "t1", body: { assignee_id: "u2" } }],
    ]);
  });
});

describe("savePostingEdit", () => {
  it("updates the posting and toasts saved with no track", async () => {
    const update = vi.fn(async () => undefined);
    const toast = vi.fn();
    const failure = await savePostingEdit(
      "open-1",
      { title: "Stock shelves" },
      { update, toast },
    );
    expect(failure).toBeNull();
    expect(update).toHaveBeenCalledWith({
      id: "open-1",
      body: { title: "Stock shelves" },
    });
    expect(toast).toHaveBeenCalledWith({ line: POSTING_PAGE_WORDS.saved });
  });

  it("toasts claimedFirst and answers null on a 409 claim conflict", async () => {
    const toast = vi.fn();
    const failure = await savePostingEdit(
      "open-1",
      { title: "Stock shelves" },
      {
        update: async () => {
          throw { status: 409 };
        },
        toast,
      },
    );
    expect(failure).toBeNull();
    expect(toast).toHaveBeenCalledWith({
      line: POSTING_PAGE_WORDS.claimedFirst,
    });
  });

  it("says what failed on any other error", async () => {
    const toast = vi.fn();
    const err = { status: 400, message: "Bad due day" };
    const failure = await savePostingEdit(
      "open-1",
      { title: "Stock shelves" },
      {
        update: async () => {
          throw err;
        },
        toast,
      },
    );
    expect(failure).toEqual({
      line: failureLine(err, TASK_PAGE_WORDS.failed),
      retry: false,
    });
    expect(toast).not.toHaveBeenCalled();
  });
});

describe("taskFormFirstDue", () => {
  it("falls back to now when there is no due day", () => {
    const draft = draftOf({ due: null, dueTime: null });
    expect(taskFormFirstDue(draft, NOW)).toBe(NOW);
  });

  it("computes the first due date for a day, a day and time, and a time zone", () => {
    const dayDraft = draftOf({
      due: "2030-06-10",
      dueTime: null,
      repeat: { ...draftOf().repeat, timeZone: "UTC" },
    });
    expect(taskFormFirstDue(dayDraft, NOW)).toEqual(
      taskFirstDue("2030-06-10", "UTC"),
    );

    const timeDraft = draftOf({
      due: "2030-06-10",
      dueTime: "18:30",
      repeat: { ...draftOf().repeat, timeZone: "America/Chicago" },
    });
    expect(taskFormFirstDue(timeDraft, NOW)).toEqual(
      taskFirstDue("2030-06-10T18:30", "America/Chicago"),
    );
  });
});
