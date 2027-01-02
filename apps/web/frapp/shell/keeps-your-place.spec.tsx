import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFrappClient } from "@repo/api-sdk";
import { DEFAULT_CALENDAR_PICKS, FrappClientProvider } from "@repo/hooks";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import { Link, usePathname, useSearchParams } from "@repo/ui/web/page-move";
import { goBack, goForward, inShell, shown, spotOf } from "@/tests/in-shell";
import { CalendarPlace } from "../calendar/calendar-place";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { usePlaceLink, useRememberPlace } from "./kept-places";
import { isLevel, recordAt } from "./opens-as";
import { usePlacePathname } from "./use-address";

/**
 * Going back finds things as they were (#8644), as a tester reported it:
 * Calendar on another month, then New event closed, or a channel visited,
 * and the month was this one again. The real Calendar in the real panes;
 * what is opened over it, and the channel, are pages with only a name.
 */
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
    scope: "mine",
    scopes: [
      { value: "mine", label: "Mine" },
      { value: "chapter", label: "All" },
    ],
    loading: false,
    failed: false,
  }),
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("./reads-notices", () => ({ ReadsNotices: () => null }));

/** What the page that stands for a channel, or for a record, links to. */
const LINKS = {
  "an event": "/events?event=e1",
  "the event's tasks": "/events?event=e1&part=tasks",
  "a task": "/events?task=t1",
  "a posting": "/events?posting=p1",
  "an older day": "/events?day=2026-10-05",
  "a day": "/events?day=2026-11-02",
  "New event": "/events?new=1",
  "the channel": "/chat?channel=c1",
  "a folder": "/documents?folder=f1",
  "a file": "/documents?folder=f1&document=d1",
  "another file": "/documents?document=d2",
  "the minutes": "/meetings/m1",
  "your Profile": "/profile",
  "someone's points": "/members?member=u2&points=1",
  Alumni: "/members?tab=alumni",
  Settings: "/settings",
};

function Page() {
  const record = recordAt(`${usePathname()}?${useSearchParams()}`);
  const name = record && !isLevel(record.kind) ? record.kind : "page";
  return (
    <Pane>
      <PaneHeader title={name} />
      <PaneBody>
        {Object.entries(LINKS).map(([words, href]) => (
          <Link key={href} href={href}>{`${name}: ${words}`}</Link>
        ))}
      </PaneBody>
    </Pane>
  );
}

/** The sidebar's row for a place. */
function PlaceRow({ path }: { path: string }) {
  const { href, onNavigate } = usePlaceLink(path, usePlacePathname() === path);
  return <Link href={href} onNavigate={onNavigate}>{`${path} row`}</Link>;
}
function Sidebar() {
  useRememberPlace();
  return (
    <>
      <PlaceRow path="/events" />
      <PlaceRow path="/chat" />
      <PlaceRow path="/documents" />
      <PlaceRow path="/members" />
    </>
  );
}

const client = createFrappClient({ baseUrl: "http://localhost" });
const Providers = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    <FrappClientProvider client={client} userId="me" chapterId="chapter-a">
      {children}
    </FrappClientProvider>
  </QueryClientProvider>
);
const open = (at = "/events") =>
  inShell({
    at,
    sidebar: () => <Sidebar />,
    wrapper: Providers,
    draw: ({ address }) =>
      address.startsWith("/events") && !recordAt(address) ? (
        <CalendarPlace />
      ) : (
        <Page />
      ),
  });

const press = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));
const follow = (words: string) =>
  userEvent.click(screen.getByText(words, { exact: true }));
const pressRow = (path = "/events") => follow(`${path} row`);
/** The month on the wall, the first heading under the page's own. */
const month = () =>
  screen.getAllByRole("heading", { level: 2 })[0]?.textContent;
/** Which of Calendar's two pages is up, by its button. */
const view = () =>
  screen.queryByRole("button", { name: "New task" }) ? "Tasks" : "Calendar";
/** A close is the browser's Back, which answers a moment later. */
const closedTo = (address: string) =>
  waitFor(() => {
    expect(shown()).toMatchObject({ address, over: null });
    expect(screen.queryByRole("button", { name: /^Close/ })).toBeNull();
  });

beforeEach(() => dropAllKeptDrafts());
afterEach(cleanup);

async function openMarch() {
  open();
  for (let step = 0; step < 3; step += 1) await press("Next month");
  expect(month()).toBe("March 2027");
}

describe("Calendar is as it was left (#8644)", () => {
  it("closing New event goes back to the month it was opened over", async () => {
    await openMarch();
    await press(/New event/);
    expect(month()).toBe("March 2027");
    await press(/^Back to Calendar/);
    await closedTo("/events");
    expect(month()).toBe("March 2027");
  });

  it("a channel and back finds the same month, by its row or by Back", async () => {
    await openMarch();
    await pressRow("/chat");
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
    await pressRow();
    expect(month()).toBe("March 2027");
    await pressRow("/chat");
    await goBack();
    expect(month()).toBe("March 2027");
  });

  it("an event opened from a channel leaves the month alone, and is not in Calendar after", async () => {
    await openMarch();
    await pressRow("/chat");
    await follow("page: an event");
    await pressRow();
    expect(shown()).toMatchObject({ address: "/events", over: null });
    expect(month()).toBe("March 2027");
  });

  it("Tasks is still open after a channel, and its name goes back to the days", async () => {
    await openMarch();
    await press("Tasks");
    expect(view()).toBe("Tasks");
    await pressRow("/chat");
    await pressRow();
    expect(view()).toBe("Tasks");
    await press("Back to Calendar");
    await waitFor(() => expect(view()).toBe("Calendar"));
    expect(month()).toBe("March 2027");
  });

  it("a link to a day moves the month, whatever it was left on", async () => {
    await openMarch();
    await pressRow("/chat");
    await follow("page: an older day");
    expect(month()).toBe("October");
    await pressRow("/chat");
    await follow("page: a day");
    expect(month()).toBe("November");
  });

  it("the row closes what is open while Calendar is showing", async () => {
    open("/events?event=e1");
    await pressRow();
    await closedTo("/events");
  });

  it("the row never opens a form that was left open", async () => {
    await openMarch();
    await press(/New event/);
    await pressRow("/chat");
    await pressRow();
    expect(shown()).toMatchObject({ address: "/events", over: null });
  });

  it("Today shows on another month only, and goes back to this one", async () => {
    await openMarch();
    await press("Today");
    expect(month()).toBe("December");
    expect(screen.queryByRole("button", { name: "Today" })).toBeNull();
  });
});

describe("a place's row opens it where it was left, never what was read over it", () => {
  it("the folder a file was read from", async () => {
    open("/documents");
    await follow("page: a folder");
    await follow("page: a file");
    await pressRow("/chat");
    await pressRow("/documents");
    expect(shown()).toMatchObject({
      address: "/documents?folder=f1",
      over: null,
    });
  });

  it("the Directory's list, without what stood beside it", async () => {
    open("/members");
    await follow("page: Alumni");
    await follow("page: someone's points");
    await pressRow("/chat");
    await pressRow("/members");
    expect(shown()).toMatchObject({
      address: "/members?tab=alumni",
      over: null,
    });
  });
});

describe("what another page opened closes to it (#8669)", () => {
  const CHANNEL = "/chat?channel=c1";

  it.each([
    ["an event", "event"],
    ["a task", "task"],
    ["a posting", "posting"],
  ])(
    "%s opened from a channel stands beside it, and closes to it by its X, Escape or Back",
    async (words, kind) => {
      open(CHANNEL);
      const leave = [
        () => press(`Close ${kind}`),
        () => userEvent.keyboard("{Escape}"),
        goBack,
      ];
      for (const by of leave) {
        await follow(`page: ${words}`);
        expect(spotOf(screen.getByRole("heading", { name: kind }))).toBe(
          "side",
        );
        await by();
        await closedTo(CHANNEL);
      }
      // Closed, it is the step after this one.
      await goForward();
      expect(spotOf(screen.getByRole("heading", { name: kind }))).toBe("side");
    },
  );

  it("New event opened from a channel goes back to that channel", async () => {
    open(CHANNEL);
    await follow("page: New event");
    await press(/^Back to/);
    await waitFor(() =>
      expect(shown()).toMatchObject({ address: CHANNEL, over: null }),
    );
  });

  it("one a link opened closes to Calendar", async () => {
    open("/events?event=e1");
    await press("Close event");
    await closedTo("/events");
  });

  it.each([
    ["your Profile", "profile"],
    ["someone's points", "member-points"],
  ])("%s closes to the page it was opened from", async (words, kind) => {
    for (const from of [CHANNEL, "/members?tab=alumni"]) {
      open(from);
      await follow(`page: ${words}`);
      await press(`Close ${kind}`);
      await closedTo(from);
      cleanup();
    }
  });

  it("minutes opened from an event go back to it, where it was", async () => {
    open(CHANNEL);
    await follow("page: an event");
    await follow("event: the minutes");
    const standing = (name: string) =>
      spotOf(screen.getByRole("heading", { name }));
    expect(standing("minutes")).toBe("middle");
    expect(standing("event")).toBe("side");
    await press(/^Back to/);
    await waitFor(() => expect(standing("page")).toBe("middle"));
    expect(standing("event")).toBe("side");
    await press("Close event");
    await closedTo(CHANNEL);
  });

  it("a file read after another goes back to the first, and that one to the channel", async () => {
    open(CHANNEL);
    await follow("page: a file");
    await follow("file: another file");
    await press("Back to file");
    await screen.findByRole("button", { name: "Back to page" });
    expect(shown().address).toBe("/documents?folder=f1&document=d1");
    await press("Back to page");
    await closedTo(CHANNEL);
  });

  it("a record opened again from elsewhere goes back there", async () => {
    open(CHANNEL);
    await follow("page: a file");
    await pressRow("/members");
    await follow("page: a file");
    await press(/^Back to/);
    await closedTo("/members");
  });

  it("Settings closes to the file it was opened over, still over the channel", async () => {
    open(CHANNEL);
    await follow("page: a file");
    await follow("file: Settings");
    expect(shown().address).toBe("/settings");
    await goBack();
    await waitFor(() =>
      expect(shown()).toMatchObject({
        address: "/documents?folder=f1&document=d1",
        over: { address: CHANNEL },
      }),
    );
  });

  it("its parts, its full page and a task opened from it still lead back to the channel", async () => {
    open(CHANNEL);
    await follow("page: an event");
    await follow("event: the event's tasks");
    await press("Expand event");
    await press("Expand event");
    await follow("event: a task");
    await press("Close task");
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "task" }),
      ).not.toBeInTheDocument(),
    );
    await press(/^Back to/);
    await waitFor(() =>
      expect(shown()).toMatchObject({ address: CHANNEL, over: null }),
    );
  });
});
