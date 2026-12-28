import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EventsPlace } from "./events-place";

/**
 * What `/events` opens (3A9, #7008): each form only for who may save it, as
 * its button is drawn; anyone else gets the page underneath.
 */
const state = vi.hoisted(() => ({
  params: new URLSearchParams(),
  permissions: [] as string[],
  push: vi.fn(),
  replace: vi.fn(),
  form: "wide" as "wide" | "narrow",
  event: undefined as Record<string, unknown> | undefined,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/events",
  useRouter: () => ({ push: state.push, replace: state.replace }),
  useSearchParams: () => state.params,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useViewerUserId: () => "me",
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useEvent: () => ({ data: state.event, isError: false }),
}));
vi.mock("@repo/hooks/use-task-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-task-page")>()),
  useTaskPage: () => ({ status: "loading" }),
}));
// Each list draws its links, in order, inside the marked list, as the real
// ones do: Up and Down read them as drawn.
const list = vi.hoisted(
  () => (name: string) =>
    function List({ hidden = false }: { hidden?: boolean }) {
      return (
        <div data-panel-list="">
          <p>{hidden ? `${name} (under)` : name}</p>
          {["t0", "t1", "t2"].map((id) => (
            <a key={id} href={`/events?task=${id}`}>
              {id}
            </a>
          ))}
          <a href="/events?event=e9">e9</a>
        </div>
      );
    },
);
vi.mock("../calendar/calendar-page", () => ({
  CalendarPage: list("Calendar"),
}));
vi.mock("../calendar/tasks-page", () => ({ TasksPage: list("Tasks") }));
vi.mock("@repo/ui/web/window-form", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/ui/web/window-form")>()),
  useWholeWindowForm: () => state.form,
}));
vi.mock("../shell/use-window-form", () => ({
  useWindowForm: () => state.form,
}));
vi.mock("./event-page", () => ({
  EventPage: ({ side = false }: { side?: boolean }) => (
    <p>{side ? "Event beside" : "Event page"}</p>
  ),
}));
vi.mock("../tasks/task-page", () => ({
  TaskPage: ({ side = false }: { side?: boolean }) => (
    <p>{side ? "Task beside" : "Task page"}</p>
  ),
}));
vi.mock("./event-form", () => ({
  NewEventPane: ({
    prefill,
    onClose,
  }: {
    prefill?: { date?: string };
    onClose: () => void;
  }) => (
    <button type="button" onClick={onClose}>
      {prefill?.date ? `New event form ${prefill.date}` : "New event form"}
    </button>
  ),
  EditEventPane: ({ onClose }: { onClose: () => void }) => (
    <button type="button" onClick={onClose}>
      Edit event form
    </button>
  ),
}));
vi.mock("../tasks/task-form", () => ({
  NewTaskPane: ({
    prefill,
    onClose,
  }: {
    prefill?: { due?: string };
    onClose: () => void;
  }) => (
    <button type="button" onClick={onClose}>
      {prefill?.due ? `New task form ${prefill.due}` : "New task form"}
    </button>
  ),
  EditTaskPane: () => <p>Edit task form</p>,
  EditPostingPane: () => <p>Edit posting form</p>,
}));
vi.mock("../tasks/posting-page", () => ({
  PostingPage: () => <p>Posting beside</p>,
}));
vi.mock("@repo/hooks/posting-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/posting-page")>()),
  usePostingPage: () => ({
    status: "ready",
    posting: { id: "p1", title: "Stock the pantry" },
    canManage: state.permissions.includes("tasks:manage"),
  }),
}));

afterEach(cleanup);

const OFFICER = [
  "events:create",
  "events:update",
  "members:view",
  "tasks:manage",
];

describe("/events' forms", () => {
  it.each([
    ["new=1", OFFICER, "New event form"],
    ["new=1", [], "Calendar"],
    ["new=task", OFFICER, "New task form"],
    ["new=task", ["events:create", "members:view"], "Calendar"],
    ["event=e1&edit=1", OFFICER, "Edit event form"],
    ["event=e1&edit=1", ["events:create", "members:view"], "Event beside"],
    ["event=e1&full=1&edit=1", ["events:create", "members:view"], "Event page"],
    // Whoever made the event opens its Edit too (Paul, 2026-12-16).
    [
      "event=e1&edit=1",
      ["events:create", "members:view"],
      "Edit event form",
      { id: "e1", created_by: "me" },
    ],
    ["task=t1&edit=1", OFFICER, "Task beside"],
    ["task=t1&full=1&edit=1", OFFICER, "Task page"],
  ])("?%s for %j opens %s", (query, permissions, shown, event?) => {
    state.params = new URLSearchParams(query);
    state.permissions = permissions;
    state.event = event ?? { id: "e1", created_by: "someone-else" };
    render(<EventsPlace />);
    expect(screen.getByText(shown)).toBeTruthy();
  });
});

// Paul, 2026-12-15: "if I click on a task, it should open in a bar to the
// right instead of taking up a whole page" (#8003).
describe("a task beside Calendar's list", () => {
  it("keeps the list and docks the task beside it", () => {
    state.params = new URLSearchParams("task=t1");
    state.form = "wide";
    render(<EventsPlace />);
    expect(screen.getByText("Calendar")).toBeTruthy();
    expect(screen.getByText("Task beside")).toBeTruthy();
  });

  it("opens the task on its own page with full=1", () => {
    state.params = new URLSearchParams("task=t1&full=1");
    render(<EventsPlace />);
    expect(screen.queryByText("Calendar")).toBeNull();
    expect(screen.getByText("Task page")).toBeTruthy();
  });

  it("takes the list's place in a narrow window, keeping it under", () => {
    state.params = new URLSearchParams("task=t1");
    state.form = "narrow";
    render(<EventsPlace />);
    expect(screen.getByText("Calendar (under)")).toBeTruthy();
    expect(screen.getByText("Task beside")).toBeTruthy();
    state.form = "wide";
  });

  it("steps through the list as drawn with Up and Down, and closes with Escape, keeping the list's view and day", () => {
    state.params = new URLSearchParams("view=tasks&day=2026-12-15&task=t1");
    state.push.mockClear();
    state.replace.mockClear();
    render(<EventsPlace />);
    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(state.replace).toHaveBeenLastCalledWith(
      "/events?day=2026-12-15&view=tasks&task=t2",
    );
    fireEvent.keyDown(window, { key: "ArrowUp" });
    expect(state.replace).toHaveBeenLastCalledWith(
      "/events?day=2026-12-15&view=tasks&task=t0",
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(state.replace).toHaveBeenLastCalledWith(
      "/events?day=2026-12-15&view=tasks",
    );
  });

  it("leaves Up and Down to the panel, and Escape to an open toast", () => {
    state.params = new URLSearchParams("task=t1");
    state.push.mockClear();
    state.replace.mockClear();
    render(
      <>
        <EventsPlace />
        <div data-calendar-panel="">
          <button type="button">In the panel</button>
        </div>
        <div role="status" data-state="open">
          Marked done
        </div>
      </>,
    );
    fireEvent.keyDown(screen.getByText("In the panel"), { key: "ArrowDown" });
    expect(state.replace).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(state.push).not.toHaveBeenCalled();
  });

  it("leaves the keys to a field, and to Edit beside the list", () => {
    state.params = new URLSearchParams("task=t1&edit=1");
    state.permissions = OFFICER;
    state.push.mockClear();
    render(<EventsPlace />);
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(state.push).not.toHaveBeenCalled();
    expect(state.replace).not.toHaveBeenCalled();
  });
});

// A posting up for grabs opens beside the list as a task does (#7840).
describe("a posting beside Calendar's list", () => {
  it("keeps the list and docks the posting beside it", () => {
    state.params = new URLSearchParams("view=tasks&whose=chapter&posting=p1");
    state.form = "wide";
    render(<EventsPlace />);
    expect(screen.getByText("Tasks")).toBeTruthy();
    expect(screen.getByText("Posting beside")).toBeTruthy();
  });

  it.each([
    [OFFICER, "Edit posting form"],
    [["members:view"], "Posting beside"],
  ])("opens its Edit only for a task manager (%j)", (permissions, shown) => {
    state.params = new URLSearchParams("view=tasks&posting=p1&edit=1");
    state.permissions = permissions;
    render(<EventsPlace />);
    expect(screen.getByText(shown)).toBeTruthy();
  });

  it("lets a task's address win over a posting's", () => {
    state.params = new URLSearchParams("posting=p1&task=t1");
    render(<EventsPlace />);
    expect(screen.getByText("Task beside")).toBeTruthy();
    expect(screen.queryByText("Posting beside")).toBeNull();
  });

  it("closes with Escape, keeping the list's view and scope", () => {
    state.params = new URLSearchParams("view=tasks&whose=chapter&posting=p1");
    state.push.mockClear();
    render(<EventsPlace />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(state.replace).toHaveBeenLastCalledWith(
      "/events?view=tasks&whose=chapter",
    );
  });
});

// Paul, 2026-12-16: "I'd like to be able to open events in the sidebar next
// to the main calendar page" (#8138).
describe("an event beside Calendar's list", () => {
  it("keeps the list and docks the event beside it", () => {
    state.params = new URLSearchParams("event=e1");
    state.form = "wide";
    render(<EventsPlace />);
    expect(screen.getByText("Calendar")).toBeTruthy();
    expect(screen.getByText("Event beside")).toBeTruthy();
  });

  it("opens the event on its own page with full=1", () => {
    state.params = new URLSearchParams("event=e1&full=1");
    render(<EventsPlace />);
    expect(screen.queryByText("Calendar")).toBeNull();
    expect(screen.getByText("Event page")).toBeTruthy();
  });

  it("takes the list's place in a narrow window, keeping it under", () => {
    state.params = new URLSearchParams("event=e1");
    state.form = "narrow";
    render(<EventsPlace />);
    expect(screen.getByText("Calendar (under)")).toBeTruthy();
    expect(screen.getByText("Event beside")).toBeTruthy();
    state.form = "wide";
  });

  it("steps from a task to the event under it, and closes with Escape", () => {
    state.params = new URLSearchParams("day=2026-12-18&task=t2");
    state.push.mockClear();
    state.replace.mockClear();
    render(<EventsPlace />);
    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(state.replace).toHaveBeenLastCalledWith(
      "/events?day=2026-12-18&event=e9",
    );
    cleanup();
    state.params = new URLSearchParams("day=2026-12-18&event=e9");
    render(<EventsPlace />);
    fireEvent.keyDown(window, { key: "ArrowUp" });
    expect(state.replace).toHaveBeenLastCalledWith(
      "/events?day=2026-12-18&task=t2",
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(state.replace).toHaveBeenLastCalledWith("/events?day=2026-12-18");
  });

  it("goes back to the panel after Edit, or to the own page it came from", () => {
    state.permissions = OFFICER;
    state.push.mockClear();
    state.params = new URLSearchParams("event=e1&edit=1");
    render(<EventsPlace />);
    fireEvent.click(screen.getByText("Edit event form"));
    expect(state.replace).toHaveBeenLastCalledWith("/events?event=e1");
    cleanup();
    state.params = new URLSearchParams("event=e1&full=1&edit=1");
    render(<EventsPlace />);
    fireEvent.click(screen.getByText("Edit event form"));
    expect(state.replace).toHaveBeenLastCalledWith("/events?event=e1&full=1");
  });
});

describe("a form over a day, or over Tasks", () => {
  it("keeps the list it was opened over under it", () => {
    state.permissions = OFFICER;
    state.params = new URLSearchParams("view=tasks");
    const { rerender } = render(<EventsPlace />);
    expect(screen.getByText("Tasks")).toBeTruthy();
    state.params = new URLSearchParams("new=task");
    rerender(<EventsPlace />);
    expect(screen.getByText("Tasks (under)")).toBeTruthy();
    expect(screen.queryByText(/^Calendar/)).toBeNull();
  });

  it("opens New task with Due set to day and returns to /events?day=D on Cancel", () => {
    state.permissions = OFFICER;
    state.params = new URLSearchParams("new=task&day=2026-12-08");
    state.replace.mockClear();
    render(<EventsPlace />);
    const form = screen.getByText("New task form 2026-12-08");
    fireEvent.click(form);
    expect(state.replace).toHaveBeenLastCalledWith("/events?day=2026-12-08");
  });

  it("opens New event with date set to day and returns to /events?day=D on Cancel", () => {
    state.permissions = OFFICER;
    state.params = new URLSearchParams("new=1&day=2026-12-08");
    state.replace.mockClear();
    render(<EventsPlace />);
    const form = screen.getByText("New event form 2026-12-08");
    fireEvent.click(form);
    expect(state.replace).toHaveBeenLastCalledWith("/events?day=2026-12-08");
  });
});
