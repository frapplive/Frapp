import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TASK_VIEW_WORDS } from "@repo/hooks/calendar-task-view";
import type { TaskPage } from "@repo/hooks/use-task-page";
import { Face } from "@repo/ui/phone/face";
import { OpenedTask } from "@repo/ui/phone/task-card";

/**
 * A task's screen on the phone (#7007), web's `TaskPage`
 * (`apps/web/frapp/tasks/task-page.tsx`). What the page says for whom is
 * `useTaskPage`'s, specified where it lives; these pin what the screen
 * draws from it and the writes its bar makes (R3Phones).
 */
const state = vi.hoisted(() => ({
  nudge: vi.fn(),
  nudgeMany: vi.fn(),
  page: { status: "loading" } as TaskPage,
  markDone: vi.fn(() => Promise.resolve()),
  reopen: vi.fn(() => Promise.resolve()),
  confirm: vi.fn(),
  approve: vi.fn(),
  addPeople: vi.fn(),
  members: [] as string[],
  /** Why writes are paused, when they are (`usePaidWriteHold`). */
  hold: null as string | null,
  reject: vi.fn(() => Promise.resolve()),
  pushed: [] as string[],
  canSave: true,
  saved: [] as unknown[],
  copied: [] as unknown[],
  tick: vi.fn(),
  addStep: vi.fn(),
  removeStep: vi.fn(),
}));

const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@repo/hooks/use-task-nudges", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-task-nudges")>()),
  useNudgeTask: () => ({ mutate: state.nudge, isPending: false }),
  useNudgeTasks: () => ({ mutate: state.nudgeMany, isPending: false }),
}));
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-router", () => ({
  useFocusEffect: () => undefined,
  useRouter: () => ({
    back: vi.fn(),
    replace: vi.fn(),
    canGoBack: () => true,
    push: (path: string) => state.pushed.push(path),
  }),
}));
vi.mock("@/frapp/chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
vi.mock("@/frapp/ui/copy-image", () => ({
  useCopyImageAction: (photo: unknown) =>
    photo && {
      symbol: "copy",
      label: "Copy Image",
      onPress: () => state.copied.push(photo),
    },
}));
vi.mock("@/lib/save-photos", () => ({
  CAMERA_ROLL_NAME: "Photos",
  canSavePhotos: () => state.canSave,
  savePhotos: async (photos: unknown[]) => {
    state.saved.push(...photos);
    return { kind: "saved", saved: photos.length };
  },
}));
vi.mock("@/lib/tasks/task-photos", () => ({
  photoRoom: (held: number) => 6 - held,
  pickTaskPhotos: vi.fn(),
  uploadTaskPhotos: vi.fn(),
  TASK_PHOTO_GATE_COPY: { proof: {} },
}));
// Who may ask (#7997): off unless a test turns it on, so each ⋯ reads as
// it did for a member without Frapp Intelligence.
const askAccess = vi.hoisted(() => ({ current: "no" as "yes" | "no" }));
const startThread = vi.hoisted(() => vi.fn(() => "t-new"));
vi.mock("@/frapp/ask/ask-access", () => ({
  useMayAsk: () => askAccess.current,
}));
vi.mock("@repo/hooks/ask-threads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/ask-threads")>()),
  useAskThreads: () => ({ startThread }),
}));
const write = vi.hoisted(() => (fn: ReturnType<typeof vi.fn>) => ({
  mutate: fn,
  mutateAsync: fn,
  isPending: false,
}));
vi.mock("@repo/hooks/use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-tasks")>()),
  useAddToTaskGroup: () => ({ mutateAsync: state.addPeople, isPending: false }),
  // A fresh link of its own, never the read's, which may have gone stale.
  useTaskPhotoUrl: (_taskId: string, photo: { id: string } | null) => ({
    data: photo ? `https://fresh.example/${photo.id}` : undefined,
    isError: false,
  }),
  useConfirmTask: () => write(state.confirm),
  useRejectTask: () => write(state.reject),
  useRequestTaskPhotoUploadUrl: () => write(vi.fn()),
  useRemoveFromTaskGroup: () => write(vi.fn()),
  useDeleteTask: () => write(vi.fn()),
  useTasks: () => ({ data: [] }),
  useUpdateTask: () => write(vi.fn()),
  useSetSubtaskDone: () => write(state.tick),
  useAddSubtask: () => write(state.addStep),
  // The × removes at once and offers Undo (`useRemoveStepWithUndo`).
  useRemoveStepWithUndo: () => ({
    pending: false,
    remove: state.removeStep,
  }),
}));
vi.mock("@repo/hooks/task-who-finder", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/task-who-finder")>()),
  useTaskWhoChoices: () => ({
    loading: false,
    directory: { people: state.members.map((userId) => ({ userId })) },
    choices: state.members.map((id) => ({ kind: "person", id, name: id })),
  }),
}));
vi.mock("@repo/hooks/use-task-page", async () => {
  const actual = await vi.importActual<
    typeof import("@repo/hooks/use-task-page")
  >("@repo/hooks/use-task-page");
  return {
    ...actual,
    useTaskPage: () => state.page,
    useTaskStatusMoves: () => ({
      markDone: state.markDone,
      reopen: state.reopen,
      start: vi.fn(),
      pending: false,
    }),
  };
});
vi.mock("@repo/hooks/use-chapter-accent", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chapter-accent")>()),
  useChapterAccent: () => null,
}));
vi.mock("@repo/hooks/use-now", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-now")>()),
  useNow: () => new Date(2026, 11, 3, 12).getTime(),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chapters")>()),
  useCurrentChapter: () => ({ data: undefined }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "sam" ? "Sam Reed" : null),
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks/use-task-extensions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-task-extensions")>()),
  useApproveTaskExtension: () => write(state.approve),
  useDeclineTaskExtension: () => write(vi.fn()),
  useRequestTaskExtension: () => write(vi.fn()),
}));
vi.mock("@repo/hooks/use-open-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-open-tasks")>()),
  useReleaseTask: () => write(vi.fn()),
}));

import { taskScreenControls, toTaskRow } from "@repo/hooks/task-page";
import { TASK_PAGE_WORDS, taskPageMeta } from "@repo/hooks/use-task-page";
import {
  ASK_COPY as ASK_ROW_COPY,
  COMPOSER_CARD_WORDS,
  moreLabel,
  TASK_NUDGE_WORDS,
} from "@repo/validation";
import { askThreadPath } from "@/frapp/shell/places";
import { TaskScreen } from "@/frapp/tasks/task-screen";
import { HeaderMenu } from "@/frapp/ui/header-menu";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

type Ready = Extract<TaskPage, { status: "ready" }>;

function ready(
  read: Record<string, unknown>,
  overrides: Partial<Ready> = {},
  viewer = { viewerId: "me", canManage: false },
): Ready {
  const task = toTaskRow({
    id: "t-1",
    title: "Submit your spring housing form",
    status: "IN_PROGRESS",
    stored_status: "IN_PROGRESS",
    due_date: "2026-12-06",
    assignee_id: "me",
    created_by: "officer",
    points_awarded: false,
    point_reward: null,
    proof_kind: "none",
    ...read,
  })!;
  return {
    status: "ready",
    unread: null,
    task,
    viewerId: viewer.viewerId,
    canManage: viewer.canManage,
    mine: task.assigneeId === viewer.viewerId,
    due: "Due Sunday, December 6",
    late: false,
    labels: [],
    peopleReading: false,
    dueUrgent: false,
    meta: "Given by Tess Vaughn",
    statusLabel: "In progress",
    statusTone: "info",
    sentBack: null,
    handedIn: null,
    moreTimeLines: [],
    controls: taskScreenControls({
      row: task,
      viewerId: viewer.viewerId,
      canManage: viewer.canManage,
      toggleRefused: false,
    }),
    extensionToDecide: null,
    people: null,
    history: [],
    steps: null,
    ...overrides,
  };
}

describe("a task's screen on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.pushed = [];
    state.page = { status: "loading" };
    state.canSave = true;
    state.hold = null;
    state.saved = [];
    state.copied = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <TaskScreen taskId="t-1" />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const labelled = (label: string) =>
    tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onPress === "function",
    );
  const press = async (label: string) => {
    const [target] = labelled(label);
    if (!target) throw new Error(`Nothing to press named "${label}"`);
    // A "..." opens its menu where it was pressed.
    await act(async () =>
      target.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };

  const openMore = () => press(moreLabel("Submit your spring housing form"));
  const menuRows = () =>
    tree!.root
      .findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityRole === "menuitem",
      )
      .map((node) => node.props.accessibilityLabel as string);

  it("draws the head in the board's words", async () => {
    state.page = ready({});
    await draw();
    const text = screenText(tree!);
    expect(text).toContain("Submit your spring housing form");
    expect(text).toContain("Due Sunday, December 6");
    expect(text).toContain("Given by Tess Vaughn");
  });

  it("ticks its box as Mark done does, and says why it can't yet", async () => {
    const title = "Submit your spring housing form";
    state.page = ready({ proof_kind: "link" });
    await draw();
    await press(TASK_VIEW_WORDS.tick(title));
    expect(state.markDone).not.toHaveBeenCalled();
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Link needed" }),
    );
    act(() => tree!.unmount());
    state.page = ready({});
    await draw();
    await press(TASK_VIEW_WORDS.tick(title));
    expect(state.markDone).toHaveBeenCalled();
  });

  it("says it is late", async () => {
    state.page = ready({}, { dueUrgent: true });
    await draw();
    expect(tree!.root.findByType(OpenedTask).props.late).toBe(true);
    act(() => tree!.unmount());
    state.page = ready({});
    await draw();
    expect(tree!.root.findByType(OpenedTask).props.late).toBe(false);
  });

  it("has no box on a task somebody else has to do", async () => {
    state.page = ready({ assignee_id: "sam" });
    await draw();
    const card = () => tree!.root.findByType(OpenedTask);
    expect(card().props.box).toBeNull();
    // Their face says whose it is, once they have done it too.
    expect(card().findByType(Face).props.name).toBe("Sam Reed");
    state.page = ready({ assignee_id: "sam", status: "COMPLETED" });
    await draw();
    expect(card().props.box).toBeNull();
    expect(card().findByType(Face).props.name).toBe("Sam Reed");
    expect(
      labelled(TASK_VIEW_WORDS.tick("Submit your spring housing form")),
    ).toEqual([]);
  });

  it("says how many times it was reminded under the due, as web does (#8020)", async () => {
    state.page = ready(
      { reminder_count: 3 },
      {
        meta: taskPageMeta({
          meeting: null,
          givenBy: "Given by Tess Vaughn",
          group: null,
          reminded: 3,
        }),
      },
    );
    await draw();
    expect(screenText(tree!)).toContain(
      "Given by Tess Vaughn · Reminded 3 times",
    );
  });

  it("keeps Mark done greyed until the link is in (R3Phones)", async () => {
    state.page = ready({ proof_kind: "link" });
    await draw();
    const [button] = labelled(TASK_PAGE_WORDS.markDone);
    expect(button!.props.accessibilityHint).toBe("Link needed");
    await press(TASK_PAGE_WORDS.markDone);
    expect(state.markDone).not.toHaveBeenCalled();
    const field = tree!.root.find(
      (node) =>
        node.props.accessibilityLabel === TASK_PAGE_WORDS.linkLabel &&
        typeof node.props.onChangeText === "function",
    );
    await act(async () => field.props.onChangeText("docs.example.com/form"));
    await press(TASK_PAGE_WORDS.markDone);
    expect(state.markDone).toHaveBeenCalledWith(
      expect.objectContaining({ id: "t-1" }),
      {
        photoPaths: [],
        link: "https://docs.example.com/form",
        note: undefined,
      },
    );
  });

  it("shows why it came back, and More time beside Mark done", async () => {
    state.page = ready(
      { sent_back_at: "2026-12-01T21:12:00.000Z" },
      {
        sentBack: {
          reason: "List the driving jobs too.",
          meta: "Sent back Tuesday at 4:12 PM",
        },
      },
    );
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(TASK_PAGE_WORDS.sentBackToYou);
    expect(text).toContain("“List the driving jobs too.”");
    expect(labelled(TASK_PAGE_WORDS.moreTime)).toHaveLength(1);
  });

  it("puts Send back beside Confirm for an officer on someone's completion", async () => {
    state.page = ready(
      {
        assignee_id: "jordan",
        status: "COMPLETED",
        stored_status: "COMPLETED",
        completed_at: "2026-12-03T05:05:00.000Z",
        proof_kind: "photo",
      },
      {
        handedIn: {
          line: "Jordan Ellis marked it done today at 12:05 AM",
          photos: [],
          link: null,
          note: null,
        },
      },
      { viewerId: "me", canManage: true },
    );
    await draw();
    expect(screenText(tree!)).toContain("Jordan Ellis marked it done");
    await press(TASK_PAGE_WORDS.confirm);
    expect(state.confirm).toHaveBeenCalledWith("t-1", expect.anything());
    expect(labelled(TASK_PAGE_WORDS.sendBack)).toHaveLength(1);
    expect(labelled(TASK_PAGE_WORDS.markDone)).toHaveLength(0);
  });

  it("puts Decline beside Approve on an ask for more time", async () => {
    state.page = ready(
      { assignee_id: "sam" },
      { extensionToDecide: { id: "x-1", line: "Asked for until Wednesday" } },
      { viewerId: "me", canManage: true },
    );
    await draw();
    await press(TASK_PAGE_WORDS.approve);
    expect(state.approve).toHaveBeenCalledWith(
      { taskId: "t-1", requestId: "x-1" },
      expect.anything(),
    );
    expect(labelled(TASK_PAGE_WORDS.decline)).toHaveLength(1);
  });

  it("greys every answer while writes are paused, each saying why (#8775)", async () => {
    state.hold = "Billing needs attention";
    const greyed = async (label: string, page: TaskPage) => {
      act(() => tree?.unmount());
      state.page = page;
      await draw();
      return labelled(label).map(
        (node) => node.props.accessibilityState?.disabled,
      );
    };
    expect(await greyed(TASK_PAGE_WORDS.moreTime, ready({}))).toEqual([true]);

    const done = {
      status: "COMPLETED",
      stored_status: "COMPLETED",
      completed_at: "2026-12-03T05:05:00.000Z",
    };
    expect(await greyed(TASK_PAGE_WORDS.reopen, ready(done))).toEqual([true]);
    const officer = { viewerId: "me", canManage: true };
    expect(
      await greyed(
        TASK_PAGE_WORDS.sendBack,
        ready(
          { ...done, assignee_id: "jordan", proof_kind: "photo" },
          {},
          officer,
        ),
      ),
    ).toEqual([true]);
    expect(
      await greyed(
        TASK_PAGE_WORDS.decline,
        ready(
          { assignee_id: "sam" },
          { extensionToDecide: { id: "x-1", line: "Asked until Wednesday" } },
          officer,
        ),
      ),
    ).toEqual([true]);
    await press(TASK_PAGE_WORDS.approve);
    expect(state.approve).not.toHaveBeenCalled();
  });

  it("lists the people, opens another's part, and keeps Take off in a row's menu", async () => {
    const person = (taskId: string, name: string, removable: boolean) => ({
      taskId,
      userId: name,
      name,
      mark: null,
      line: "To do",
      tone: "outline" as const,
      isViewer: false,
      review: false,
      extensionId: null,
      removable,
      nudge: false,
      nudgeWaits: false,
      photo: null,
    });
    state.page = ready(
      { assignee_id: "jordan", group_id: "g-1" },
      {
        people: {
          rows: [person("t-1", "Jordan", true), person("t-2", "Sam", true)],
          count: "2 people",
        },
      },
      { viewerId: "me", canManage: true },
    );
    await draw();
    expect(screenText(tree!)).toContain("2 people");
    const rows = tree!.root.findAll(
      (node) => Array.isArray(node.props.menu) && node.props.title === "Sam",
    );
    expect(rows[0]!.props.menu[0]).toMatchObject({
      label: TASK_PAGE_WORDS.takeOff,
      danger: true,
    });
    await act(async () => rows[0]!.props.onOpen());
    expect(state.pushed).toEqual(["/task?id=t-2"]);
  });

  it("adds people from beside the heading, together on Add (#8303)", async () => {
    const jordan = {
      taskId: "t-1",
      userId: "jordan",
      name: "Jordan",
      mark: null,
      line: "To do",
      tone: "outline" as const,
      isViewer: false,
      review: false,
      extensionId: null,
      removable: true,
      nudge: false,
      nudgeWaits: false,
      photo: null,
    };
    state.members = ["jordan", "drew"];
    state.page = ready(
      { assignee_id: "jordan", group_id: "g-1" },
      { people: { rows: [jordan], count: "1 person" } },
      { viewerId: "me", canManage: true },
    );
    await draw();
    await press("Add people");
    expect(screenText(tree!)).toContain("On this task");
    const line = (id: string) =>
      tree!.root.find(
        (node) =>
          node.props.accessibilityRole === "checkbox" &&
          node.props.accessibilityLabel === id &&
          typeof node.props.onPress === "function",
      );
    // Someone on it already is ticked and fixed.
    expect(line("jordan").props.accessibilityState).toEqual({
      checked: true,
      disabled: true,
    });
    await act(async () => line("drew").props.onPress());
    state.addPeople.mockRejectedValueOnce(new Error("offline"));
    await press("Add 1");
    expect(said.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        tone: "error",
        line: expect.stringContaining("Couldn't add them"),
      }),
    );
    state.addPeople.mockResolvedValueOnce({ added: ["drew"] });
    await press("Add 1");
    expect(state.addPeople).toHaveBeenLastCalledWith({
      id: "t-1",
      assigneeIds: ["drew"],
    });
    expect(screenText(tree!)).not.toContain("On this task");
  });

  it("nudges one person of a task given to many from their row's menu (#8003)", async () => {
    const base = {
      userId: "sam",
      name: "Sam",
      mark: null,
      line: "To do",
      tone: "outline" as const,
      isViewer: false,
      review: false,
      extensionId: null,
      removable: true,
      photo: null,
    };
    state.page = ready(
      { assignee_id: "jordan", group_id: "g-1" },
      {
        people: {
          rows: [
            { ...base, taskId: "t-2", nudge: true, nudgeWaits: false },
            {
              ...base,
              taskId: "t-3",
              userId: "lee",
              name: "Lee",
              nudge: true,
              nudgeWaits: true,
            },
          ],
          count: "2 people",
        },
      },
      { viewerId: "me", canManage: true },
    );
    await draw();
    const menuOf = (title: string) =>
      tree!.root.find(
        (node) => Array.isArray(node.props.menu) && node.props.title === title,
      ).props.menu;
    const sam = menuOf("Sam");
    expect(sam[0]).toMatchObject({ label: TASK_NUDGE_WORDS.nudge });
    await act(async () => sam[0].onSelect());
    expect(state.nudge).toHaveBeenCalledWith("t-2", expect.anything());
    expect(menuOf("Lee")[0]).toMatchObject({
      label: TASK_NUDGE_WORDS.nudged,
      disabled: true,
    });
  });

  it("draws a person's state as a symbol, Confirm on the row and Send back in its menu (#7897)", async () => {
    state.page = ready(
      { assignee_id: "jordan", group_id: "g-1" },
      {
        people: {
          rows: [
            {
              taskId: "t-2",
              userId: "sam",
              name: "Sam",
              mark: { status: "waiting", word: "Marked it done" },
              line: "Today at 9:00 AM",
              tone: "warning",
              isViewer: false,
              review: true,
              extensionId: null,
              removable: true,
              nudge: false,
              nudgeWaits: false,
              photo: null,
            },
          ],
          count: "1 person",
        },
      },
      { viewerId: "me", canManage: true },
    );
    await draw();
    const row = tree!.root.find(
      (node) => Array.isArray(node.props.menu) && node.props.title === "Sam",
    );
    expect(
      row.props.menu.map((entry: string | { label?: string }) =>
        typeof entry === "string" ? entry : entry.label,
      ),
    ).toEqual([TASK_PAGE_WORDS.sendBack, "separator", TASK_PAGE_WORDS.takeOff]);
    expect(screenText(tree!)).toContain("Today at 9:00 AM");
    await press(TASK_PAGE_WORDS.confirm);
    expect(state.confirm).toHaveBeenCalledWith("t-2", expect.anything());
  });

  it("gives an officer Nudge on a member's open task, held a day after (#8003)", async () => {
    state.page = ready(
      { assignee_id: "sam" },
      {},
      { viewerId: "me", canManage: true },
    );
    await draw();
    await press("Nudge");
    expect(state.nudge).toHaveBeenCalledWith("t-1", expect.anything());
    act(() => tree?.unmount());
    state.page = ready(
      { assignee_id: "sam", last_nudged_at: new Date().toISOString() },
      {},
      { viewerId: "me", canManage: true },
    );
    await draw();
    expect(screenText(tree!)).toContain("Nudged");
  });

  it("lets an officer mark a member's open task done, and delete it for everyone", async () => {
    state.page = ready(
      { assignee_id: "sam", group_id: "g-1" },
      {},
      { viewerId: "me", canManage: true },
    );
    await draw();
    // Not the member's own proof form and Mark done: the officer's is in
    // the ⋯, worded as what it does (sweep 12-14, finding 4).
    expect(labelled(TASK_PAGE_WORDS.markDone)).toHaveLength(0);
    expect(labelled(TASK_PAGE_WORDS.moreTime)).toHaveLength(0);
    const menu = tree!.root.findByType(HeaderMenu);
    // The ⋯ (#7897): Mark done for them, Duplicate, Copy link and Send in
    // chat (#8187), a line, then the deletes.
    expect(
      menu.props.entries.map((entry: string | { label?: string }) =>
        typeof entry === "string" ? entry : entry.label,
      ),
    ).toEqual([
      TASK_PAGE_WORDS.markDoneForThem,
      TASK_PAGE_WORDS.duplicate,
      TASK_PAGE_WORDS.copyLink,
      COMPOSER_CARD_WORDS.sendInChat,
      "separator",
      TASK_PAGE_WORDS.delete,
      TASK_PAGE_WORDS.deleteForEveryone,
    ]);
    await act(async () =>
      menu.props.entries
        .find(
          (entry: string | { label?: string }) =>
            typeof entry !== "string" &&
            entry.label === TASK_PAGE_WORDS.markDoneForThem,
        )
        .onSelect(),
    );
    expect(state.markDone).toHaveBeenCalled();
  });

  it("gives a member's done task Copy link and Send in chat in its ⋯ (#8187)", async () => {
    state.page = ready({ status: "COMPLETED", stored_status: "COMPLETED" });
    await draw();
    const menu = tree!.root.findByType(HeaderMenu);
    expect(
      menu.props.entries.map((entry: { label?: string }) => entry.label),
    ).toEqual([TASK_PAGE_WORDS.copyLink, COMPOSER_CARD_WORDS.sendInChat]);
  });

  it("starts a thread with the task attached, last before the deletes (#7997)", async () => {
    askAccess.current = "yes";
    try {
      state.page = ready({ status: "TODO", stored_status: "TODO" });
      await draw();
      const menu = tree!.root.findByType(HeaderMenu);
      const rows = menu.props.entries as (
        string | { label: string; onSelect: () => void }
      )[];
      expect(
        rows.map((entry) => (typeof entry === "string" ? entry : entry.label)),
      ).toEqual([
        TASK_PAGE_WORDS.start,
        TASK_PAGE_WORDS.copyLink,
        COMPOSER_CARD_WORDS.sendInChat,
        ASK_ROW_COPY.ask_here,
      ]);
      const ask = rows.find(
        (entry) =>
          typeof entry !== "string" && entry.label === ASK_ROW_COPY.ask_here,
      ) as { onSelect: () => void };
      act(() => ask.onSelect());
      expect(startThread).toHaveBeenCalledWith({
        from: { kind: "task", id: "t-1" },
      });
      expect(state.pushed).toContain(askThreadPath("t-new"));
    } finally {
      askAccess.current = "no";
    }
  });

  it("gives a member Copy link and Send in chat beside Start (#7897, #8187)", async () => {
    state.page = ready({ status: "TODO", stored_status: "TODO" });
    await draw();
    const menu = tree!.root.findByType(HeaderMenu);
    expect(
      menu.props.entries.map((entry: { label?: string }) => entry.label),
    ).toEqual([
      TASK_PAGE_WORDS.start,
      TASK_PAGE_WORDS.copyLink,
      COMPOSER_CARD_WORDS.sendInChat,
    ]);
  });

  it("gives whoever may change the task Edit, which pushes its form (#7008)", async () => {
    state.page = ready({});
    await draw();
    await openMore();
    expect(labelled(TASK_PAGE_WORDS.edit)).toHaveLength(0);
    act(() => tree?.unmount());
    state.page = ready({}, {}, { viewerId: "me", canManage: true });
    await draw();
    await openMore();
    await press(TASK_PAGE_WORDS.edit);
    expect(state.pushed).toContain("/task-edit?id=t-1");
  });

  it("puts Edit first in the menu when the bar has a choice, and never in both (#9140)", async () => {
    state.page = ready({}, {}, { viewerId: "me", canManage: true });
    await draw();
    expect(labelled(TASK_PAGE_WORDS.markDone)).toHaveLength(1);
    expect(labelled(TASK_PAGE_WORDS.edit)).toHaveLength(0);
    await openMore();
    expect(menuRows()[0]).toBe(TASK_PAGE_WORDS.edit);
  });

  it("gives Edit the bar when there is no choice to make, and keeps it out of the menu (#9140)", async () => {
    // One of many given it: each is nudged from their own row.
    state.page = ready(
      { assignee_id: "sam", group_id: "g-1" },
      {},
      { viewerId: "me", canManage: true },
    );
    await draw();
    expect(labelled(TASK_PAGE_WORDS.edit)).toHaveLength(1);
    await openMore();
    expect(menuRows()).toContain(TASK_PAGE_WORDS.duplicate);
    expect(menuRows()).not.toContain(TASK_PAGE_WORDS.edit);
    await press(TASK_PAGE_WORDS.edit);
    expect(state.pushed).toEqual(["/task-edit?id=t-1"]);
  });

  it("says a stored link that won't open as its text", async () => {
    state.page = ready(
      {},
      {
        handedIn: {
          line: "You marked it done today",
          photos: [],
          link: { text: "drive.google.com/x", opens: null },
          note: null,
        },
      },
    );
    await draw();
    expect(screenText(tree!)).toContain(
      "drive.google.com/x · not a working link",
    );
    expect(labelled("drive.google.com/x")).toHaveLength(0);
  });

  const handedInPhotos = () =>
    ready(
      { proof_kind: "photo" },
      {
        handedIn: {
          line: "You marked it done today",
          photos: [
            {
              id: "p-1",
              kind: "proof",
              storage_path: "t-1/p-1.jpg",
              url: "https://files.example/p-1",
            },
            {
              id: "p-2",
              kind: "proof",
              storage_path: "t-1/p-2.jpg",
              url: "https://files.example/p-2",
            },
          ],
          link: null,
          note: null,
        },
      },
    );
  const viewers = () =>
    tree!.root.findAll(
      (node) =>
        node.props.testID === "photo-viewer" && typeof node.type === "string",
    );

  it("opens a handed-in photo full size, with the task's title and Save (#6770)", async () => {
    state.page = handedInPhotos();
    await draw();
    expect(viewers()).toHaveLength(0);
    await press(TASK_PAGE_WORDS.proofPhoto(2, 2));
    expect(viewers()).toHaveLength(1);
    const text = screenText(tree!);
    expect(text).toContain("2 of 2");
    await press("Save to Photos");
    expect(state.saved).toEqual([
      { id: "p-2", url: "https://fresh.example/p-2" },
    ]);
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Saved to Photos" }),
    );
    // Copy Image takes the photo shown, at the same fresh link (#8634).
    await press("Copy Image");
    expect(state.copied).toEqual([
      { id: "p-2", url: "https://fresh.example/p-2" },
    ]);
    await press(TASK_PAGE_WORDS.proofPhoto(1, 2));
    expect(screenText(tree!)).toContain("1 of 2");
    await press("Close this photo");
    expect(viewers()).toHaveLength(0);
  });

  it("draws no Save on a build without the media library", async () => {
    state.canSave = false;
    state.page = handedInPhotos();
    await draw();
    await press(TASK_PAGE_WORDS.proofPhoto(1, 2));
    expect(viewers()).toHaveLength(1);
    expect(labelled("Save to Photos")).toHaveLength(0);
  });

  it("lets the member tick a step, struck once done, with no add or remove (#7914)", async () => {
    state.page = ready(
      {},
      {
        steps: {
          rows: [
            { id: "s-1", title: "Rinse the bins", done: true },
            { id: "s-2", title: "Sweep the porch", done: false },
          ],
          canTick: true,
          canEdit: false,
          full: false,
        },
      },
    );
    await draw();
    await press("Sweep the porch");
    expect(state.tick).toHaveBeenCalledWith(
      { taskId: "t-1", subtaskId: "s-2", done: true },
      expect.anything(),
    );
    expect(labelled(TASK_PAGE_WORDS.removeStep("Rinse the bins"))).toEqual([]);
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === TASK_PAGE_WORDS.addStep,
      ),
    ).toEqual([]);
  });

  it("lets an exec add a step from the keyboard and remove one (#7914)", async () => {
    state.page = ready(
      {},
      {
        steps: {
          rows: [{ id: "s-1", title: "Rinse the bins", done: false }],
          canTick: true,
          canEdit: true,
          full: false,
        },
      },
      { viewerId: "exec", canManage: true },
    );
    await draw();
    const [field] = tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === TASK_PAGE_WORDS.addStep &&
        typeof node.props.onChangeText === "function",
    );
    await act(async () => field!.props.onChangeText("Sweep the porch"));
    const [typed] = tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === TASK_PAGE_WORDS.addStep &&
        typeof node.props.onSubmitEditing === "function",
    );
    await act(async () => typed!.props.onSubmitEditing());
    expect(state.addStep).toHaveBeenCalledWith(
      { taskId: "t-1", title: "Sweep the porch" },
      expect.anything(),
    );
    await press(TASK_PAGE_WORDS.removeStep("Rinse the bins"));
    expect(state.removeStep).toHaveBeenCalledWith(
      "t-1",
      expect.objectContaining({ id: "s-1", title: "Rinse the bins" }),
      expect.anything(),
    );
  });

  it("says a task that is gone is gone", async () => {
    state.page = { status: "gone" };
    await draw();
    expect(screenText(tree!)).toContain("This task isn't available");
  });
});
