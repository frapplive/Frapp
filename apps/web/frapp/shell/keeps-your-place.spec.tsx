import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useMemo, useSyncExternalStore } from "react";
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
  /** Every address the browser's Back would walk, the one open last. */
  entries: ["/events"],
  listeners: new Set<() => void>(),
  go(to: string, how: "push" | "replace" = "push") {
    if (how === "replace") this.entries.pop();
    this.entries.push(to);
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
    replace: (to: string) => nav.go(to, "replace"),
  };
  return {
    useRouter: () => router,
    usePathname: () => useAddress().split("?")[0]!,
    // The same object for the same address, as Next's is, so an effect that
    // depends on it doesn't run again on every render.
    useSearchParams: () => {
      const search = useAddress().split("?")[1];
      return useMemo(() => new URLSearchParams(search), [search]);
    },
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
vi.mock("@repo/hooks/shell-look", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/shell-look")>()),
  useShellLook: () => ({
    access: { permissions: ["events:create", "members:view", "tasks:manage"] },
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
vi.mock("./use-window-form", () => ({
  useWindowForm: () => "wide",
  useWholeWindowForm: () => "wide",
}));
/** An event or a task, with only its way out: its X, or its back arrow. */
const withWayOut = vi.hoisted(() => async (what: string) => {
  const { usePanelBack } = await import("../calendar/calendar-panel");
  return function Page({ side }: { side?: boolean }) {
    const back = usePanelBack(side ? undefined : () => "/events");
    return (
      <>
        <p>{what}</p>
        <button type="button" onClick={back.onBack}>
          Close to {back.to}
        </button>
      </>
    );
  };
});
vi.mock("../events/event-page", async () => ({
  EventPage: await withWayOut("An event"),
}));
vi.mock("../tasks/task-page", async () => ({
  TaskPage: await withWayOut("A task"),
}));
vi.mock("../calendar/day-pane", () => ({ DayPane: () => <p>A day</p> }));
vi.mock("../tasks/posting-page", async () => {
  const Posting = await withWayOut("A posting");
  return { PostingPage: () => <Posting side /> };
});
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
import { PAGE_PATHS, PLACE_PATHS, shellPageFor } from "./pages";
import {
  RememberAddress,
  coverAt,
  isPassing,
  useGoToPlace,
  useLeadOn,
  useOpenedFrom,
  usePlaceLink,
  useRecordBack,
  useReturnTo,
  useSettleHere,
} from "./place-address";

/** A place's row, as the sidebar draws it (`PlaceLink`). */
function PlaceRow({ path, name }: { path: string; name: string }) {
  const here = shellPageFor(usePathname())?.path === path;
  const link = usePlaceLink(path, here);
  return (
    <a
      href={link.href}
      onClick={(event) => {
        event.preventDefault();
        link.onClick();
        nav.go(link.href);
      }}
    >
      {name}
    </a>
  );
}

/** Settings over a page, and its X. */
function SettingsOver() {
  const returnTo = useReturnTo();
  return (
    <button type="button" onClick={() => nav.go(returnTo("/chat"))}>
      Close Settings
    </button>
  );
}

/** A member open over the Directory's list, and a row of the list. */
function Members() {
  const back = useRecordBack({
    to: "Directory",
    onBack: () => nav.go(PLACE_PATHS.directory),
  });
  const settle = useSettleHere();
  return (
    <>
      <ul onClickCapture={settle}>
        <li>
          <button
            type="button"
            onClick={() => nav.go("/members?tab=alumni&member=m2")}
          >
            Another member
          </button>
        </li>
      </ul>
      <button type="button" onClick={back.onBack}>
        Close to {back.to}
      </button>
    </>
  );
}

/** A file's or minutes' own page: only its back arrow. */
function Record() {
  const from = useOpenedFrom();
  const leadOn = useLeadOn();
  // `m1` is minutes, which open on their event.
  const minutes = nav.address.endsWith("document=m1");
  useEffect(() => {
    if (minutes) nav.go(leadOn("/events?event=e1"));
  }, [minutes, leadOn]);
  return from ? (
    <button type="button" onClick={from.goBack}>
      Back to {from.title}
      {from.through === null ? "" : ` through ${from.through}`}
    </button>
  ) : (
    <p>Opened by a link</p>
  );
}

function App() {
  const path = usePathname();
  const goToPlace = useGoToPlace();
  return (
    <>
      <RememberAddress />
      <PlaceRow path={PLACE_PATHS.calendar} name="Calendar row" />
      <PlaceRow path={PLACE_PATHS.resources} name="Resources row" />
      <PlaceRow path={PLACE_PATHS.directory} name="Directory row" />
      <button
        type="button"
        onClick={() => nav.go(goToPlace(PLACE_PATHS.calendar))}
      >
        Calendar from a menu
      </button>
      {path === PLACE_PATHS.calendar ? (
        <EventsPlace />
      ) : path === PAGE_PATHS.settings ? (
        <SettingsOver />
      ) : path === PLACE_PATHS.directory || path === PAGE_PATHS.profile ? (
        <Members />
      ) : path === PLACE_PATHS.resources ? (
        <Record />
      ) : (
        <p>A channel</p>
      )}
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
/** The browser's Back, to an address the test names. */
const goBack = (to: string) =>
  act(() => {
    window.history.replaceState(null, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
    nav.go(to);
  });
const rowOf = (name: string) => screen.getByText(name, { selector: "a" });
const row = (name = "Calendar row") => rowOf(name).getAttribute("href")!;
const pressRow = (name = "Calendar row") => userEvent.click(rowOf(name));
const month = () => screen.getByRole("heading", { level: 2 }).textContent;
const view = () =>
  screen.getByRole("tab", { selected: true, name: /Schedule|Month|Tasks/ })
    .textContent;

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  nav.address = "/events";
  nav.entries = ["/events"];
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
    await pressRow();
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
    await pressRow();
    expect(view()).toBe("Month");
    expect(month()).toBe("March 2027");
  });

  it("a link to a task from elsewhere still opens Tasks", async () => {
    await openMarch();
    go("/chat?channel=c1");
    go("/events?task=t9");
    expect(view()).toBe("Tasks");
  });

  it("the same link again asks again, and Back to it doesn't", async () => {
    draw();
    go("/chat?channel=c1");
    go("/events?view=tasks");
    expect(view()).toBe("Tasks");
    await userEvent.click(screen.getByRole("tab", { name: "Month" }));
    go("/chat?channel=c1");
    goBack("/events?view=tasks");
    expect(view()).toBe("Month");
    go("/chat?channel=c1");
    go("/events?view=tasks");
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
    await pressRow();
    expect(month()).toBe("March 2027");
  });

  it("Today shows on another month only, and goes back to this one", async () => {
    await openMarch();
    await press("Today");
    expect(month()).toBe("December");
    expect(screen.queryByRole("button", { name: "Today" })).toBeNull();
  });
});

describe("what another page opened closes to it (#8669)", () => {
  /** March in Month, then a channel, then `address` from the channel. */
  async function fromChannel(address: string) {
    await openMarch();
    go("/chat?channel=c1");
    go(address);
  }

  it("an event opened from a channel closes to the channel, by its X or Escape", async () => {
    await fromChannel("/events?event=e1");
    expect(month()).toBe("March 2027");
    await userEvent.keyboard("{Escape}");
    expect(nav.address).toBe("/chat?channel=c1");
    go("/events?event=e1");
    await press("Close to Chat");
    expect(nav.address).toBe("/chat?channel=c1");
  });

  it("the browser's Back doesn't open it again once it is closed", async () => {
    await fromChannel("/events?event=e1");
    expect(nav.entries).toContain("/events?event=e1");
    await press("Close to Chat");
    expect(nav.entries).not.toContain("/events?event=e1");
  });

  it.each([
    ["An event", "/events?event=e1"],
    ["A task", "/events?task=t1"],
  ])(
    "%s closed from its full page goes Back past its panel, which Forward opens again (#9011)",
    async (_what, address) => {
      await fromChannel(address);
      go(`${address}&full=1`);
      const left = [...nav.entries];
      // The browser's own list of the tab's history, which jsdom hasn't.
      vi.stubGlobal("navigation", {
        currentEntry: { index: left.length - 1 },
        entries: () =>
          left.map((entry, index) => ({
            index,
            url: `${window.location.origin}${entry}`,
            sameDocument: true,
          })),
      });
      const back = vi
        .spyOn(window.history, "go")
        .mockImplementation((by = 0) => {
          nav.entries.splice(nav.entries.length + by);
          nav.go(nav.entries.at(-1)!, "replace");
        });
      await press("Close to Chat");
      expect(back).toHaveBeenCalledWith(-2);
      expect(nav.address).toBe("/chat?channel=c1");
      expect(nav.entries).toEqual(left.slice(0, -2));
      back.mockRestore();
      vi.unstubAllGlobals();
    },
  );

  it("a posting closes to the channel", async () => {
    await fromChannel("/events?posting=p1");
    expect(screen.getByText("A posting")).toBeTruthy();
    await press("Close to Chat");
    expect(nav.address).toBe("/chat?channel=c1");
  });

  it("Calendar is then as it was left: its month, its view and nothing open", async () => {
    await fromChannel("/events?task=t1");
    expect(view()).toBe("Tasks");
    await press("Close to Chat");
    expect(row()).toBe("/events");
    await pressRow();
    expect(view()).toBe("Month");
    expect(month()).toBe("March 2027");
    expect(screen.queryByText("A task")).toBeNull();
  });

  it("the day Calendar was left at is still open after an event from a channel", async () => {
    await openMarch();
    go("/events?day=2027-03-09");
    go("/chat?channel=c1");
    go("/events?event=e1");
    await press("Close to Chat");
    expect(row()).toBe("/events?day=2027-03-09");
  });

  it("once the list beside it is used, it closes to Calendar as it is now", async () => {
    await fromChannel("/events?event=e1");
    await press("Next month");
    await press("Close to Calendar");
    expect(nav.address).toBe("/events");
    expect(month()).toBe("April 2027");
    go("/chat?channel=c1");
    await pressRow();
    expect(month()).toBe("April 2027");
  });

  it("Escape closes to Calendar too, once the list beside it is used", async () => {
    await fromChannel("/events?event=e1");
    await press("Close to Chat");
    go("/events?event=e1");
    await press("Next month");
    await userEvent.keyboard("{Escape}");
    expect(nav.address).toBe("/events");
    expect(month()).toBe("April 2027");
  });

  it("one left open in Calendar still closes to the list there, whatever opened it since", async () => {
    await openMarch();
    go("/events?event=e1");
    go("/chat?channel=c1");
    go("/events?event=e1");
    await press("Close to Chat");
    await pressRow();
    expect(nav.address).toBe("/events?event=e1");
    await press("Close to Calendar");
    expect(nav.address).toBe("/events");
  });

  it("two that opened each other close to where the first was opened from", async () => {
    draw();
    go("/chat?channel=c1");
    go("/events?event=e1");
    go("/profile");
    go("/members?member=m1");
    go("/events?event=e1");
    await press("Close to Chat");
    expect(nav.address).toBe("/chat?channel=c1");
  });

  it("Tasks stays when the member went on using it", async () => {
    await fromChannel("/events?task=t1");
    await userEvent.click(screen.getByRole("tab", { name: "Tasks" }));
    go("/chat?channel=c1");
    await pressRow();
    expect(view()).toBe("Tasks");
    expect(screen.getByText("A task")).toBeTruthy();
  });

  it("stepping to the next row with Down is using the list", async () => {
    await fromChannel("/events?event=e1");
    const list = document.createElement("div");
    list.setAttribute("data-panel-list", "");
    list.innerHTML =
      '<a href="/events?event=e1">1</a><a href="/events?event=e2">2</a>';
    document.body.append(list);
    await userEvent.keyboard("{ArrowDown}");
    list.remove();
    expect(nav.address).toBe("/events?event=e2");
    await press("Close to Calendar");
    expect(nav.address).toBe("/events");
  });

  it("one opened from Calendar's own list closes to the list", async () => {
    await openMarch();
    go("/events?event=e1");
    await press("Close to Calendar");
    expect(nav.address).toBe("/events");
  });

  it("the same event opened from the list later closes to the list", async () => {
    await fromChannel("/events?event=e1");
    await press("Close to Chat");
    await pressRow();
    go("/events?event=e1");
    expect(
      screen.getByRole("button", { name: "Close to Calendar" }),
    ).toBeTruthy();
  });

  it("one a link opened closes to Calendar", async () => {
    nav.address = "/events?event=e1";
    draw();
    await press("Close to Calendar");
    expect(nav.address).toBe("/events");
  });

  it("its own page, its tabs and its Edit still go back to the channel", async () => {
    await fromChannel("/events?event=e1");
    go("/events?event=e1&tab=people");
    go("/events?event=e1&edit=1");
    go("/events?event=e1&full=1");
    await press("Close to Chat");
    expect(nav.address).toBe("/chat?channel=c1");
  });

  it("a task opened from inside the event closes to the channel too", async () => {
    await fromChannel("/events?event=e1");
    go("/events?task=t1");
    await press("Close to Chat");
    expect(nav.address).toBe("/chat?channel=c1");
  });

  it("the event is still the channel's after its minutes were read", async () => {
    await fromChannel("/events?event=e1");
    go("/events?event=e1&part=transcript");
    go("/events?event=e1");
    await press("Close to Chat");
    expect(nav.address).toBe("/chat?channel=c1");
  });

  it("an event made from a channel closes to the channel", async () => {
    draw();
    go("/chat?channel=c1");
    go("/events?new=1");
    await press("Create event");
    expect(nav.address).toBe("/events?event=e1");
    await press("Close to Chat");
    expect(nav.address).toBe("/chat?channel=c1");
  });

  it("a file that is minutes only leads on, so its event closes to the channel", async () => {
    draw();
    go("/chat?channel=c1");
    go("/documents?document=m1");
    expect(nav.address).toBe("/events?event=e1");
    await press("Close to Chat");
    expect(nav.address).toBe("/chat?channel=c1");
  });

  it("a member and your Profile close to the channel; one from the list closes to it", async () => {
    draw();
    go("/chat?channel=c1");
    go("/members?member=m1");
    await press("Close to Chat");
    expect(nav.address).toBe("/chat?channel=c1");
    go("/profile");
    go("/profile?open=points");
    await press("Close to Chat");
    expect(nav.address).toBe("/chat?channel=c1");
    go("/profile");
    await press("Another member");
    await press("Close to Directory");
    expect(nav.address).toBe("/members");
  });
});

describe("what is open over a page closes to it (#8644)", () => {
  it("Settings closes to the file it was opened over", async () => {
    draw();
    go("/documents?folder=f1");
    go("/documents?folder=f1&document=d1");
    go("/settings");
    await press("Close Settings");
    expect(nav.address).toBe("/documents?folder=f1&document=d1");
  });

  it("a record's back arrow is where it was opened from, whatever came between", async () => {
    draw();
    go("/chat?channel=c1");
    go("/documents?document=d1");
    expect(screen.getByRole("button", { name: /^Back to/ }).textContent).toBe(
      "Back to Chat",
    );
    go("/events");
    goBack("/documents?document=d1");
    await press("Back to Chat");
    expect(nav.address).toBe("/chat?channel=c1");
  });

  it("through another record, the way back is still the first one's", async () => {
    draw();
    go("/chat?channel=c1");
    go("/documents?document=d1");
    go("/documents?document=d2");
    await press("Back to Chat through document");
    expect(nav.address).toBe("/chat?channel=c1");
  });

  it("a record opened again from elsewhere goes back there", () => {
    draw();
    go("/chat?channel=c1");
    go("/documents?document=d1");
    go("/events");
    go("/documents?document=d1");
    expect(screen.getByRole("button", { name: /^Back to/ }).textContent).toBe(
      "Back to Calendar",
    );
  });

  it("a record a link opened names nowhere", () => {
    nav.address = "/documents?document=d1";
    draw();
    expect(screen.getByText("Opened by a link")).toBeTruthy();
  });

  it("a place's row opens the list a record was read from", async () => {
    draw();
    go("/documents?folder=f1");
    go("/documents?document=d1");
    go("/chat");
    expect(row("Resources row")).toBe("/documents?folder=f1");
  });

  it("the Directory is left on its tab, without the card over it", () => {
    draw();
    go("/members?tab=alumni");
    go("/members?tab=alumni&member=m1");
    go("/chat");
    expect(row("Directory row")).toBe("/members?tab=alumni");
  });
});

describe("which addresses are gone back to", () => {
  it.each([
    ["/events", "new=1", true],
    ["/events", "event=e1&edit=1", true],
    ["/events", "event=e1", false],
    ["/events", "event=e1&full=1", false],
    ["/documents", "folder=f1", false],
    ["/documents", "folder=f1&panel=upload", true],
    ["/documents", "document=d1", false],
    ["/settings", "", true],
    ["/settings/chapter", "", true],
    ["/whats-new", "", true],
    ["/suggestions", "suggestion=s1", true],
    ["/chat", "channel=c1", false],
  ])("%s?%s is only passed through: %s", (path, query, passing) => {
    expect(isPassing(path, new URLSearchParams(query))).toBe(passing);
  });

  it.each([
    ["event=e1", null],
    ["event=e1&full=1", "full"],
    ["meeting=m1", "meeting"],
    ["minutes=m1", "minutes"],
    ["folder=f1&document=d1", "document"],
    ["vote=v1", "vote"],
    ["folder=f1", null],
  ])("%s draws a record in the page's place: %s", (query, cover) => {
    expect(coverAt(new URLSearchParams(query))).toBe(cover);
  });
});
