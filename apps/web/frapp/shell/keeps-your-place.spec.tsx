import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFrappClient } from "@repo/api-sdk";
import { DEFAULT_CALENDAR_PICKS, FrappClientProvider } from "@repo/hooks";

/**
 * Going back finds things as they were (#8644), as a tester reported it:
 * Calendar on another month, then New event closed, or a channel visited,
 * and the month was this one again. The real Calendar and the real places,
 * over a small router of the test's own.
 */
const nav = vi.hoisted(() => ({
  address: "/events",
  listeners: new Set<() => void>(),
  go(to: string) {
    this.address = to;
    this.listeners.forEach((listener) => listener());
  },
}));
vi.mock("next/navigation", () => {
  const useAddress = () =>
    useSyncExternalStore(
      (listener) => {
        nav.listeners.add(listener);
        return () => nav.listeners.delete(listener);
      },
      () => nav.address,
    );
  const router = {
    push: (to: string) => nav.go(to),
    replace: (to: string) => nav.go(to),
  };
  return {
    useRouter: () => router,
    usePathname: () => useAddress().split("?")[0]!,
    useSearchParams: () => new URLSearchParams(useAddress().split("?")[1]),
  };
});

const NOW = new Date(2026, 11, 22, 12, 0);
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useNow: () => NOW.getTime(),
  useViewerUserId: () => "me",
  useEvent: () => ({ data: undefined, isError: false }),
  useMyPermissions: () => ({
    data: { permissions: ["events:create", "members:view", "tasks:manage"] },
  }),
  useDeleteEvent: () => ({ mutate: vi.fn(), isPending: false }),
  useCalendarData: () => ({
    picks: DEFAULT_CALENDAR_PICKS,
    setPicks: vi.fn(),
    events: [],
    types: [],
    tasks: [],
    birthdays: [],
    attendance: { invited: () => true, required: () => false },
    loading: false,
    failed: false,
    retrying: false,
    retry: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/calendar-task-view", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/calendar-task-view")>()),
  useCalendarTaskView: () => ({
    sections: [],
    canManage: true,
    scopes: [
      { value: "mine", label: "Mine" },
      { value: "chapter", label: "Whole chapter" },
    ],
    loading: false,
    failed: false,
  }),
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("./use-window-form", () => ({ useWindowForm: () => "wide" }));
vi.mock("../events/event-page", () => ({ EventPage: () => <p>An event</p> }));
vi.mock("../tasks/task-page", () => ({ TaskPage: () => <p>A task</p> }));
vi.mock("../calendar/day-pane", () => ({ DayPane: () => <p>A day</p> }));
vi.mock("../tasks/posting-page", () => ({ PostingPage: () => null }));
vi.mock("../events/event-form", () => ({
  NewEventPane: ({
    onClose,
    onCreated,
  }: {
    onClose: () => void;
    onCreated: (id: string) => void;
  }) => (
    <>
      <button type="button" onClick={onClose}>
        Close New event
      </button>
      <button type="button" onClick={() => onCreated("e1")}>
        Create event
      </button>
    </>
  ),
  EditEventPane: () => null,
}));
vi.mock("../tasks/task-form", () => ({
  NewTaskPane: ({ onClose }: { onClose: () => void }) => (
    <button type="button" onClick={onClose}>
      Close New task
    </button>
  ),
  EditTaskPane: () => null,
  EditPostingPane: () => null,
}));

import { EventsPlace } from "../events/events-place";
import { usePathname } from "next/navigation";
import { PLACE_PATHS } from "./pages";
import {
  RememberAddress,
  isFormAddress,
  isReturnAddress,
  usePlaceAddress,
  usePlaceHref,
} from "./place-address";

function App() {
  const here = usePathname() === PLACE_PATHS.calendar;
  const placeAddress = usePlaceAddress();
  return (
    <>
      <RememberAddress />
      <a href={usePlaceHref(PLACE_PATHS.calendar, here)}>Calendar row</a>
      <button
        type="button"
        onClick={() => nav.go(placeAddress(PLACE_PATHS.calendar))}
      >
        Calendar from a menu
      </button>
      {here ? <EventsPlace /> : <p>A channel</p>}
    </>
  );
}

const client = createFrappClient({ baseUrl: "http://localhost" });
const draw = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FrappClientProvider client={client} userId="me" chapterId="chapter-a">
        <App />
      </FrappClientProvider>
    </QueryClientProvider>,
  );
const go = (to: string) => act(() => nav.go(to));
const press = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));
const row = () =>
  screen.getByText("Calendar row", { selector: "a" }).getAttribute("href")!;
const month = () => screen.getByRole("heading", { level: 2 }).textContent;
const view = () =>
  screen.getByRole("tab", { selected: true, name: /Schedule|Month|Tasks/ })
    .textContent;

beforeEach(() => {
  nav.address = "/events";
});
afterEach(cleanup);

async function openMarch() {
  draw();
  await userEvent.click(screen.getByRole("tab", { name: "Month" }));
  for (let step = 0; step < 3; step += 1) await press("Next month");
  expect(month()).toBe("March 2027");
}

describe("Calendar is as it was left (#8644)", () => {
  it("closing New event goes back to the month it was opened over", async () => {
    await openMarch();
    await press(/New event/);
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
    await press("Close New event");
    expect(nav.address).toBe("/events");
    expect(month()).toBe("March 2027");
  });

  it("a channel and back finds the same month", async () => {
    await openMarch();
    go("/chat?channel=c1");
    expect(screen.getByText("A channel")).toBeTruthy();
    go(row());
    expect(month()).toBe("March 2027");
  });

  it("an event open beside the month is still open after a channel", async () => {
    await openMarch();
    go("/events?event=e1");
    go("/chat?channel=c1");
    expect(row()).toBe("/events?event=e1");
    await press("Calendar from a menu");
    expect(screen.getByText("An event")).toBeTruthy();
    expect(month()).toBe("March 2027");
  });

  it("a task opened from the month doesn't turn it to Tasks on return", async () => {
    await openMarch();
    go("/events?task=t1");
    go("/chat?channel=c1");
    go(row());
    expect(view()).toBe("Month");
    expect(month()).toBe("March 2027");
  });

  it("a link to a task from elsewhere still opens Tasks", async () => {
    await openMarch();
    go("/chat?channel=c1");
    go("/events?task=t9");
    expect(view()).toBe("Tasks");
  });

  it("a link to a day moves the month, open or not", async () => {
    await openMarch();
    go("/events?day=2026-10-05");
    expect(month()).toBe("October");
    go("/chat");
    go("/events?day=2026-11-02");
    expect(month()).toBe("November");
  });

  it("New event opened from a day goes back to that day", async () => {
    await openMarch();
    go("/events?day=2027-03-09");
    go("/events?new=1&day=2027-03-09");
    await press("Close New event");
    expect(nav.address).toBe("/events?day=2027-03-09");
    expect(month()).toBe("March 2027");
  });

  it("New event opened from a channel goes back to that channel", async () => {
    draw();
    go("/chat?channel=c1");
    go("/events?new=1");
    await press("Close New event");
    expect(nav.address).toBe("/chat?channel=c1");
  });

  it("New event opened by a link closes to Calendar", async () => {
    nav.address = "/events?new=1";
    draw();
    await press("Close New event");
    expect(nav.address).toBe("/events");
  });

  it("the row never reopens a form left open", async () => {
    await openMarch();
    go("/events?new=1");
    go("/chat");
    expect(row()).toBe("/events");
  });

  it("the row closes what is open while Calendar is showing", async () => {
    await openMarch();
    go("/events?event=e1");
    expect(row()).toBe("/events");
    go(row());
    expect(month()).toBe("March 2027");
  });

  it("Today shows on another month only, and goes back to this one", async () => {
    await openMarch();
    await press("Today");
    expect(month()).toBe("December");
    expect(screen.queryByRole("button", { name: "Today" })).toBeNull();
  });
});

describe("which addresses are gone back to", () => {
  it.each([
    ["new=1", true],
    ["event=e1&edit=1", true],
    ["event=e1", false],
    ["folder=f1", false],
    ["folder=f1&panel=upload", true],
  ])("%s is a form: %s", (query, form) => {
    expect(isFormAddress(new URLSearchParams(query))).toBe(form);
  });

  it.each([
    ["/events", "event=e1", true],
    ["/events", "event=e1&full=1", false],
    ["/events", "meeting=m1", false],
    ["/documents", "document=d1", false],
    ["/documents", "folder=f1", true],
    ["/settings", "", false],
    ["/settings/chapter", "", false],
    ["/whats-new", "", false],
    ["/chat", "channel=c1", true],
  ])("%s?%s is gone back to: %s", (path, query, back) => {
    expect(isReturnAddress(path, new URLSearchParams(query))).toBe(back);
  });
});
