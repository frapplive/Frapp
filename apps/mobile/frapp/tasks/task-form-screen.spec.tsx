import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OpenedTask } from "@repo/ui/phone/task-card";

/**
 * New task and Edit on the phone (R15Calendar, "New task on the phone: a
 * row opens its own picker"; 3A9, #7008), web's `tasks/task-form.tsx` as a
 * pushed screen. What the draft does is `@repo/chat-core/task-form`'s,
 * specified where it lives; these pin what the screen draws and sends.
 */
const state = vi.hoisted(() => ({
  permissions: ["tasks:create", "tasks:manage", "members:view"] as string[],
  createTask: vi.fn(),
  createOpenTask: vi.fn(),
  updateTask: vi.fn(),
  updateOpenTask: vi.fn(),
  postingPage: { status: "loading" } as unknown,
  toasts: [] as { line: string; track?: string; lasting?: boolean }[],
  make: vi.fn(),
}));
// Make a task over the action-item route (#6062).
vi.mock("@repo/hooks/use-meetings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-meetings")>()),
  useMakeActionItemTask: () => ({ mutateAsync: state.make, isPending: false }),
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@sentry/react-native", () => ({ captureException: vi.fn() }));
vi.mock("@/frapp/chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("@repo/hooks/use-chapter-accent", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chapter-accent")>()),
  useChapterAccent: () => null,
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => "u1",
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
// A .tsx file, which the package path can't name.
vi.mock(
  "../../../../packages/hooks/src/use-frapp-client",
  async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    useActiveChapterId: () => "ch1",
  }),
);
vi.mock("@repo/hooks/use-now", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-now")>()),
  useNow: () => Date.now(),
}));
vi.mock("@repo/hooks/use-event-types", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-event-types")>()),
  useEventTypes: () => ({ data: [] }),
}));
vi.mock("@repo/hooks/use-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-events")>()),
  useCreateEvent: () => ({ mutateAsync: vi.fn() }),
  useUpdateEvent: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@repo/hooks/use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-tasks")>()),
  useCreateTask: () => ({ mutateAsync: state.createTask }),
  useUpdateTask: () => ({ mutateAsync: state.updateTask }),
}));
vi.mock("@repo/hooks/use-open-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-open-tasks")>()),
  useCreateOpenTask: () => ({ mutateAsync: state.createOpenTask }),
  useUpdateOpenTask: () => ({ mutateAsync: state.updateOpenTask }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  // The card a conversation's New task puts in the box names its person.
  useMemberDisplayNames: () => ({
    nameFor: () => "",
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks/posting-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/posting-page")>()),
  usePostingPage: () => state.postingPage,
}));
vi.mock("@repo/hooks/use-who-directory", () => ({
  useWhoDirectory: () => ({
    followers: [{ entry: "role:exec", kind: "role", name: "Exec", count: 4 }],
  }),
}));
// The task finder's chapter (2026-12-17): its people, read as the app reads them.
vi.mock("@repo/hooks/task-who-finder", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/task-who-finder")>();
  const { buildWhoDirectory } = await import("@repo/hooks/task-who-picker");
  const directory = buildWhoDirectory({
    viewerUserId: null,
    members: [
      {
        user_id: "u2",
        display_name: "Sam Ortiz",
        role_ids: ["r-act", "r-rush"],
      },
      { user_id: "u1", display_name: "Alex Rivera", role_ids: ["r-act"] },
      // Everyone leaves these four out (#8816).
      { user_id: "u4", display_name: "Theo Grant", role_ids: ["r-alum"] },
      { user_id: "u5", display_name: "Nina Hart", role_ids: ["r-alum"] },
      {
        user_id: "u6",
        display_name: "Omar Reed",
        role_ids: ["r-act", "r-abroad"],
      },
      { user_id: "u7", display_name: "Quinn Ash", role_ids: [] },
    ],
    roles: [
      { id: "r-rush", name: "Rush Chair", display_order: 1 },
      {
        id: "r-act",
        name: "Actives",
        system_key: "MEMBER",
        display_order: 2,
      },
      {
        id: "r-alum",
        name: "Alumni",
        system_key: "ALUMNI",
        display_order: 3,
        included_in_tasks: false,
      },
      {
        id: "r-abroad",
        name: "Studying abroad",
        display_order: 4,
        included_in_tasks: false,
      },
      {
        id: "r-leave",
        name: "On leave",
        display_order: 5,
        included_in_tasks: false,
      },
    ],
  });
  return {
    ...real,
    useTaskWhoChoices: (options: { sets?: boolean; chapter?: boolean } = {}) =>
      real.taskWhoChoicesIn(directory, options),
  };
});
vi.mock("@repo/hooks/event-who-choices", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/event-who-choices")>();
  const members = [
    { user_id: "u2", display_name: "Sam Ortiz" },
    { user_id: "u1", display_name: "Alex Rivera" },
  ];
  return {
    ...real,
    useWhoChoices: () => ({
      ...real.whoChoicesFrom([], [], members, {
        people: true,
        roles: false,
        rolesLoaded: true,
        tiersLoaded: true,
      }),
      loading: false,
      failed: false,
    }),
  };
});
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(
    (message: { line: string; track?: string; lasting?: boolean }) =>
      state.toasts.push(message),
  ),
}));

import { TASK_FORM_LABELS, TASK_FORM_WORDS } from "@repo/chat-core/task-form";
import {
  REPEAT_MENU_WORDS,
  REPEAT_PANEL_WORDS,
} from "@repo/chat-core/repeat-panel";
import { CONTROL_WORDS, TASK_AUDIENCE_COPY } from "@repo/validation";
import { EVERYONE_IN_CHAPTER } from "@repo/hooks/task-who-picker";
import { PickRow } from "@/frapp/calendar/form-rows";
import { WhenRow } from "@/frapp/calendar/when-row";
import { Popover } from "@repo/ui/phone/popover";
import { Sheet } from "@repo/ui/phone/sheet";
import { forgetCreateDrafts } from "@repo/hooks/create-drafts";
import { toTaskRow } from "@repo/hooks/task-page";
import { POSTING_PAGE_WORDS } from "@repo/hooks/posting-page";
import {
  EditTaskScreen,
  PostingEditScreen,
  NewTaskScreen,
  ActionItemTaskScreen,
  SuggestionTaskScreen,
} from "@/frapp/tasks/task-form-screen";
import type { TaskSuggestionEdits } from "@repo/hooks/use-ai-suggestions";
import { AI_SUGGESTION_COPY } from "@repo/validation";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText, spokenTitle } from "@/test/screen-text";

describe("New task and Edit on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  const onClose = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    forgetCreateDrafts();
    state.permissions = ["tasks:create", "tasks:manage", "members:view"];
    state.createTask.mockImplementation(async () => ({ id: "t1" }));
    state.createOpenTask.mockImplementation(async () => ({ id: "o1" }));
    state.updateTask.mockImplementation(async () => ({ id: "t1" }));
    state.toasts = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (node: React.ReactElement) => {
    await act(async () => {
      tree = create(<FrappUi>{node}</FrappUi>);
    });
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const named = (label: string) =>
    pressables().find((node) => node.props.accessibilityLabel === label);
  const press = async (label: string) => {
    const node = named(label);
    if (!node) throw new Error(`No button "${label}"`);
    await act(async () =>
      node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };
  const pressRow = async (start: string) => {
    const node = pressables().find((each) =>
      (each.props.accessibilityLabel as string | undefined)?.startsWith(
        `${start}, `,
      ),
    );
    if (!node) throw new Error(`No row "${start}"`);
    await act(async () => node.props.onPress());
  };
  const type = async (label: string, words: string) => {
    const node = tree!.root
      .findAll((each) => (each.type as unknown) === "TextInput")
      .find((each) => each.props.accessibilityLabel === label);
    if (!node) throw new Error(`No field "${label}"`);
    await act(async () => node.props.onChangeText(words));
  };
  /** What a row says it holds; null while the row isn't drawn. */
  const rowValue = (title: string) =>
    (
      pressables()
        .map((each) => each.props.accessibilityLabel as string | undefined)
        .find((label) => label?.startsWith(`${title}, `)) ?? null
    )?.slice(title.length + 2) ?? null;
  const give = () => named(TASK_FORM_LABELS.give)!;
  /** A tap outside an open bubble puts it away. */
  const closeBubble = async () => {
    const outside = pressables().find(
      (node) => node.props.accessibilityLabel === CONTROL_WORDS.close,
    );
    if (outside) await act(async () => outside.props.onPress());
  };
  /** Picks a line of the open Repeats menu. */
  const pickInMenu = async (key: string) => {
    const list = tree!.root.find(
      (node) =>
        typeof node.props.onPick === "function" &&
        Array.isArray(node.props.options),
    );
    await act(async () => list.props.onPick(key));
  };
  const titleField = () =>
    tree!.root
      .findAll((each) => (each.type as unknown) === "TextInput")
      .find((each) => each.props.accessibilityLabel === TASK_FORM_LABELS.name)!;
  const sheets = () =>
    tree!.root.findAll((node) => node.type === Sheet && node.props.open);

  describe("every picker opens beside its row, never a sheet (#7976)", () => {
    it("opens People's search right under the row", async () => {
      await draw(<NewTaskScreen onClose={onClose} />);
      await pressRow(TASK_FORM_LABELS.people);
      expect(sheets()).toHaveLength(0);
      const bubble = tree!.root.find(
        (node) => node.type === Popover && node.props.at !== null,
      );
      expect(bubble.props.label).toBe(TASK_FORM_LABELS.people);
      // Its list is drawn in the bubble's layer, over the form.
      expect(named("Sam Ortiz")).toBeDefined();
    });

    it("opens Repeats as a short menu, with Custom for the whole panel", async () => {
      await draw(<NewTaskScreen onClose={onClose} />);
      await pressRow(TASK_FORM_LABELS.repeats);
      expect(sheets()).toHaveLength(0);
      const list = tree!.root.find(
        (node) =>
          typeof node.props.onPick === "function" &&
          Array.isArray(node.props.options),
      );
      const labels = (list.props.options as { label: string }[]).map(
        (option) => option.label,
      );
      expect(labels[0]).toBe("Does not repeat");
      expect(labels.at(-1)).toBe(REPEAT_MENU_WORDS.custom);
      await pickInMenu("CUSTOM");
      // Custom grows the same bubble into the panel.
      expect(
        tree!.root.findAll(
          (node) =>
            node.props.label === REPEAT_PANEL_WORDS.unit &&
            typeof node.props.onChange === "function",
        ),
      ).not.toHaveLength(0);
      expect(sheets()).toHaveLength(0);
    });

    it("opens Due as one bubble with its day, its time and No due date", async () => {
      await draw(<NewTaskScreen onClose={onClose} />);
      await pressRow(TASK_FORM_LABELS.due);
      expect(sheets()).toHaveLength(0);
      const due = tree!.root.find((node) => node.type === WhenRow);
      await act(async () => due.props.onDay("2026-12-18"));
      expect(screenText(tree!)).toContain(TASK_FORM_LABELS.clearDue);
    });

    it("takes a due time off and keeps the day (#7976)", async () => {
      await draw(<NewTaskScreen onClose={onClose} />);
      await pressRow(TASK_FORM_LABELS.due);
      const when = () => tree!.root.find((node) => node.type === WhenRow);
      await act(async () => when().props.onDay("2026-12-18"));
      await act(async () => when().props.onTime("18:30"));
      expect(screenText(tree!)).toContain(TASK_FORM_LABELS.clearTime);
      await press(TASK_FORM_LABELS.clearTime);
      expect(when().props.day).toBe("2026-12-18");
      expect(when().props.time).toBeNull();
    });

    it("types Details on the card, which grows a line at a time", async () => {
      await draw(<NewTaskScreen onClose={onClose} />);
      await type(TASK_FORM_LABELS.details, "Bins go out by 8\nBoth of them");
      expect(sheets()).toHaveLength(0);
      const [name, details] = tree!.root.findAll(
        (node) => (node.type as unknown) === "TextInput",
      );
      expect(details!.props.value).toBe("Bins go out by 8\nBoth of them");
      // A name wraps and never breaks.
      await type(TASK_FORM_LABELS.name, "Take out\nthe bins");
      expect(name!.props.value).toBe("Take out the bins");
    });

    it("puts the cursor in the name only on a blank New task", async () => {
      await draw(<NewTaskScreen onClose={onClose} />);
      expect(titleField().props.autoFocus).toBe(true);
    });
  });

  it("draws the board's rows in its order, under Cancel, the title and Give", async () => {
    // A chapter that says "merits" (#7551) reads its word on the row.
    pointWords.current = { point: "merit", points: "merits" };
    await draw(<NewTaskScreen onClose={onClose} />);
    const text = screenText(tree!);
    expect(spokenTitle(tree!)).toBe(TASK_FORM_LABELS.newTitle);
    expect(named("Cancel")).toBeDefined();
    const order = [
      TASK_FORM_LABELS.people,
      TASK_FORM_LABELS.due,
      TASK_FORM_LABELS.repeats,
      TASK_FORM_LABELS.proof,
      "Merits",
    ].map((words) => text.indexOf(words));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(text).not.toContain("Points");
    pointWords.current = { point: "point", points: "points" };
  });

  it("draws Steps, From and Up for grabs, and sends a step and From (#7897)", async () => {
    await draw(<NewTaskScreen onClose={onClose} />);
    const text = screenText(tree!);
    const order = [
      TASK_FORM_LABELS.people,
      TASK_FORM_LABELS.from,
      TASK_FORM_LABELS.upForGrabs,
    ].map((words) => text.indexOf(words));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    await type(TASK_FORM_LABELS.name, "Take out the recycling");
    await pressRow(TASK_FORM_LABELS.people);
    await press("Sam Ortiz");
    await closeBubble();
    const from = tree!.root.find(
      (node) =>
        node.props.title === TASK_FORM_LABELS.from &&
        typeof node.props.onChange === "function",
    );
    await act(async () => from.props.onChange("role:exec"));
    // Steps are typed in place, no sheet (#7976).
    await type(TASK_FORM_LABELS.addStep, "Rinse the bins");
    const field = tree!.root
      .findAll((each) => (each.type as unknown) === "TextInput")
      .find(
        (each) => each.props.accessibilityLabel === TASK_FORM_LABELS.addStep,
      )!;
    await act(async () => field.props.onSubmitEditing());
    await press(TASK_FORM_LABELS.give);
    expect(state.createTask).toHaveBeenCalledWith({
      title: "Take out the recycling",
      assignee_id: "u2",
      subtasks: ["Rinse the bins"],
      followed_by: "role:exec",
    });
  });

  it("gives a role picked in People a copy each, in place of the people (2026-12-17)", async () => {
    await draw(<NewTaskScreen onClose={onClose} />);
    await type(TASK_FORM_LABELS.name, "Table at the activities fair");
    await pressRow(TASK_FORM_LABELS.people);
    await press("Sam Ortiz");
    expect(screenText(tree!)).toContain("Roles and tiers");
    await press("Rush Chair");
    await closeBubble();
    expect(screenText(tree!)).toContain("Everyone in Rush Chair");
    await press(TASK_FORM_LABELS.give);
    expect(state.createTask).toHaveBeenCalledWith({
      title: "Table at the activities fair",
      audience: "everyone",
      audience_role_id: "r-rush",
    });
  });

  describe("whom Everyone leaves out (#8816)", () => {
    const { leftOut, addLeftOutNamed, removePerson } = TASK_FORM_LABELS;
    const forEveryone = async () => {
      await draw(<NewTaskScreen onClose={onClose} />);
      await type(TASK_FORM_LABELS.name, "House dues");
      await pressRow(TASK_FORM_LABELS.people);
      await press(EVERYONE_IN_CHAPTER);
      await closeBubble();
    };

    it("lists each left-out role, and none that nobody holds", async () => {
      await draw(<NewTaskScreen onClose={onClose} />);
      expect(rowValue(leftOut)).toBeNull();
      act(() => tree?.unmount());
      await forEveryone();
      expect(rowValue(TASK_FORM_LABELS.people)).toBe("Everyone");
      expect(rowValue(leftOut)).toBe("Alumni, Studying abroad, No base role");
      expect(screenText(tree!)).toContain(TASK_AUDIENCE_COPY.eachHint(2));
      await press(TASK_FORM_LABELS.give);
      expect(state.createTask).toHaveBeenCalledWith({
        title: "House dues",
        audience: "everyone",
      });
    });

    it("adds Alumni in the bubble under the row, counts them, and puts them back", async () => {
      await forEveryone();
      await pressRow(leftOut);
      expect(sheets()).toHaveLength(0);
      const bubble = tree!.root.find(
        (node) => node.type === Popover && node.props.at !== null,
      );
      expect(bubble.props.label).toBe(leftOut);
      await press(addLeftOutNamed("Alumni"));
      expect(rowValue(TASK_FORM_LABELS.people)).toBe("Everyone, Alumni 2");
      expect(rowValue(leftOut)).toBe("Studying abroad, No base role");
      expect(screenText(tree!)).toContain(TASK_AUDIENCE_COPY.eachHint(4));
      await press(removePerson("Alumni"));
      expect(rowValue(TASK_FORM_LABELS.people)).toBe("Everyone");
      expect(rowValue(leftOut)).toBe("Alumni, Studying abroad, No base role");
      await press(addLeftOutNamed("Alumni"));
      await press(addLeftOutNamed("No base role"));
      await closeBubble();
      await press(TASK_FORM_LABELS.give);
      expect(state.createTask).toHaveBeenCalledWith({
        title: "House dues",
        audience: "everyone",
        audience_also_role_ids: ["r-alum"],
        audience_also_no_base_role: true,
      });
    });

    it("puts it up for grabs to anyone in the chapter, and whom it adds", async () => {
      await draw(<NewTaskScreen onClose={onClose} />);
      await type(TASK_FORM_LABELS.name, "House dues");
      const grabs = tree!.root.find(
        (node) =>
          node.props.label === TASK_FORM_LABELS.upForGrabs &&
          typeof node.props.onCheckedChange === "function",
      );
      // Dashed is anybody's to take.
      const box = () => tree!.root.findByType(OpenedTask).props.box;
      expect(box()).toBe("open");
      await act(async () => grabs.props.onCheckedChange(true));
      expect(box()).toBe("free");
      const at = new Date();
      at.setDate(at.getDate() + 3);
      const day = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
      await pressRow(TASK_FORM_LABELS.due);
      const when = tree!.root.find((node) => node.type === WhenRow);
      await act(async () => when.props.onDay(day));
      await closeBubble();
      await pressRow(leftOut);
      await press(addLeftOutNamed("Alumni"));
      await closeBubble();
      expect(screenText(tree!)).toContain(TASK_AUDIENCE_COPY.someoneHint(4));
      await press(TASK_FORM_LABELS.give);
      expect(state.createOpenTask).toHaveBeenCalledWith({
        title: "House dues",
        due_date: day,
        also_role_ids: ["r-alum"],
      });
    });

    it("isn't drawn for a role or a person, and a named alum gets their task", async () => {
      await draw(<NewTaskScreen onClose={onClose} />);
      await type(TASK_FORM_LABELS.name, "House dues");
      await pressRow(TASK_FORM_LABELS.people);
      await press("Alumni");
      expect(rowValue(TASK_FORM_LABELS.people)).toBe("Everyone in Alumni");
      expect(rowValue(leftOut)).toBeNull();
      expect(screenText(tree!)).toContain(TASK_AUDIENCE_COPY.eachHint(2));
      await press("Theo Grant");
      await closeBubble();
      expect(rowValue(leftOut)).toBeNull();
      await press(TASK_FORM_LABELS.give);
      expect(state.createTask).toHaveBeenCalledWith({
        title: "House dues",
        assignee_id: "u4",
      });
    });

    it("says why the server refused who it was for", async () => {
      state.createTask.mockRejectedValueOnce({
        statusCode: 400,
        message: "Everyone is left out of tasks right now",
      });
      await forEveryone();
      await press(TASK_FORM_LABELS.give);
      expect(JSON.stringify(state.toasts)).toContain(
        "Everyone is left out of tasks right now.",
      );
      expect(onClose).not.toHaveBeenCalled();
    });
  });

  it("keeps a step still being typed when Give is pressed (#7976)", async () => {
    await draw(<NewTaskScreen onClose={onClose} />);
    await type(TASK_FORM_LABELS.name, "Take out the recycling");
    await pressRow(TASK_FORM_LABELS.people);
    await press("Sam Ortiz");
    await closeBubble();
    // Typed, never Return: the header's press must not drop it.
    await type(TASK_FORM_LABELS.addStep, "Rinse the bins");
    await press(TASK_FORM_LABELS.give);
    expect(state.createTask).toHaveBeenCalledWith(
      expect.objectContaining({ subtasks: ["Rinse the bins"] }),
    );
  });

  it("puts a task up for grabs only with a day, and only for a manager", async () => {
    await draw(<NewTaskScreen onClose={onClose} />);
    await type(TASK_FORM_LABELS.name, "Pick up the keg");
    const grabs = tree!.root.find(
      (node) =>
        node.props.label === TASK_FORM_LABELS.upForGrabs &&
        typeof node.props.onCheckedChange === "function",
    );
    await act(async () => grabs.props.onCheckedChange(true));
    // Nobody picked is the whole chapter: Give can be pressed.
    expect(give().props.accessibilityHint).toBeUndefined();
    expect(rowValue(TASK_FORM_LABELS.people)).toBe(TASK_AUDIENCE_COPY.anyone);
    expect(screenText(tree!)).toContain(TASK_AUDIENCE_COPY.someoneHint(2));
    await press(TASK_FORM_LABELS.give);
    expect(state.createOpenTask).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain(TASK_FORM_WORDS.grabsNeedsDue);
    act(() => tree?.unmount());
    state.permissions = ["tasks:create", "members:view"];
    await draw(<NewTaskScreen onClose={onClose} />);
    // The kept draft still says how many may claim it, so ask for the switch.
    expect(
      tree!.root.findAll(
        (node) => node.props.label === TASK_FORM_LABELS.upForGrabs,
      ),
    ).toHaveLength(0);
  });

  it("keeps Give greyed until there is a name and someone it's for", async () => {
    await draw(<NewTaskScreen onClose={onClose} />);
    expect(give().props.accessibilityHint).toBe(TASK_FORM_WORDS.needsTitle);
    await type(TASK_FORM_LABELS.name, "Take out the recycling");
    expect(give().props.accessibilityHint).toBe(TASK_FORM_WORDS.needsPeople);
    await press(TASK_FORM_LABELS.give);
    expect(state.createTask).not.toHaveBeenCalled();
    await pressRow(TASK_FORM_LABELS.people);
    await press("Sam Ortiz");
    expect(give().props.accessibilityHint).toBeUndefined();
    await press(TASK_FORM_LABELS.give);
    expect(state.createTask).toHaveBeenCalledWith({
      title: "Take out the recycling",
      assignee_id: "u2",
    });
    expect(state.toasts).toEqual([
      expect.objectContaining({
        line: TASK_FORM_LABELS.given("Take out the recycling"),
      }),
    ]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps the phone PostHog track prefix on task-form-screen toasts", async () => {
    await draw(<NewTaskScreen onClose={onClose} />);
    await type(TASK_FORM_LABELS.name, "Take out the recycling");
    await pressRow(TASK_FORM_LABELS.people);
    await press("Sam Ortiz");
    await press(TASK_FORM_LABELS.give);
    expect(state.toasts).toEqual([
      {
        line: TASK_FORM_LABELS.given("Take out the recycling"),
        track: "task-form-screen: given no card",
      },
    ]);
  });

  it("says under Repeats that a task for several people can't repeat", async () => {
    await draw(<NewTaskScreen onClose={onClose} />);
    await type(TASK_FORM_LABELS.name, "Take out the recycling");
    await pressRow(TASK_FORM_LABELS.people);
    await press("Sam Ortiz");
    await press("Alex Rivera");
    expect(
      pressables().find((node) =>
        (node.props.accessibilityLabel as string | undefined)?.startsWith(
          `${TASK_FORM_LABELS.people}, `,
        ),
      )?.props.accessibilityLabel,
    ).toBe(`${TASK_FORM_LABELS.people}, Sam Ortiz, Alex Rivera`);
    await closeBubble();
    await pressRow(TASK_FORM_LABELS.repeats);
    await pickInMenu("WEEKLY");
    await press(TASK_FORM_LABELS.give);
    expect(state.createTask).not.toHaveBeenCalled();
    const text = screenText(tree!);
    expect(text).toContain(TASK_FORM_WORDS.noRepeatForMany);
    // Said under the group Repeats is in, before Proof's.
    expect(text.indexOf(TASK_FORM_WORDS.noRepeatForMany)).toBeGreaterThan(
      text.indexOf(TASK_FORM_LABELS.repeats),
    );
    expect(text.indexOf(TASK_FORM_WORDS.noRepeatForMany)).toBeLessThan(
      text.indexOf(TASK_FORM_LABELS.proof),
    );
  });

  it("saves only what an edit changed, to the one task", async () => {
    const task = toTaskRow({
      id: "t-1",
      title: "Take out the recycling",
      status: "TODO",
      stored_status: "TODO",
      due_date: null,
      assignee_id: "u2",
      created_by: "u1",
      points_awarded: false,
      point_reward: null,
      proof_kind: "none",
    })!;
    await draw(<EditTaskScreen task={task} onClose={onClose} />);
    expect(spokenTitle(tree!)).toBe(TASK_FORM_LABELS.editTitle);
    // A one-off task starts no series on an edit.
    expect(screenText(tree!)).not.toContain(TASK_FORM_LABELS.repeats);
    await type(TASK_FORM_LABELS.name, "Take out the trash");
    await press(TASK_FORM_LABELS.save);
    expect(state.updateTask).toHaveBeenCalledWith({
      id: "t-1",
      body: { title: "Take out the trash" },
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  describe("Change before creating on Everyone invited (#7533)", () => {
    const seed = {
      title: "Submit your housing form",
      description: null,
      assigneeIds: [],
      audience: "invited" as const,
      due: null,
    };

    it("opens showing Everyone invited and accepts with no who-field", async () => {
      const onCreate = vi.fn<(task: TaskSuggestionEdits) => Promise<void>>(
        async () => undefined,
      );
      await draw(
        <SuggestionTaskScreen
          seed={seed}
          onClose={onClose}
          onCreate={onCreate}
        />,
      );
      expect(screenText(tree!)).toContain(TASK_FORM_LABELS.everyoneInvited);
      await press(AI_SUGGESTION_COPY.accept);
      expect(onCreate).toHaveBeenCalledTimes(1);
      const sent: Record<string, unknown> = { ...onCreate.mock.calls[0]![0] };
      expect(sent).toMatchObject({ title: "Submit your housing form" });
      for (const key of ["assignee_id", "assignee_ids", "audience"]) {
        expect(sent).not.toHaveProperty(key);
      }
    });

    it("opens on whom it is for where the card asked that (#9151)", async () => {
      const people = async (openWho?: boolean) => {
        await draw(
          <SuggestionTaskScreen
            seed={{ ...seed, audience: undefined }}
            mode="ask"
            openWho={openWho}
            onClose={onClose}
            onCreate={vi.fn()}
          />,
        );
        return tree!.root
          .findAllByType(PickRow)
          .find(({ props }) => props.title === TASK_FORM_LABELS.people)!.props
          .startOpen;
      };
      expect(await people(true)).toBe(true);
      expect(await people()).toBe(false);
    });

    it("gives it to the person picked in place of everyone invited", async () => {
      const onCreate = vi.fn<(task: TaskSuggestionEdits) => Promise<void>>(
        async () => undefined,
      );
      await draw(
        <SuggestionTaskScreen
          seed={seed}
          onClose={onClose}
          onCreate={onCreate}
        />,
      );
      await pressRow(TASK_FORM_LABELS.people);
      await press("Sam Ortiz");
      await closeBubble();
      expect(screenText(tree!)).not.toContain(TASK_FORM_LABELS.everyoneInvited);
      await press(AI_SUGGESTION_COPY.accept);
      expect(onCreate).toHaveBeenCalledWith(
        expect.objectContaining({ assignee_id: "u2", audience: null }),
      );
    });

    it("takes everyone invited off in People's finder, leaving People to fill", async () => {
      await draw(
        <SuggestionTaskScreen
          seed={seed}
          onClose={onClose}
          onCreate={vi.fn(async () => undefined)}
        />,
      );
      await pressRow(TASK_FORM_LABELS.people);
      await press(TASK_FORM_LABELS.everyoneInvited);
      await closeBubble();
      expect(screenText(tree!)).not.toContain(TASK_FORM_LABELS.everyoneInvited);
      expect(screenText(tree!)).toContain(TASK_FORM_LABELS.addPeople);
    });

    it("opens with the cursor nowhere: it was opened to change one thing (#7976)", async () => {
      await draw(
        <SuggestionTaskScreen
          seed={seed}
          onClose={onClose}
          onCreate={vi.fn(async () => undefined)}
        />,
      );
      expect(titleField().props.autoFocus).toBe(false);
    });

    it("says a server failure in an error toast, and a refused check beside its field", async () => {
      const onCreate = vi.fn<(task: TaskSuggestionEdits) => Promise<void>>(
        async () => {
          throw new Error("boom");
        },
      );
      await draw(
        <SuggestionTaskScreen
          seed={seed}
          onClose={onClose}
          onCreate={onCreate}
        />,
      );
      await press(AI_SUGGESTION_COPY.accept);
      expect(state.toasts).toContainEqual(
        expect.objectContaining({
          tone: "error",
          line: AI_SUGGESTION_COPY.tryAgain,
        }),
      );
      await type("Points", "lots");
      await press(AI_SUGGESTION_COPY.accept);
      const text = screenText(tree!);
      expect(text).toMatch(/Points must be a whole number/);
      expect(onCreate).toHaveBeenCalledTimes(1);
    });
  });
  describe("Make a task on a minutes row (#6062)", () => {
    const row = {
      index: 4,
      item: {
        text: "Book the bus for the retreat",
        owner_user_id: "u2",
        // Past: the minutes' own day stands as it opened.
        due_date: "2020-12-10",
      },
    };

    it("opens on the item with only a name, People and a day, and makes it through the minutes", async () => {
      state.make.mockResolvedValue({
        index: 4,
        task: { id: "t9", who: { assignee_ids: ["u2"] } },
      });
      await draw(
        <ActionItemTaskScreen meetingId="m1" row={row} onClose={onClose} />,
      );
      const text = screenText(tree!);
      expect(text).toContain("Sam Ortiz");
      expect(text).not.toContain(TASK_FORM_LABELS.proof);
      expect(text).not.toContain(TASK_FORM_LABELS.details);
      expect(text).not.toContain(TASK_FORM_LABELS.repeats);
      await type(TASK_FORM_LABELS.name, "Book the retreat bus");
      await press(AI_SUGGESTION_COPY.accept);
      expect(state.make).toHaveBeenCalledWith({
        meetingId: "m1",
        index: 4,
        body: {
          text: "Book the bus for the retreat",
          assignee_ids: ["u2"],
          title: "Book the retreat bus",
          due_date: "2020-12-10",
        },
      });
      expect(state.toasts).toContainEqual(
        expect.objectContaining({ line: AI_SUGGESTION_COPY.created }),
      );
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  // A posting up for grabs's Edit (#7840): the same form, `posting` mode.
  describe("a posting's Edit", () => {
    const due = new Date();
    due.setDate(due.getDate() + 3);
    const day = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, "0")}-${String(due.getDate()).padStart(2, "0")}`;
    const posting = {
      id: "open-1",
      title: "Stock the pantry",
      description: null,
      due_date: day,
      due_at: null,
      point_reward: 5,
      proof_kind: "none",
    };
    const ready = (canManage: boolean) => ({
      status: "ready",
      posting,
      canManage,
    });

    it("has no People and sends only what changed", async () => {
      state.postingPage = ready(true);
      state.updateOpenTask.mockImplementation(async () => ({}));
      await draw(<PostingEditScreen postingId="open-1" onClose={onClose} />);
      expect(screenText(tree!)).not.toContain(TASK_FORM_LABELS.people);
      expect(named(TASK_FORM_LABELS.clearDue)).toBeUndefined();
      await type(TASK_FORM_LABELS.name, "Stock the pantry shelves");
      await press(TASK_FORM_LABELS.save);
      expect(state.updateOpenTask).toHaveBeenCalledWith({
        id: "open-1",
        body: { title: "Stock the pantry shelves" },
      });
      expect(onClose).toHaveBeenCalled();
    });

    it("says a claim got there first, and goes back", async () => {
      state.postingPage = ready(true);
      state.updateOpenTask.mockRejectedValue({ status: 409 });
      await draw(<PostingEditScreen postingId="open-1" onClose={onClose} />);
      await type(TASK_FORM_LABELS.name, "Stock it");
      await press(TASK_FORM_LABELS.save);
      expect(state.toasts).toContainEqual({
        line: POSTING_PAGE_WORDS.claimedFirst,
      });
      expect(onClose).toHaveBeenCalled();
    });

    it("shows no form to a member, or for a posting that's gone", async () => {
      state.postingPage = ready(false);
      await draw(<PostingEditScreen postingId="open-1" onClose={onClose} />);
      expect(screenText(tree!)).toContain(POSTING_PAGE_WORDS.gone);
      act(() => tree?.unmount());
      state.postingPage = { status: "gone" };
      await draw(<PostingEditScreen postingId="open-1" onClose={onClose} />);
      expect(screenText(tree!)).toContain(POSTING_PAGE_WORDS.gone);
    });
  });
});
