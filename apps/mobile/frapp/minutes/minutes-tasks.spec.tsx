import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MinutesTasks as Tasks } from "@repo/hooks/event-minutes";
import { handedActionItemTask } from "../events/suggestion-change";

/**
 * Every task a meeting made, on a page of its own (#9147), web's
 * `MinutesTasks` (`apps/web/frapp/minutes/minutes-tasks.tsx`). How they are
 * sorted is `minutesTasksView`'s; these pin what is drawn and what each press
 * asks for.
 */
const state = vi.hoisted(() => ({
  push: vi.fn(),
  toast: vi.fn(),
  make: vi.fn(),
}));
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({ back: vi.fn(), push: state.push }),
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/ui/phone/toast")>()),
  toast: state.toast,
  errorToast: (said: object) => state.toast({ ...said, tone: "error" }),
}));
// The task finder's chapter: its people, read as the app reads them.
vi.mock("@repo/hooks/task-who-finder", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/task-who-finder")>();
  const { buildWhoDirectory } = await import("@repo/hooks/task-who-picker");
  const directory = buildWhoDirectory({
    viewerUserId: null,
    members: [
      { user_id: "u2", display_name: "Tess Vaughn", role_ids: [] },
      { user_id: "u3", display_name: "Sam Whitlock", role_ids: [] },
    ],
  });
  return {
    ...real,
    useTaskWhoChoices: (options: { sets?: boolean; chapter?: boolean } = {}) =>
      real.taskWhoChoicesIn(directory, options),
  };
});
vi.mock("@repo/hooks/use-meetings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-meetings")>()),
  useMakeActionItemTask: () => ({ mutateAsync: state.make, isPending: false }),
}));
// Ticking one's own task is `task-ticks`'s own spec's.
vi.mock("@repo/hooks/minutes-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/minutes-page")>()),
  useYoursBoxes: () => () => "open",
}));
vi.mock("@/frapp/chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("@repo/hooks", async () => {
  const names = await vi.importActual<
    typeof import("@repo/hooks/display-names")
  >("@repo/hooks/display-names");
  return {
    ...names,
    useChapterAccent: () => null,
    useCurrentChapter: () => ({ data: undefined }),
    useMemberDisplayNames: () => ({
      avatarTintFor: () => null,
      avatarFor: () => null,
      nameFor: (id: string) =>
        ({ u2: "Tess Vaughn", u3: "Sam Whitlock" })[id] ?? id,
      byId: {},
    }),
  };
});

import { WHO_FINDER_WORDS } from "@repo/hooks/event-who-choices";
import { AI_SUGGESTION_COPY, MINUTES_PAGE_COPY } from "@repo/validation";
import { MinutesTasks } from "@/frapp/minutes/minutes-tasks";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

type Read = Parameters<typeof MinutesTasks>[0]["tasks"];

function task(
  index: number,
  title: string,
  status: "done" | "todo" | "overdue" | null,
  meta: string,
  mine = false,
  taskId: string | null = null,
) {
  return {
    index,
    title,
    meta,
    status,
    faces: [],
    mine,
    taskId,
    item: { text: title, owner_user_id: null, due_date: null },
    makeable: false,
  };
}

const TASKS: Tasks = {
  total: 7,
  open: [
    task(3, "Send the budget", "overdue", "Cy · Overdue", true, "t3"),
    task(4, "Book the hall", "todo", "Ben · Due Friday, December 11"),
    task(5, "Order shirts", "todo", "Dee"),
    task(6, "Call the caterer", "todo", "Eve"),
    task(7, "Print programs", "todo", "Flo"),
  ],
  overdue: 1,
  done: [task(8, "Book the DJ", "done", "Ada", true)],
  notTasks: [task(9, "Think about spring", null, "Unassigned · Suggested")],
  mine: 2,
};

/** As an officer who may give tasks reads them (#6062). */
const makeable = (): Read => ({
  status: "ready",
  ...TASKS,
  notTasks: TASKS.notTasks.map((row) => ({ ...row, makeable: true })),
});

describe("a meeting's tasks on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (tasks: Read = { status: "ready", ...TASKS }) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <MinutesTasks meetingId="m1" tasks={tasks} />
        </FrappUi>,
      );
    });
  };
  const labelled = (label: string) =>
    tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onPress === "function",
    );
  const press = async (label: string) => {
    const [target] = labelled(label);
    expect(target, label).toBeDefined();
    await act(async () => target!.props.onPress());
  };

  it("lists Open with how many are overdue, Done, then not tasks, three at a time", async () => {
    await draw();
    let text = screenText(tree!);
    expect(text).toContain("5 · 1 overdue");
    expect(text).toContain("Send the budget");
    expect(text).not.toContain("Print programs");
    expect(text).toContain("Unassigned · Suggested");
    await press(MINUTES_PAGE_COPY.showAll(5));
    text = screenText(tree!);
    expect(text).toContain("Print programs");
    // A row the marks give its task opens it; one without doesn't.
    await press("Send the budget, Cy · Overdue");
    expect(state.push).toHaveBeenCalledWith("/task?id=t3");
    expect(labelled("Book the DJ, Ada")).toEqual([]);
  });

  it("reads Not tasks yet rows only, for a member who can't give tasks (#6062)", async () => {
    await draw();
    expect(screenText(tree!)).toContain("Think about spring");
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.label ===
          MINUTES_PAGE_COPY.tasks.assignLabel("Think about spring"),
      ),
    ).toEqual([]);
  });

  it("assigns a Not tasks yet row to the people ticked once the finder closes (#6062)", async () => {
    state.make.mockResolvedValue({
      index: 9,
      task: { id: "t9", who: { assignee_ids: ["u3"] } },
    });
    await draw(makeable());
    const label = MINUTES_PAGE_COPY.tasks.assignLabel("Think about spring");
    await press(`${label}, ${MINUTES_PAGE_COPY.tasks.assign}`);
    const sam = tree!.root.findAll(
      (node) =>
        node.props.accessibilityRole === "checkbox" &&
        typeof node.props.onPress === "function" &&
        node.props.accessibilityLabel === "Sam Whitlock",
    );
    await act(async () => sam[0]!.props.onPress());
    // A tick alone sends nothing: several can be picked first.
    expect(state.make).not.toHaveBeenCalled();
    const done = tree!.root.find(
      (node) =>
        node.props.label === WHO_FINDER_WORDS.done &&
        node.props.variant === "main",
    );
    await act(async () => done.props.onPress());
    expect(state.make).toHaveBeenCalledWith({
      meetingId: "m1",
      index: 9,
      body: { text: "Think about spring", assignee_ids: ["u3"] },
    });
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: AI_SUGGESTION_COPY.created,
      }),
    );
  });

  it("makes nothing when Assign is left without Done, and offers it only on Not tasks yet (#6062)", async () => {
    await draw(makeable());
    // Rows already a task offer neither.
    expect(
      labelled(MINUTES_PAGE_COPY.tasks.makeTaskOf("Send the budget")),
    ).toEqual([]);
    const label = MINUTES_PAGE_COPY.tasks.assignLabel("Think about spring");
    await press(`${label}, ${MINUTES_PAGE_COPY.tasks.assign}`);
    const sam = tree!.root.findAll(
      (node) =>
        node.props.accessibilityRole === "checkbox" &&
        typeof node.props.onPress === "function" &&
        node.props.accessibilityLabel === "Sam Whitlock",
    );
    await act(async () => sam[0]!.props.onPress());
    const bubble = tree!.root.find(
      (node) =>
        node.props.label === label &&
        "at" in node.props &&
        typeof node.props.onClose === "function",
    );
    await act(async () => bubble.props.onClose());
    expect(state.make).not.toHaveBeenCalled();
  });

  it("opens Make a task from the row's button as New task's own screen (#6062)", async () => {
    await draw(makeable());
    await press(MINUTES_PAGE_COPY.tasks.makeTaskOf("Think about spring"));
    expect(state.push).toHaveBeenCalledWith("/task-new?item=1");
    expect(handedActionItemTask()).toMatchObject({
      meetingId: "m1",
      row: { index: 9, item: { text: "Think about spring" } },
    });
  });

  it("shows Mine from the word beside Open, and everyone's again", async () => {
    await draw();
    const whose = MINUTES_PAGE_COPY.tasks.whose;
    const pick = async (now: string, next: string) => {
      await press(`${whose}, ${now}`);
      const row = tree!.root.find(
        (node) =>
          node.props.accessibilityRole === "radio" &&
          String(node.props.accessibilityLabel ?? "").startsWith(next) &&
          typeof node.props.onPress === "function",
      );
      await act(async () => row.props.onPress());
    };
    await pick("All", "Mine");
    expect(screenText(tree!)).toContain("Book the DJ");
    expect(screenText(tree!)).not.toContain("Book the hall");
    await pick("Mine", "All");
    expect(screenText(tree!)).toContain("Book the hall");
  });

  it("shows none of them until their marks are read, and says when they didn't load", async () => {
    await draw({ status: "loading" });
    expect(screenText(tree!)).toBe("");
    act(() => tree!.unmount());
    const retry = vi.fn();
    await draw({ status: "error", error: null, retrying: false, retry });
    expect(screenText(tree!)).toContain(MINUTES_PAGE_COPY.tasks.cantLoad);
  });

  it("says so where the minutes asked for nothing", async () => {
    await draw({
      status: "ready",
      total: 0,
      open: [],
      overdue: 0,
      done: [],
      notTasks: [],
      mine: 0,
    });
    expect(screenText(tree!)).toContain(MINUTES_PAGE_COPY.tasks.none);
  });
});
