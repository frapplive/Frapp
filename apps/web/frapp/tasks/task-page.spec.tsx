import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Link } from "@repo/ui/web/page-move";
import { setAddress } from "@/tests/address-search-params";
import { inShell, shown, spotOf } from "@/tests/in-shell";
import { localIsoDate } from "@repo/formatting";
import { TASK_PAGE_WORDS } from "@repo/hooks/use-task-page";
import { TASK_VIEW_WORDS } from "@repo/hooks/calendar-task-view";
import { ASK_COPY } from "@repo/validation";
import { TaskPage } from "./task-page";

/**
 * The task page in the new look (#7007; R3Task, R3Phones, R15Calendar):
 * every state the boards draw, for the member it went to and the officer
 * who gave it.
 */

// Thursday, December 3, at noon, from local parts.
const NOW = new Date(2026, 11, 3, 12, 0);
const day = (offset: number) =>
  localIsoDate(new Date(2026, 11, 3 + offset, 12, 0));
const at = (offset: number, hour: number) =>
  new Date(2026, 11, 3 + offset, hour, 0).toISOString();

const state = vi.hoisted(() => ({
  nudge: vi.fn(),
  nudgeMany: vi.fn(),
  task: undefined as unknown,
  taskError: null as unknown,
  tasks: [] as unknown[],
  viewer: "me",
  permissions: [] as string[],
  photoLinks: false,
  /** Why writes are paused, when they are (`usePaidWriteHold`). */
  hold: null as string | null,
  update: vi.fn(() => Promise.resolve()),
  confirm: vi.fn(),
  reject: vi.fn(() => Promise.resolve()),
  approve: vi.fn(),
  decline: vi.fn(() => Promise.resolve()),
  remove: vi.fn(),
  addPeople: vi.fn(),
  members: [] as string[],
  del: vi.fn(),
  release: vi.fn(),
  tick: vi.fn(),
  addStep: vi.fn(),
  removeStep: vi.fn(),
  upload: vi.fn(() => Promise.resolve(["proof/1.jpg"])),
  ask: vi.fn(() =>
    Promise.resolve({ extension: { status: "pending" }, now_blocked: false }),
  ),
}));

// Who has Frapp Intelligence, and what the row does, is `ask-from.spec.tsx`'s.
const askRow = vi.hoisted(() => ({
  shown: false,
  start: vi.fn<(kind: string, id: string) => void>(),
}));
vi.mock("../ask/ask-from", () => ({
  useAskAboutRow: (kind: string, id: string | null) =>
    askRow.shown && id
      ? { label: ASK_COPY.ask_here, onSelect: () => askRow.start(kind, id) }
      : null,
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
const held = vi.hoisted(() => ({
  row: undefined as undefined | Record<string, unknown>,
}));
const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
// The task list's row the page started from, where a test has one.
vi.mock("@repo/hooks/held-row", async (importOriginal) => {
  const real = await importOriginal<typeof import("@repo/hooks/held-row")>();
  return {
    ...real,
    useOverHeldRow: (read: Parameters<typeof real.useOverHeldRow>[0]) =>
      real.overHeldRow(read, () => held.row),
  };
});
vi.mock("@repo/hooks/use-task-nudges", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-task-nudges")>()),
  useNudgeTask: () => ({ mutate: state.nudge, isPending: false }),
  useNudgeTasks: () => ({ mutate: state.nudgeMany, isPending: false }),
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("next/navigation", async () => {
  const { useAddressSearchParams } =
    await import("@/tests/address-search-params");
  return {
    usePathname: () => {
      useAddressSearchParams();
      return window.location.pathname;
    },
    useRouter: () => ({
      push: (href: string) => window.history.pushState(null, "", href),
      replace: (href: string) => window.history.replaceState(null, "", href),
    }),
    useSearchParams: useAddressSearchParams,
  };
});
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
vi.mock("@repo/hooks/use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-tasks")>()),
  useTask: () => ({
    data: state.task,
    error: state.taskError,
    isError: state.taskError !== null,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useTasks: () => ({ data: state.tasks }),
  useUpdateTaskStatus: () => ({ mutateAsync: state.update, isPending: false }),
  useAddToTaskGroup: () => ({ mutateAsync: state.addPeople, isPending: false }),

  useTaskPhotoUrl: (_taskId: string, photo: { id: string } | null) => ({
    data:
      photo && state.photoLinks ? `https://signed.test/${photo.id}` : undefined,
    isError: false,
  }),
  useConfirmTask: () => ({ mutate: state.confirm, isPending: false }),
  useRejectTask: () => ({ mutateAsync: state.reject, isPending: false }),
  useRemoveFromTaskGroup: () => ({ mutate: state.remove, isPending: false }),
  useDeleteTask: () => ({ mutate: state.del, isPending: false }),
  useUpdateTask: () => ({
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    isPending: false,
  }),
  useSetSubtaskDone: () => ({ mutate: state.tick, isPending: false }),
  useAddSubtask: () => ({ mutate: state.addStep, isPending: false }),
  // The × removes at once and offers Undo (`useRemoveStepWithUndo`).
  useRemoveStepWithUndo: () => ({ remove: state.removeStep, pending: false }),
}));
vi.mock("@repo/hooks/task-who-finder", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/task-who-finder")>()),
  useTaskWhoChoices: () => ({
    loading: false,
    directory: { people: state.members.map((userId) => ({ userId })) },
    choices: state.members.map((id) => ({ kind: "person", id, name: id })),
  }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => state.viewer,
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) =>
      ({ jordan: "Jordan Ellis", sam: "Sam Whitlock", officer: "Tess Vaughn" })[
        id
      ] ?? null,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks/use-meetings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-meetings")>()),
  useMeeting: (id: string | null) => ({
    data: id ? { event_name: "Cabinet Meeting" } : undefined,
  }),
}));
vi.mock("@repo/hooks/use-now", () => ({ useNow: () => NOW.getTime() }));
vi.mock("@repo/hooks/task-photo-upload", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/task-photo-upload")>()),
  useUploadTaskPhotos: () => state.upload,
}));
vi.mock("@repo/hooks/use-task-extensions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-task-extensions")>()),
  useApproveTaskExtension: () => ({ mutate: state.approve, isPending: false }),
  useDeclineTaskExtension: () => ({
    mutateAsync: state.decline,
    isPending: false,
  }),
  useRequestTaskExtension: () => ({ mutateAsync: state.ask, isPending: false }),
}));
vi.mock("@repo/hooks/use-open-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-open-tasks")>()),
  useReleaseTask: () => ({ mutate: state.release, isPending: false }),
}));

function taskRead(extra: Record<string, unknown> = {}) {
  return {
    id: "t-1",
    title: "Submit your spring housing form",
    status: "TODO",
    stored_status: "TODO",
    due_date: day(3),
    assignee_id: "me",
    created_by: "officer",
    created_at: at(-2, 9),
    points_awarded: false,
    point_reward: null,
    proof_kind: "none",
    ...extra,
  };
}

beforeEach(() => {
  held.row = undefined;
  askRow.shown = false;
  setAddress("/events?task=t-1");
  state.task = taskRead();
  state.taskError = null;
  state.tasks = [];
  state.viewer = "me";
  state.permissions = [];
  state.photoLinks = false;
  state.hold = null;
  state.members = ["jordan", "sam", "officer"];
  state.addPeople.mockReset();
  for (const mock of [
    state.nudge,
    state.update,
    state.confirm,
    state.reject,
    state.approve,
    state.decline,
    state.remove,
    state.del,
    state.release,
    state.upload,
    state.ask,
    state.tick,
    state.addStep,
    state.removeStep,
  ]) {
    mock.mockClear();
  }
});

afterEach(cleanup);

function draw() {
  return render(<TaskPage taskId="t-1" />);
}

/** The address on screen. */
const address = () => `${window.location.pathname}${window.location.search}`;

/**
 * The task opened from a card on `on`, which a page that says its address
 * stands for. Each task's page is its own, drawn on the one read.
 */
const drawFrom = async (on: string) => {
  inShell({
    at: on,
    draw: ({ address: shownAt }) => {
      const id = /^\/events\?task=([^&]+)$/.exec(shownAt)?.[1];
      return id ? (
        <TaskPage key={id} taskId={id} />
      ) : (
        <>
          <p>{shownAt}</p>
          <Link href="/events?task=t-1">The task</Link>
        </>
      );
    },
  });
  await userEvent.click(screen.getByText("The task"));
};

describe("its card, opened", () => {
  const box = () =>
    screen.queryByRole("checkbox", {
      name: TASK_VIEW_WORDS.tick("Submit your spring housing form"),
    });
  const late = (container: HTMLElement) =>
    container.querySelector(".ui-task-card-due--line-late") !== null;

  it("is marked done by the box on it, which says why it can't be yet", async () => {
    state.task = taskRead({ proof_kind: "link" });
    draw();
    await userEvent.click(box()!);
    expect(state.update).not.toHaveBeenCalled();
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Link needed" }),
    );
    cleanup();
    state.task = taskRead();
    draw();
    await userEvent.click(box()!);
    expect(state.update).toHaveBeenCalled();
  });

  it("has no box when somebody else has to do it", () => {
    state.permissions = ["tasks:manage"];
    state.task = taskRead({ assignee_id: "jordan" });
    draw();
    expect(box()).toBeNull();
  });

  it("says so once it is late, and not before or after", () => {
    state.task = taskRead({ due_date: day(-1) });
    expect(late(draw().container)).toBe(true);
    expect(screen.getByText("Overdue by 1 day")).toBeTruthy();
    cleanup();
    state.task = taskRead();
    expect(late(draw().container)).toBe(false);
    cleanup();
    state.task = taskRead({
      due_date: day(-1),
      status: "COMPLETED",
      stored_status: "COMPLETED",
    });
    expect(late(draw().container)).toBe(false);
    expect(screen.queryByText(/Overdue/)).toBeNull();
  });
});

describe("where it stands (#8669, #8003)", () => {
  const name = "Submit your spring housing form";
  const head = () => screen.getByRole("heading", { level: 1, name });

  it("opens beside the page it was pressed on, and closes to it", async () => {
    await drawFrom("/chat?channel=c1");
    expect(spotOf(head())).toBe("side");
    await userEvent.click(
      screen.getByRole("button", { name: `Close ${name}` }),
    );
    await waitFor(() =>
      expect(shown()).toMatchObject({
        address: "/chat?channel=c1",
        over: null,
      }),
    );
  });

  it("takes the middle on Expand, then the window, and goes back to the page from either", async () => {
    await drawFrom("/events?view=tasks");
    const expand = () =>
      userEvent.click(screen.getByRole("button", { name: `Expand ${name}` }));
    await expand();
    expect(spotOf(head())).toBe("middle");
    expect(spotOf(screen.getByText("/events?view=tasks"))).toBe("side");
    await expand();
    expect(shown().size).toBe("full");
    await userEvent.click(screen.getByRole("button", { name: /^Back to/ }));
    await waitFor(() => expect(address()).toBe("/events?view=tasks"));
  });
});

describe("Nudge (#8003)", () => {
  it("gives whoever gave someone's open task Nudge, and holds it a day after", async () => {
    state.viewer = "officer";
    state.task = taskRead({ assignee_id: "jordan", created_by: "officer" });
    const { unmount } = draw();
    await userEvent.click(screen.getByRole("button", { name: "Nudge" }));
    expect(state.nudge).toHaveBeenCalledWith("t-1", expect.anything());
    unmount();
    state.task = taskRead({
      assignee_id: "jordan",
      created_by: "officer",
      last_nudged_at: new Date().toISOString(),
      last_nudged_by: "officer",
    });
    draw();
    expect(screen.getByRole("button", { name: /Nudged/ })).toBeTruthy();
    expect(screen.getByText(/^Nudged by you ·/)).toBeTruthy();
  });

  it("gives no Nudge on one's own task, or to a member who didn't give it", () => {
    draw();
    expect(screen.queryByRole("button", { name: /Nudge/ })).toBeNull();
    cleanup();
    state.viewer = "sam";
    state.task = taskRead({ assignee_id: "jordan", created_by: "officer" });
    draw();
    expect(screen.queryByRole("button", { name: /Nudge/ })).toBeNull();
  });
});

describe("a member's task", () => {
  it("gives a done task Copy link and Send in chat in More (#8187)", async () => {
    state.task = taskRead({
      status: "COMPLETED",
      stored_status: "COMPLETED",
      completed_at: new Date().toISOString(),
    });
    draw();
    await userEvent.click(
      screen.getByRole("button", {
        name: "More for Submit your spring housing form",
      }),
    );
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Copy link", "Send in chat"]);
  });

  it("draws its note: the name, the due, and who gave it", () => {
    state.task = taskRead({ meeting_id: "m-1", proof_kind: "link" });
    draw();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Submit your spring housing form",
      }),
    ).toBeTruthy();
    expect(screen.getByText(/^Due /)).toBeTruthy();
    expect(
      screen.getByText("From Cabinet Meeting · Given by Tess Vaughn"),
    ).toBeTruthy();
    // What Mark done needs, in a word.
    expect(
      screen.getAllByText(TASK_PAGE_WORDS.labels.link).length,
    ).toBeGreaterThan(0);
  });

  it("says how many times it was reminded in the head's quiet line, nothing at 0 (#8020)", () => {
    state.task = taskRead({ meeting_id: "m-1", reminder_count: 3 });
    draw();
    expect(
      screen.getByText(
        "From Cabinet Meeting · Given by Tess Vaughn · Reminded 3 times",
      ),
    ).toBeTruthy();
    cleanup();
    state.task = taskRead({ meeting_id: "m-1", reminder_count: 0 });
    draw();
    expect(screen.queryByText(/Reminded/)).toBeNull();
  });

  it("keeps Mark done greyed until the link is in, then sends it with the link", async () => {
    state.task = taskRead({ proof_kind: "link" });
    draw();
    const markDone = screen.getByRole("button", { name: "Mark done" });
    expect(markDone.getAttribute("aria-describedby")).toBeTruthy();
    await userEvent.click(markDone);
    expect(state.update).not.toHaveBeenCalled();
    await userEvent.type(
      screen.getByRole("textbox", { name: "Link" }),
      "docs.example.com/form",
    );
    await userEvent.click(screen.getByRole("button", { name: "Mark done" }));
    // To do takes two moves: started, then done with its proof.
    expect(state.update).toHaveBeenNthCalledWith(1, {
      id: "t-1",
      body: { status: "IN_PROGRESS" },
    });
    expect(state.update).toHaveBeenNthCalledWith(2, {
      id: "t-1",
      body: {
        status: "COMPLETED",
        proof_link: "https://docs.example.com/form",
      },
    });
  });

  it("draws no proof block on a task that asks for none", async () => {
    state.task = taskRead({
      status: "IN_PROGRESS",
      stored_status: "IN_PROGRESS",
    });
    draw();
    expect(screen.queryByRole("textbox")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Mark done" }));
    expect(state.update).toHaveBeenCalledWith({
      id: "t-1",
      body: { status: "COMPLETED" },
    });
  });

  it("puts why it came back at the top of a task sent back", () => {
    state.task = taskRead({
      status: "IN_PROGRESS",
      stored_status: "IN_PROGRESS",
      sent_back_at: at(-1, 16),
      sent_back_reason: "List the driving jobs too.",
    });
    draw();
    const card = screen.getByRole("region", { name: "Sent back to you" });
    expect(within(card).getByText("“List the driving jobs too.”")).toBeTruthy();
    expect(
      screen.getByRole("textbox", { name: "Reply to the officer" }),
    ).toBeTruthy();
  });

  it("offers More time on a dated task of theirs, and Mark not done once handed in", () => {
    state.task = taskRead({
      status: "COMPLETED",
      stored_status: "COMPLETED",
      completed_at: at(0, 9),
      completed_by: "me",
      proof_kind: "photo",
    });
    draw();
    expect(screen.getByText(/You marked it done today/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mark not done" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mark done" })).toBeNull();
  });

  it("greys More time and Mark not done while writes are paused (#8775)", async () => {
    state.hold = "Billing needs attention";
    draw();
    await userEvent.click(screen.getByRole("button", { name: "More time" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    state.task = taskRead({
      status: "COMPLETED",
      stored_status: "COMPLETED",
      completed_at: at(0, 9),
      completed_by: "me",
    });
    draw();
    await userEvent.click(
      screen.getByRole("button", { name: "Mark not done" }),
    );
    expect(state.update).not.toHaveBeenCalled();
  });

  it("offers More time while the task is open", () => {
    draw();
    expect(screen.getByRole("button", { name: "More time" })).toBeTruthy();
  });

  it.each([404, 403, 400])(
    "says a task it can't read (%i) is not available, with no Retry",
    (status) => {
      state.task = undefined;
      state.taskError = { status };
      draw();
      expect(screen.getByText(/This task isn't available/)).toBeTruthy();
      // No card says the name, so the header does.
      expect(
        screen.getByRole("heading", { name: TASK_PAGE_WORDS.title }),
      ).not.toHaveClass("fr:sr-only");
      expect(
        screen.queryByRole("button", { name: /Try again|Retry/ }),
      ).toBeNull();
    },
  );

  it("keeps the task up when its read fails after it opened from the list", () => {
    held.row = state.task as Record<string, unknown>;
    state.task = undefined;
    state.taskError = { status: 500 };
    draw();
    expect(
      screen.getByRole("heading", { name: held.row!.title as string }),
    ).toBeTruthy();
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: TASK_PAGE_WORDS.cantLoad,
        retry: expect.any(Function),
      }),
    );
  });

  it("asks for more time with a new due and why", async () => {
    draw();
    await userEvent.click(screen.getByRole("button", { name: "More time" }));
    const dialog = screen.getByRole("dialog", { name: "Ask for more time" });
    await userEvent.type(within(dialog).getByRole("textbox"), "Two exams");
    await userEvent.click(within(dialog).getByRole("button", { name: "Send" }));
    expect(state.ask).toHaveBeenCalledWith({
      id: "t-1",
      body: { due_date: day(4), reason: "Two exams" },
    });
  });

  it("says a stored link that won't open as its text, with nothing to press", () => {
    state.task = taskRead({
      status: "COMPLETED",
      stored_status: "COMPLETED",
      completed_at: at(0, 9),
      completed_by: "me",
      proof_kind: "link",
      proof_link: "drive.google.com/x",
    });
    draw();
    expect(
      screen.getByText("drive.google.com/x · not a working link"),
    ).toBeTruthy();
    expect(screen.queryByRole("link", { name: /drive/ })).toBeNull();
  });
});

describe("a task's steps (#7914)", () => {
  const steps = [
    { id: "s-1", title: "Rinse the bins", done_at: at(0, 9) },
    { id: "s-2", title: "Sweep the porch", done_at: null },
  ];

  it("says why a step can't be ticked while the chapter's writes are held", async () => {
    state.hold = "Billing needs attention";
    state.task = taskRead({ subtasks: steps });
    draw();
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Sweep the porch" }),
    );
    expect(state.tick).not.toHaveBeenCalled();
    expect(said.toast).toHaveBeenCalledWith({
      line: "Billing needs attention",
    });
  });

  it("lets the member it went to tick a step, with no add or remove", async () => {
    state.task = taskRead({ subtasks: steps });
    draw();
    const section = screen.getByRole("region", { name: "Steps" });
    await userEvent.click(
      within(section).getByRole("checkbox", { name: "Sweep the porch" }),
    );
    expect(state.tick).toHaveBeenCalledWith(
      { taskId: "t-1", subtaskId: "s-2", done: true },
      expect.anything(),
    );
    expect(within(section).queryByRole("textbox")).toBeNull();
    expect(
      within(section).queryByRole("button", { name: /^Remove / }),
    ).toBeNull();
  });

  it("shows a chair someone else's steps without letting them tick", () => {
    state.viewer = "chair";
    state.task = taskRead({ subtasks: steps });
    draw();
    const section = screen.getByRole("region", { name: "Steps" });
    const box = within(section).getByRole("checkbox", {
      name: "Sweep the porch",
    });
    expect((box as HTMLButtonElement).disabled).toBe(true);
  });

  it("lets an exec add a step with Enter and remove one", async () => {
    state.permissions = ["tasks:manage"];
    state.task = taskRead({ assignee_id: "jordan", subtasks: steps });
    draw();
    const section = screen.getByRole("region", { name: "Steps" });
    await userEvent.type(
      within(section).getByRole("textbox", { name: "Add a step" }),
      "Take out the recycling{Enter}",
    );
    expect(state.addStep).toHaveBeenCalledWith(
      { taskId: "t-1", title: "Take out the recycling" },
      expect.anything(),
    );
    await userEvent.click(
      within(section).getByRole("button", { name: "Remove Rinse the bins" }),
    );
    expect(state.removeStep).toHaveBeenCalledWith(
      "t-1",
      expect.objectContaining({ id: "s-1", title: "Rinse the bins" }),
      expect.anything(),
    );
  });

  it("gives an exec the first step's field on a task with none", () => {
    state.permissions = ["tasks:manage"];
    state.task = taskRead({ assignee_id: "jordan" });
    draw();
    const section = screen.getByRole("region", { name: "Steps" });
    expect(
      within(section).getByRole("textbox", { name: "Add a step" }),
    ).toBeTruthy();
  });

  it("draws no Steps for a member's task without any", () => {
    state.task = taskRead();
    draw();
    expect(screen.queryByRole("region", { name: "Steps" })).toBeNull();
  });

  it("fixes the steps once points are given", () => {
    state.permissions = ["tasks:manage"];
    state.task = taskRead({ subtasks: steps, points_awarded: true });
    draw();
    const section = screen.getByRole("region", { name: "Steps" });
    for (const box of within(section).getAllByRole("checkbox")) {
      expect((box as HTMLButtonElement).disabled).toBe(true);
    }
    expect(within(section).queryByRole("textbox")).toBeNull();
  });
});

describe("an officer's task given to many", () => {
  const group = {
    id: "g-1",
    audience: "people",
    target_id: null,
    target_name: null,
    total: 3,
    done: 1,
    confirmed: 0,
  };
  const copies = [
    taskRead({
      id: "t-1",
      assignee_id: "jordan",
      created_by: "me",
      group_id: "g-1",
      group,
      status: "COMPLETED",
      stored_status: "COMPLETED",
      completed_at: at(0, 0),
      completed_by: "jordan",
      proof_kind: "photo",
      photos: [{ id: "ph-1", kind: "proof", storage_path: "t-1/ph-1.jpg" }],
    }),
    taskRead({
      id: "t-2",
      assignee_id: "sam",
      created_by: "me",
      group_id: "g-1",
      group,
      status: "IN_PROGRESS",
      stored_status: "IN_PROGRESS",
      extension: {
        id: "x-1",
        status: "pending",
        reason: "Two exams this week",
        to_due_date: day(6),
        created_at: at(-1, 18),
      },
    }),
    taskRead({
      id: "t-3",
      assignee_id: "officer",
      created_by: "me",
      group_id: "g-1",
      group,
    }),
  ];

  beforeEach(() => {
    state.permissions = ["tasks:manage"];
    state.task = copies[0];
    state.tasks = copies;
  });

  it("adds people from beside the heading, together on Add (#8303)", async () => {
    const user = userEvent.setup();
    state.members = ["jordan", "sam", "officer", "drew", "kai"];
    state.addPeople.mockRejectedValueOnce(new Error("offline"));
    draw();
    await user.click(screen.getByRole("button", { name: "Add people" }));
    const add = () => screen.getByRole("button", { name: /^Add( \d+)?$/ });
    expect(add().getAttribute("aria-disabled")).toBe("true");
    // Who has it is under On this task, ticked and fixed.
    expect(screen.getByText("On this task")).toBeTruthy();
    const jordan = screen.getByRole("checkbox", { name: "jordan" });
    expect(jordan.getAttribute("aria-checked")).toBe("true");
    expect((jordan as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByRole("searchbox"), "jord{Enter}");
    expect(add().textContent).toBe("Add");
    await user.clear(screen.getByRole("searchbox"));
    await user.click(screen.getByRole("checkbox", { name: "drew" }));
    await user.type(screen.getByRole("searchbox"), "kai{Enter}");
    expect(add().textContent).toBe("Add 2");
    // It didn't save: the picks stay, so Add can be pressed again.
    await user.click(add());
    expect(said.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        tone: "error",
        line: expect.stringContaining("Couldn't add them"),
      }),
    );
    expect(add().textContent).toBe("Add 2");
    state.addPeople.mockResolvedValueOnce({ added: ["drew", "kai"] });
    await user.click(add());
    expect(state.addPeople).toHaveBeenLastCalledWith({
      id: "t-1",
      assigneeIds: ["drew", "kai"],
    });
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("offers no Add people once everyone is on it, or to a member", () => {
    const { unmount } = draw();
    expect(screen.queryByRole("button", { name: "Add people" })).toBeNull();
    unmount();
    state.members = ["jordan", "sam", "officer", "drew"];
    state.permissions = [];
    draw();
    expect(screen.queryByRole("button", { name: "Add people" })).toBeNull();
  });

  it("lists the people with what waits on you, both answers side by side", () => {
    draw();
    expect(
      screen.getByText("3 people · 1 done · 2 waiting on you"),
    ).toBeTruthy();
    const jordan = screen.getByRole("listitem", { current: true });
    // Where their part stands is a symbol with its word; when is the line.
    expect(
      within(jordan).getByRole("button", { name: "Marked it done" }),
    ).toBeTruthy();
    expect(within(jordan).getByText(/^Today at /)).toBeTruthy();
    // The main answer is the row's button; Send back is in its menu (#7897).
    expect(
      within(jordan).getByRole("button", { name: "Confirm" }),
    ).toBeTruthy();
    expect(
      within(jordan).queryByRole("button", { name: "Send back" }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Asked for more time" }),
    ).toBeTruthy();
    expect(screen.getByText(/^Until .*“Two exams this week”/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Decline" })).toBeNull();
  });

  it("greys Approve on a person's row while writes are paused (#8775)", async () => {
    state.hold = "Billing needs attention";
    draw();
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(state.approve).not.toHaveBeenCalled();
  });

  it("opens a reviewer's proof thumbnail large, with Download (#6770)", async () => {
    state.photoLinks = true;
    const user = userEvent.setup();
    draw();
    const jordan = screen.getByRole("listitem", { current: true });
    await user.click(
      within(jordan).getByRole("button", {
        name: TASK_PAGE_WORDS.proofPhoto(1, 1),
      }),
    );
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("img").getAttribute("src")).toBe(
      "https://signed.test/ph-1",
    );
    expect(
      within(dialog).getByRole("button", { name: "Download" }),
    ).toBeTruthy();
  });

  it("confirms, approves, and sends back with a reason", async () => {
    state.confirm.mockImplementationOnce(
      (_id: string, options: { onSettled: () => void }) => options.onSettled(),
    );
    state.approve.mockImplementationOnce(
      (_body: unknown, options: { onSettled: () => void }) =>
        options.onSettled(),
    );
    draw();
    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(state.confirm).toHaveBeenCalledWith("t-1", expect.anything());
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(state.approve).toHaveBeenCalledWith(
      { taskId: "t-2", requestId: "x-1" },
      expect.anything(),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "More for Jordan Ellis" }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "Send back" }));
    const dialog = screen.getByRole("dialog", { name: "Send it back" });
    await userEvent.type(
      within(dialog).getByRole("textbox"),
      "The photo shows the wrong room",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Send back" }),
    );
    expect(state.reject).toHaveBeenCalledWith({
      id: "t-1",
      body: { comment: "The photo shows the wrong room" },
    });
  });

  it("declines more time with why", async () => {
    draw();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Sam Whitlock" }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "Decline" }));
    const dialog = screen.getByRole("dialog", { name: "Decline more time" });
    await userEvent.type(within(dialog).getByRole("textbox"), "It's Friday");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Decline" }),
    );
    expect(state.decline).toHaveBeenCalledWith({
      taskId: "t-2",
      requestId: "x-1",
      reason: "It's Friday",
    });
  });

  it("nudges one person about their open part from their row's menu (#8003)", async () => {
    draw();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Sam Whitlock" }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "Nudge" }));
    expect(state.nudge).toHaveBeenCalledWith("t-2", expect.anything());
  });

  it("takes someone off the task from their row's menu, last and in red", async () => {
    draw();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Sam Whitlock" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Take off this task" }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Take Sam Whitlock off this task?",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Take off this task" }),
    );
    expect(state.remove).toHaveBeenCalledWith(
      { id: "t-2", assigneeIds: ["sam"] },
      expect.anything(),
    );
  });

  it("opens another person's part in its pane, with an arrow back to this one and an X to the list", async () => {
    await drawFrom("/events?view=tasks");
    const sam = screen.getByRole("button", { name: "Sam Whitlock" });
    await userEvent.click(sam);
    expect(address()).toBe("/events?task=t-2");
    expect(spotOf(screen.getByText("/events?view=tasks"))).toBe("middle");
    await userEvent.click(
      screen.getByRole("button", {
        name: "Back to Submit your spring housing form",
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /^Back to/ })).toBeNull(),
    );
    expect(address()).toBe("/events?task=t-1");
    await userEvent.click(screen.getByRole("button", { name: /^Close/ }));
    await waitFor(() => expect(address()).toBe("/events?view=tasks"));
  });

  it("puts Duplicate, Copy link and Send in chat first in More, the deletes after (#7897)", async () => {
    draw();
    await userEvent.click(
      screen.getByRole("button", {
        name: "More for Submit your spring housing form",
      }),
    );
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual([
      "Duplicate",
      "Copy link",
      "Send in chat",
      "Delete task",
      "Delete for everyone",
    ]);
    await userEvent.click(screen.getByRole("menuitem", { name: "Duplicate" }));
    expect(address()).toBe("/events?new=task&duplicate=t-1");
  });

  it("asks Frapp Intelligence about the task, before the deletes, for a member who has it (#8548)", async () => {
    askRow.shown = true;
    draw();
    await userEvent.click(
      screen.getByRole("button", {
        name: "More for Submit your spring housing form",
      }),
    );
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual([
      "Duplicate",
      "Copy link",
      "Send in chat",
      ASK_COPY.ask_here,
      "Delete task",
      "Delete for everyone",
    ]);
    await userEvent.click(
      screen.getByRole("menuitem", { name: ASK_COPY.ask_here }),
    );
    expect(askRow.start).toHaveBeenCalledWith("task", "t-1");
  });

  it("deletes one person's part, or the task for everyone, from More", async () => {
    draw();
    await userEvent.click(
      screen.getByRole("button", {
        name: "More for Submit your spring housing form",
      }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Delete for everyone" }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Delete this task for everyone?",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete for everyone" }),
    );
    expect(state.del).toHaveBeenCalledWith(
      { id: "t-1", scope: "group" },
      expect.anything(),
    );
  });

  it("lets an officer mark a member's open task done for them, from More", async () => {
    state.task = copies[1];
    draw();
    // Not the member's own proof form and Mark done (sweep 12-14, finding 4).
    expect(screen.queryByRole("button", { name: "Mark done" })).toBeNull();
    expect(screen.queryByRole("button", { name: "More time" })).toBeNull();
    await userEvent.click(
      screen.getByRole("button", {
        name: "More for Submit your spring housing form",
      }),
    );
    expect(screen.getAllByRole("menuitem")[0]?.textContent).toBe(
      "Mark done for them",
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Mark done for them" }),
    );
    expect(state.update).toHaveBeenCalled();
  });

  it("keeps a history of what happened", () => {
    draw();
    expect(screen.getByRole("heading", { name: "History" })).toBeTruthy();
    expect(screen.getByText(/^Assigned by you ·/)).toBeTruthy();
    expect(screen.getByText(/^Marked done by Jordan Ellis ·/)).toBeTruthy();
  });
});
