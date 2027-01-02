import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TASK_FORM_LABELS } from "@repo/chat-core/task-form";
import { forgetCreateDrafts } from "@repo/hooks/create-drafts";
import type { TaskRowModel } from "@repo/hooks/task-page";
import {
  AI_SUGGESTION_COPY,
  TASK_AUDIENCE_COPY,
  TASK_SERIES_SCOPE_COPY,
} from "@repo/validation";
import { TASK_WHO_FINDER_WORDS } from "@repo/hooks/task-who-finder";
import { EVERYONE_IN_CHAPTER } from "@repo/hooks/task-who-picker";
import { POSTING_PAGE_WORDS } from "@repo/hooks/posting-page";
import type { OpenTask } from "@repo/hooks";
import {
  AskTaskPane,
  EditPostingPane,
  EditTaskPane,
  NewTaskPane,
  SuggestionTaskPane,
} from "./task-form";

/**
 * A task's Edit (R15Calendar, #7008): only what changed is sent, and on the
 * copy of a repeating task still to come it asks This task only or All
 * upcoming tasks, which go as the server's instance and series writes.
 */
const toast = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({
  updateTask: vi.fn<(args: unknown) => Promise<void>>(async () => undefined),
  accept: vi.fn<(args: unknown) => Promise<void>>(async () => undefined),
  createTask: vi.fn<(args: unknown) => Promise<void>>(async () => undefined),
  createOpenTask: vi.fn<(args: unknown) => Promise<void>>(
    async () => undefined,
  ),
  updateOpenTask: vi.fn<(args: unknown) => Promise<void>>(
    async () => undefined,
  ),
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => "u1",
  useMyPermissions: () => ({
    data: { permissions: ["tasks:manage", "members:view"] },
  }),
}));
vi.mock("@repo/hooks/use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-tasks")>()),
  useUpdateTask: () => ({ mutateAsync: state.updateTask }),
  useCreateTask: () => ({ mutateAsync: state.createTask }),
}));
vi.mock("@repo/hooks/use-open-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-open-tasks")>()),
  useCreateOpenTask: () => ({ mutateAsync: state.createOpenTask }),
  useUpdateOpenTask: () => ({ mutateAsync: state.updateOpenTask }),
}));
// A .tsx file, which the package path can't name.
vi.mock(
  "../../../../packages/hooks/src/use-frapp-client",
  async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    useActiveChapterId: () => "ch1",
  }),
);
vi.mock("@repo/hooks/use-ai-suggestions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-ai-suggestions")>()),
  useAcceptAiSuggestion: () => ({
    mutateAsync: state.accept,
    isPending: false,
  }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({
    byId: {},
    nameFor: () => undefined,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks/use-who-directory", () => ({
  useWhoDirectory: () => ({ followers: [] }),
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
        display_name: "Maya Kim",
        role_ids: ["r-act", "r-pres"],
      },
      {
        user_id: "u3",
        display_name: "Sam Lee",
        role_ids: ["r-act", "r-treas"],
      },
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
      {
        id: "r-act",
        name: "Actives",
        system_key: "MEMBER",
        display_order: 3,
      },
      {
        id: "r-alum",
        name: "Alumni",
        system_key: "ALUMNI",
        display_order: 4,
        included_in_tasks: false,
      },
      {
        id: "r-abroad",
        name: "Studying abroad",
        display_order: 5,
        included_in_tasks: false,
      },
      {
        id: "r-leave",
        name: "On leave",
        display_order: 6,
        included_in_tasks: false,
      },
      { id: "r-pres", name: "President", tier_id: "t-exec", display_order: 1 },
      { id: "r-treas", name: "Treasurer", tier_id: "t-exec", display_order: 2 },
    ],
    tiers: [{ id: "t-exec", name: "Exec board", position: 1 }],
  });
  return {
    ...real,
    useTaskWhoChoices: (options: { sets?: boolean; chapter?: boolean } = {}) =>
      real.taskWhoChoicesIn(directory, options),
  };
});
vi.mock("@repo/hooks/event-who-choices", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-who-choices")>()),
  useWhoChoices: () => ({
    choices: [{ kind: "person", id: "u2", name: "Maya Kim" }],
    memberCount: 2,
    nameOf: () => "Maya Kim",
    loading: false,
    failed: false,
  }),
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));

/** A copy of a weekly series still to come, due a week out. */
function weekly(): TaskRowModel {
  const due = new Date();
  due.setDate(due.getDate() + 7);
  const day = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, "0")}-${String(due.getDate()).padStart(2, "0")}`;
  return {
    id: "t1",
    title: "Take out the recycling",
    description: null,
    dueDay: day,
    dueAt: null,
    dueDate: day,
    assigneeId: "u2",
    pointReward: null,
    proofKind: "none",
    displayStatus: "TODO",
    storedStatus: "TODO",
    createdAt: null,
    groupId: null,
    series: {
      recurrence_rule: `FREQ=WEEKLY;BYDAY=SU;TZID=${Intl.DateTimeFormat().resolvedOptions().timeZone}`,
      next_due_date: day,
      ended: false,
    },
  } as unknown as TaskRowModel;
}

beforeEach(() => {
  forgetCreateDrafts();
  state.updateTask.mockClear();
  pointWords.current = { point: "point", points: "points" };
  state.accept.mockClear();
  state.createTask.mockClear();
  state.createOpenTask.mockClear();
});
afterEach(cleanup);

describe("a task's Edit", () => {
  it.each([
    [TASK_SERIES_SCOPE_COPY.thisTask, { title: "Recycling and glass" }],
    [
      TASK_SERIES_SCOPE_COPY.allUpcoming,
      { title: "Recycling and glass", scope: "series" },
    ],
  ])("asks on a repeating task and sends %s as picked", async (pick, body) => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<EditTaskPane task={weekly()} onClose={onClose} />);
    const name = screen.getByRole("textbox", { name: TASK_FORM_LABELS.name });
    await user.clear(name);
    await user.type(name, "Recycling and glass");
    await user.click(
      screen.getByRole("button", { name: TASK_FORM_LABELS.save }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: TASK_SERIES_SCOPE_COPY.saveTitle,
    });
    await user.click(
      within(dialog).getByRole("radio", { name: new RegExp(pick) }),
    );
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(state.updateTask).toHaveBeenCalledWith({ id: "t1", body });
  });

  it("says others have a task given to several people, whose copies Save changes too", async () => {
    const user = userEvent.setup();
    const edit = (total: number | null) =>
      render(
        <EditTaskPane
          task={{
            ...weekly(),
            series: null,
            groupId: total === null ? null : "g1",
            group:
              total === null
                ? null
                : {
                    audience: "people",
                    targetId: null,
                    targetName: null,
                    total,
                    done: 0,
                    confirmed: 0,
                  },
          }}
          onClose={vi.fn()}
        />,
      );
    const one = edit(null);
    expect(screen.queryByText(/this task too$/)).toBeNull();
    one.unmount();
    const two = edit(2);
    expect(screen.getByText("1 other person has this task too")).toBeTruthy();
    two.unmount();
    edit(3);
    expect(screen.getByText("2 others have this task too")).toBeTruthy();
    await user.type(
      screen.getByRole("textbox", { name: TASK_FORM_LABELS.name }),
      " now",
    );
    await user.click(
      screen.getByRole("button", { name: TASK_FORM_LABELS.save }),
    );
    await waitFor(() =>
      expect(state.updateTask).toHaveBeenCalledWith({
        id: "t1",
        body: { title: "Take out the recycling now", scope: "group" },
      }),
    );
  });

  it("closes without a write when nothing changed", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<EditTaskPane task={weekly()} onClose={onClose} />);
    await user.click(
      screen.getByRole("button", { name: TASK_FORM_LABELS.save }),
    );
    expect(onClose).toHaveBeenCalled();
    expect(state.updateTask).not.toHaveBeenCalled();
  });
});

describe("the chapter's word for points (#7551)", () => {
  it("names the Points field and its refusal in the chapter's word", async () => {
    pointWords.current = { point: "merit", points: "merits" };
    const user = userEvent.setup();
    render(<EditTaskPane task={weekly()} onClose={vi.fn()} />);
    const field = screen.getByRole("textbox", { name: "Merits" });
    expect(screen.queryByRole("textbox", { name: "Points" })).toBeNull();
    // The box takes digits only, so what is refused is a number past the cap.
    await user.clear(field);
    await user.type(field, "lots999999");
    expect(field).toHaveProperty("value", "999999");
    await user.click(
      screen.getByRole("button", { name: TASK_FORM_LABELS.save }),
    );
    expect(
      await screen.findByText(/^Merits must be a whole number/),
    ).toBeDefined();
    expect(state.updateTask).not.toHaveBeenCalled();
  });

  it("reads Points for a chapter that kept the default word", () => {
    render(<EditTaskPane task={weekly()} onClose={vi.fn()} />);
    expect(screen.getByRole("textbox", { name: "Points" })).toBeDefined();
  });
});

describe("Edit on Frapp Intelligence's suggested task (#9151)", () => {
  const seed = {
    keptAs: "ask:s1",
    title: "Submit your housing form",
    description: null,
    assigneeIds: [],
    due: null,
  };
  const pane = (openWho: boolean) => (
    <AskTaskPane
      seed={seed}
      openWho={openWho}
      onCreate={vi.fn()}
      onClose={vi.fn()}
    />
  );
  const search = () =>
    screen.queryByPlaceholderText(TASK_WHO_FINDER_WORDS.search);

  it("opens on whom it is for only where the card asked that", () => {
    const asked = render(pane(true));
    expect(search()).toBeInTheDocument();
    asked.unmount();
    render(pane(false));
    expect(search()).toBeNull();
  });

  it("is as it was left when it is opened again", async () => {
    const user = userEvent.setup();
    const left = render(pane(false));
    await user.type(
      screen.getByDisplayValue("Submit your housing form"),
      " today",
    );
    left.unmount();
    render(pane(false));
    expect(
      screen.getByDisplayValue("Submit your housing form today"),
    ).toBeInTheDocument();
  });
});

describe("Change before creating on Everyone invited (#7533)", () => {
  const seed = {
    suggestionId: "s1",
    title: "Submit your housing form",
    description: null,
    assigneeIds: [],
    audience: "invited" as const,
    due: null,
  };

  it("opens showing Everyone invited and accepts with no who-field", async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    render(
      <SuggestionTaskPane
        decided={null}
        seed={seed}
        onClose={vi.fn()}
        onCreated={onCreated}
      />,
    );
    expect(screen.getByText(TASK_FORM_LABELS.everyoneInvited)).toBeDefined();
    await user.click(
      screen.getByRole("button", { name: AI_SUGGESTION_COPY.accept }),
    );
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    const { task } = state.accept.mock.calls[0]![0] as {
      task: Record<string, unknown>;
    };
    expect(task).toMatchObject({ title: "Submit your housing form" });
    for (const key of ["assignee_id", "assignee_ids", "audience"]) {
      expect(task).not.toHaveProperty(key);
    }
  });

  it("asks for who again once its chip is taken off", async () => {
    const user = userEvent.setup();
    render(
      <SuggestionTaskPane
        seed={seed}
        decided={null}
        onClose={vi.fn()}
        onCreated={vi.fn()}
      />,
    );
    await user.click(
      screen.getByRole("button", {
        name: TASK_FORM_LABELS.removePerson(TASK_FORM_LABELS.everyoneInvited),
      }),
    );
    expect(screen.queryByText(TASK_FORM_LABELS.everyoneInvited)).toBeNull();
    await user.click(
      screen.getByRole("button", { name: AI_SUGGESTION_COPY.accept }),
    );
    expect(state.accept).not.toHaveBeenCalled();
  });

  it("says a server failure in an error toast, and a refused check beside its field", async () => {
    state.accept.mockRejectedValueOnce(new Error("boom"));
    const user = userEvent.setup();
    render(
      <SuggestionTaskPane
        seed={seed}
        decided={null}
        onClose={vi.fn()}
        onCreated={vi.fn()}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: AI_SUGGESTION_COPY.accept }),
    );
    await vi.waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: AI_SUGGESTION_COPY.tryAgain,
        }),
      ),
    );
    const points = screen.getByRole("textbox", { name: "Points" });
    await user.clear(points);
    await user.type(points, "999999");
    await user.click(
      screen.getByRole("button", { name: AI_SUGGESTION_COPY.accept }),
    );
    expect(
      await screen.findByText(/^Points must be a whole number/),
    ).toBeTruthy();
    expect(state.accept).toHaveBeenCalledTimes(1);
  });
});

describe("New task's Steps, From and Up for grabs (#7897)", () => {
  function ahead(days: number): string {
    const at = new Date();
    at.setDate(at.getDate() + days);
    return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
  }
  const seed = () => ({
    taskId: "t9",
    seed: {
      title: "Sweep the porch",
      description: null,
      assigneeIds: ["u2"],
      due: ahead(3),
      steps: ["Front"],
      fixedDeadline: true,
    },
  });

  it("opens a Duplicate filled in, and gives it with its steps and deadline", async () => {
    const user = userEvent.setup();
    render(<NewTaskPane duplicate={seed()} onClose={vi.fn()} />);
    expect(screen.getByText("Front")).toBeTruthy();
    await user.click(
      screen.getByRole("button", { name: TASK_FORM_LABELS.give }),
    );
    await waitFor(() =>
      expect(state.createTask).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Sweep the porch",
          assignee_id: "u2",
          subtasks: ["Front"],
          fixed_deadline: true,
        }),
      ),
    );
    expect(state.createOpenTask).not.toHaveBeenCalled();
  });

  it("puts it up for grabs among the people picked, leaving out what it hides", async () => {
    const user = userEvent.setup();
    render(<NewTaskPane duplicate={seed()} onClose={vi.fn()} />);
    await user.click(
      screen.getByRole("switch", { name: TASK_FORM_LABELS.upForGrabs }),
    );
    expect(
      screen.queryByRole("switch", { name: TASK_FORM_LABELS.fixedDeadline }),
    ).toBeNull();
    await user.click(
      screen.getByRole("button", { name: TASK_FORM_LABELS.give }),
    );
    await waitFor(() =>
      expect(state.createOpenTask).toHaveBeenCalledWith({
        title: "Sweep the porch",
        due_date: ahead(3),
        subtasks: ["Front"],
        user_ids: ["u2"],
      }),
    );
    expect(state.createTask).not.toHaveBeenCalled();
  });

  it("gives a tier picked in People a copy each, in place of the people (2026-12-17)", async () => {
    const user = userEvent.setup();
    render(<NewTaskPane duplicate={seed()} onClose={vi.fn()} />);
    await user.click(
      screen.getByRole("button", { name: TASK_FORM_LABELS.addPeople }),
    );
    expect(screen.getByText("Roles and tiers")).toBeTruthy();
    expect(screen.getByText("Tier · 2 people")).toBeTruthy();
    await user.click(screen.getByRole("checkbox", { name: /Exec board/ }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByText("Everyone in Exec board")).toBeTruthy();
    // How many copies go out shows before Give task sends them.
    expect(screen.getByText(TASK_AUDIENCE_COPY.eachHint(2))).toBeTruthy();
    // The tier replaced Maya, who was picked before.
    expect(
      screen.queryByRole("button", {
        name: TASK_FORM_LABELS.removePerson("Maya Kim"),
      }),
    ).toBeNull();
    await user.click(
      screen.getByRole("button", { name: TASK_FORM_LABELS.give }),
    );
    await waitFor(() =>
      expect(state.createTask).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Sweep the porch",
          audience: "everyone",
          audience_tier_id: "t-exec",
        }),
      ),
    );
    expect(state.createTask.mock.calls[0]![0]).not.toHaveProperty(
      "assignee_id",
    );
  });

  it("puts it up for grabs for a role's holders", async () => {
    const user = userEvent.setup();
    render(<NewTaskPane duplicate={seed()} onClose={vi.fn()} />);
    await user.click(
      screen.getByRole("button", { name: TASK_FORM_LABELS.addPeople }),
    );
    await user.click(screen.getByRole("checkbox", { name: /Treasurer/ }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.click(
      screen.getByRole("switch", { name: TASK_FORM_LABELS.upForGrabs }),
    );
    expect(screen.getByText("Someone in Treasurer")).toBeTruthy();
    await user.click(
      screen.getByRole("button", { name: TASK_FORM_LABELS.give }),
    );
    await waitFor(() =>
      expect(state.createOpenTask).toHaveBeenCalledWith(
        expect.objectContaining({ role_id: "r-treas" }),
      ),
    );
    expect(state.createOpenTask.mock.calls[0]![0]).not.toHaveProperty(
      "user_ids",
    );
  });

  it("offers no Up for grabs from a conversation, which posts a card", () => {
    render(
      <NewTaskPane
        chat={{ channelId: "c1", post: vi.fn() }}
        onClose={vi.fn()}
      />,
    );
    expect(
      screen.queryByRole("switch", { name: TASK_FORM_LABELS.upForGrabs }),
    ).toBeNull();
    expect(
      screen.getByRole("region", { name: TASK_FORM_LABELS.steps }),
    ).toBeTruthy();
  });

  it("keeps the web PostHog track prefix on task-form toasts", async () => {
    toast.mockClear();
    const user = userEvent.setup();
    render(<NewTaskPane duplicate={seed()} onClose={vi.fn()} />);
    await user.click(
      screen.getByRole("button", { name: TASK_FORM_LABELS.give }),
    );
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({
        line: TASK_FORM_LABELS.given("Sweep the porch"),
        track: "task-form: given no card",
      }),
    );
  });
});

describe("whom Everyone leaves out (#8816)", () => {
  const day = () => {
    const at = new Date();
    at.setDate(at.getDate() + 3);
    return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
  };
  const open = (assigneeIds: string[] = []) => {
    render(
      <NewTaskPane
        duplicate={{
          taskId: "t9",
          seed: {
            title: "House dues",
            description: null,
            assigneeIds,
            due: day(),
          },
        }}
        onClose={vi.fn()}
      />,
    );
    return userEvent.setup();
  };
  const pick = async (
    user: ReturnType<typeof userEvent.setup>,
    name: RegExp | string,
  ) => {
    await user.click(
      screen.getByRole("button", { name: TASK_FORM_LABELS.addPeople }),
    );
    await user.click(screen.getByRole("checkbox", { name }));
    await user.click(screen.getByRole("button", { name: "Done" }));
  };
  const everyone = new RegExp(`^${EVERYONE_IN_CHAPTER}`);
  const add = (label: string) =>
    screen.getByRole("button", { name: `${label} Add` });
  const give = (user: ReturnType<typeof userEvent.setup>) =>
    user.click(screen.getByRole("button", { name: TASK_FORM_LABELS.give }));

  it("lists each left-out role with its count, and none that nobody holds", async () => {
    const user = open();
    expect(screen.queryByText(TASK_AUDIENCE_COPY.leftOut)).toBeNull();
    await pick(user, everyone);
    expect(screen.getByText(TASK_AUDIENCE_COPY.leftOut)).toBeTruthy();
    expect(add("Alumni 2")).toBeTruthy();
    expect(add("Studying abroad 1")).toBeTruthy();
    expect(add("No base role 1")).toBeTruthy();
    expect(screen.queryByText(/On leave/)).toBeNull();
    expect(screen.getByText(TASK_AUDIENCE_COPY.eachHint(2))).toBeTruthy();
    await give(user);
    await waitFor(() =>
      expect(state.createTask).toHaveBeenCalledWith({
        title: "House dues",
        audience: "everyone",
        due_date: day(),
      }),
    );
  });

  it("adds Alumni beside Everyone, counts them, and puts them back with ×", async () => {
    const user = open();
    await pick(user, everyone);
    await user.click(add("Alumni 2"));
    expect(screen.queryByRole("button", { name: "Alumni 2 Add" })).toBeNull();
    expect(screen.getByText("Alumni").parentElement).toHaveTextContent(
      /^Alumni 2$/,
    );
    expect(screen.getByText(TASK_AUDIENCE_COPY.eachHint(4))).toBeTruthy();
    await user.click(
      screen.getByRole("button", {
        name: TASK_FORM_LABELS.removePerson("Alumni"),
      }),
    );
    expect(add("Alumni 2")).toBeTruthy();
    expect(screen.getByText(TASK_AUDIENCE_COPY.eachHint(2))).toBeTruthy();
    await user.click(add("Alumni 2"));
    await user.click(add("No base role 1"));
    await give(user);
    await waitFor(() =>
      expect(state.createTask).toHaveBeenCalledWith({
        title: "House dues",
        audience: "everyone",
        audience_also_role_ids: ["r-alum"],
        audience_also_no_base_role: true,
        due_date: day(),
      }),
    );
  });

  it("puts the row away once everyone left out was added", async () => {
    const user = open();
    await pick(user, everyone);
    for (const each of ["Alumni 2", "Studying abroad 1", "No base role 1"]) {
      await user.click(add(each));
    }
    expect(screen.queryByText(TASK_AUDIENCE_COPY.leftOut)).toBeNull();
    expect(screen.getByText(TASK_AUDIENCE_COPY.eachHint(6))).toBeTruthy();
  });

  it("is up for grabs to anyone in the chapter, with the same row", async () => {
    const user = open();
    await user.click(
      screen.getByRole("switch", { name: TASK_FORM_LABELS.upForGrabs }),
    );
    expect(screen.getByText(TASK_AUDIENCE_COPY.anyone)).toBeTruthy();
    // Nobody picked is what the chapter is here, so there is nothing to take
    // off, whether or not someone was added to it.
    expect(
      screen.queryByRole("button", {
        name: TASK_FORM_LABELS.removePerson(TASK_AUDIENCE_COPY.anyone),
      }),
    ).toBeNull();
    expect(screen.getByText(TASK_AUDIENCE_COPY.someoneHint(2))).toBeTruthy();
    await user.click(add("Alumni 2"));
    expect(screen.getByText(TASK_AUDIENCE_COPY.someoneHint(4))).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: TASK_FORM_LABELS.removePerson(TASK_AUDIENCE_COPY.anyone),
      }),
    ).toBeNull();
    // Off and on again, nobody was picked.
    const grabs = screen.getByRole("switch", {
      name: TASK_FORM_LABELS.upForGrabs,
    });
    await user.click(grabs);
    expect(screen.queryByText(/^(Everyone|Alumni)/)).toBeNull();
    await user.click(grabs);
    await user.click(add("Alumni 2"));
    await give(user);
    await waitFor(() =>
      expect(state.createOpenTask).toHaveBeenCalledWith({
        title: "House dues",
        due_date: day(),
        also_role_ids: ["r-alum"],
      }),
    );
  });

  it("isn't drawn for a tier or a person, and a named alum gets their task", async () => {
    const user = open();
    await pick(user, /Exec board/);
    expect(screen.queryByText(TASK_AUDIENCE_COPY.leftOut)).toBeNull();
    await pick(user, "Theo Grant");
    expect(screen.queryByText(TASK_AUDIENCE_COPY.leftOut)).toBeNull();
    await give(user);
    await waitFor(() =>
      expect(state.createTask).toHaveBeenCalledWith({
        title: "House dues",
        assignee_id: "u4",
        due_date: day(),
      }),
    );
  });

  it("gives Alumni picked alone a copy each", async () => {
    const user = open();
    await pick(user, /^Alumni/);
    expect(screen.getByText(TASK_AUDIENCE_COPY.eachHint(2))).toBeTruthy();
    await give(user);
    await waitFor(() =>
      expect(state.createTask).toHaveBeenCalledWith(
        expect.objectContaining({ audience_role_id: "r-alum" }),
      ),
    );
  });

  it("says why the server refused who it was for", async () => {
    toast.mockClear();
    state.createTask.mockRejectedValueOnce({
      statusCode: 400,
      message: "Everyone is left out of tasks right now",
    });
    const user = open();
    await pick(user, everyone);
    await give(user);
    await waitFor(() =>
      expect(JSON.stringify(toast.mock.calls)).toContain(
        "Everyone is left out of tasks right now.",
      ),
    );
  });
});

// A posting up for grabs's Edit (#7840): the same form, in its `posting` mode.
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
  } as unknown as OpenTask;

  beforeEach(() => {
    state.updateOpenTask.mockReset();
    toast.mockClear();
  });

  it("has no People and no way to clear Due, and sends only what changed", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<EditPostingPane posting={posting} onClose={onClose} />);
    expect(screen.queryByText(TASK_FORM_LABELS.people)).toBeNull();
    expect(
      screen.queryByRole("button", { name: TASK_FORM_LABELS.clearDue }),
    ).toBeNull();
    const name = screen.getByRole("textbox", { name: TASK_FORM_LABELS.name });
    await user.clear(name);
    await user.type(name, "Stock the pantry shelves");
    await user.click(
      screen.getByRole("button", { name: TASK_FORM_LABELS.save }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(state.updateOpenTask).toHaveBeenCalledWith({
      id: "open-1",
      body: { title: "Stock the pantry shelves" },
    });
  });

  it("says a claim got there first, and goes back to the page", async () => {
    state.updateOpenTask.mockRejectedValue({ status: 409 });
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<EditPostingPane posting={posting} onClose={onClose} />);
    const name = screen.getByRole("textbox", { name: TASK_FORM_LABELS.name });
    await user.type(name, " now");
    await user.click(
      screen.getByRole("button", { name: TASK_FORM_LABELS.save }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast).toHaveBeenCalledWith({
      line: POSTING_PAGE_WORDS.claimedFirst,
    });
  });
});
