import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EventsPlace } from "./events-place";

/**
 * What `/events` opens (3A9, #7008): each form only for who may save it, as
 * its button is drawn; anyone else gets the page underneath.
 */
const state = vi.hoisted(() => ({
  params: new URLSearchParams(),
  permissions: [] as string[],
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => state.params,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-task-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-task-page")>()),
  useTaskPage: () => ({ status: "loading" }),
}));
vi.mock("../calendar/calendar-page", () => ({ CalendarPage: () => <p>Calendar</p> }));
vi.mock("./event-page", () => ({ EventPage: () => <p>Event page</p> }));
vi.mock("../tasks/task-page", () => ({ TaskPage: () => <p>Task page</p> }));
vi.mock("./event-form", () => ({
  NewEventPane: () => <p>New event form</p>,
  EditEventPane: () => <p>Edit event form</p>,
}));
vi.mock("../tasks/task-form", () => ({
  NewTaskPane: () => <p>New task form</p>,
  EditTaskPane: () => <p>Edit task form</p>,
}));

afterEach(cleanup);

const OFFICER = ["events:create", "events:update", "members:view", "tasks:manage"];

describe("/events' forms", () => {
  it.each([
    ["new=1", OFFICER, "New event form"],
    ["new=1", [], "Calendar"],
    ["new=task", OFFICER, "New task form"],
    ["new=task", ["events:create", "members:view"], "Calendar"],
    ["event=e1&edit=1", OFFICER, "Edit event form"],
    ["event=e1&edit=1", ["events:create", "members:view"], "Event page"],
    ["task=t1&edit=1", OFFICER, "Task page"],
  ])("?%s for %j opens %s", (query, permissions, shown) => {
    state.params = new URLSearchParams(query);
    state.permissions = permissions;
    render(<EventsPlace />);
    expect(screen.getByText(shown)).toBeTruthy();
  });
});
