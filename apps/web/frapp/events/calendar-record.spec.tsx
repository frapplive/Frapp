import { act, cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Link } from "@repo/ui/web/page-move";
import { goBack, goForward, inShell, shown, spotOf } from "@/tests/in-shell";

/**
 * What Calendar's addresses open over a page, where each stands and where it
 * closes to (3A9, #7008; #8003, #8138, #7290). The pages themselves are
 * stand-ins with a header of their own, so the shell's real ways out are on
 * them; what each page draws is its own spec's.
 */
const state = vi.hoisted(() => ({
  permissions: [] as string[],
  event: undefined as Record<string, unknown> | undefined,
  eventFails: false,
  meeting: { data: undefined, isError: false } as {
    data: { event_id: string | null; status: "draft" | "posted" } | undefined;
    isError: boolean;
  },
  toast: vi.fn(),
}));

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useViewerUserId: () => "me",
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useEvent: () => ({
    data: state.eventFails ? undefined : state.event,
    isError: state.eventFails,
  }),
  useMeeting: () => state.meeting,
  useChatOnly: () => false,
}));
vi.mock("@repo/hooks/use-task-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-task-page")>()),
  useTaskPage: (taskId: string) => ({
    status: "ready",
    task: { id: taskId },
    controls: { edit: state.permissions.includes("tasks:manage") },
  }),
}));
vi.mock("@repo/hooks/posting-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/posting-page")>()),
  usePostingPage: () => ({
    status: "ready",
    posting: { id: "p1", title: "Stock the pantry" },
    canManage: state.permissions.includes("tasks:manage"),
  }),
}));

/** A page that is only its name and its links. */
const stand = vi.hoisted(() => ({
  in: async () => {
    const { Pane, PaneBody } = await import("../ui/pane");
    const { PaneHeader } = await import("../ui/pane-header");
    const { Link: To } = await import("@repo/ui/web/page-move");
    return function Stand({
      name,
      links = [],
      presses = {},
    }: {
      name: string;
      links?: readonly string[];
      presses?: Record<string, () => void>;
    }) {
      return (
        <Pane>
          <PaneHeader title={name} />
          <PaneBody>
            <input aria-label="Typed" />
            {links.map((href) => (
              <To key={href} href={href}>
                {href}
              </To>
            ))}
            {Object.entries(presses).map(([word, press]) => (
              <button key={word} onClick={press}>
                {word}
              </button>
            ))}
          </PaneBody>
        </Pane>
      );
    };
  },
}));
vi.mock("./event-page", async () => {
  const Stand = await stand.in();
  return {
    EventPage: ({ eventId }: { eventId: string }) => (
      <Stand
        name={`Event ${eventId}`}
        links={[
          `/events?event=${eventId}&edit=1`,
          `/events?new=1&duplicate=${eventId}`,
          "/events?event=e2",
        ]}
      />
    ),
  };
});
vi.mock("./minutes-part", async () => {
  const Stand = await stand.in();
  return {
    MinutesPartPage: ({ part }: { part: string }) => (
      <Stand name={`Part ${part}`} />
    ),
  };
});
vi.mock("./meeting-minutes-page", async () => {
  const Stand = await stand.in();
  return {
    MeetingMinutesPage: ({ meetingId }: { meetingId: string }) => (
      <Stand name={`Minutes ${meetingId}`} />
    ),
  };
});
vi.mock("../minutes/minutes-editor", async () => {
  const Stand = await stand.in();
  return {
    MinutesEditorPage: ({ meetingId }: { meetingId: string }) => (
      <Stand name={`Writing ${meetingId}`} />
    ),
  };
});
vi.mock("./council-visit-page", () => ({ CouncilVisitPage: () => null }));
vi.mock("./event-form", async () => {
  const Stand = await stand.in();
  return {
    NewEventPane: ({
      prefill,
      template,
      onClose,
      onCreated,
    }: {
      prefill?: { date?: string };
      template?: { key: string };
      onClose: () => void;
      onCreated: (id: string | null) => void;
    }) => (
      <Stand
        name={["New event", prefill?.date, template?.key]
          .filter(Boolean)
          .join(" ")}
        presses={{ Create: () => onCreated("made"), Cancel: onClose }}
      />
    ),
    EditEventPane: ({ onSaved }: { onSaved: (rebuilt: boolean) => void }) => (
      <Stand
        name="Edit event"
        presses={{
          Save: () => onSaved(false),
          "Save the series": () => onSaved(true),
        }}
      />
    ),
  };
});
vi.mock("../tasks/task-page", async () => {
  const Stand = await stand.in();
  return {
    TaskPage: ({ taskId }: { taskId: string }) => (
      <Stand
        name={`Task ${taskId}`}
        links={[`/events?task=${taskId}&edit=1`]}
      />
    ),
  };
});
vi.mock("../tasks/task-form", async () => {
  const Stand = await stand.in();
  return {
    NewTaskPane: ({
      prefill,
      onClose,
    }: {
      prefill?: { due?: string };
      onClose: () => void;
    }) => (
      <Stand
        name={["New task", prefill?.due].filter(Boolean).join(" ")}
        presses={{ Cancel: onClose }}
      />
    ),
    EditTaskPane: ({ onClose }: { onClose: () => void }) => (
      <Stand name="Edit task" presses={{ Save: onClose }} />
    ),
    EditPostingPane: () => <Stand name="Edit posting" />,
  };
});
vi.mock("../tasks/posting-page", async () => {
  const Stand = await stand.in();
  return { PostingPage: () => <Stand name="Posting p1" /> };
});

import { PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { CalendarRecord } from "./calendar-record";
import { MeetingRecord } from "./meeting-record";

const OFFICER = [
  "events:create",
  "events:update",
  "members:view",
  "tasks:manage",
];
const MEMBER = ["events:create", "members:view"];

/** The page under it, with a row for each thing it opens. */
function List({ name }: { name: string }) {
  return (
    <Pane>
      <PaneHeader title={name} />
      <PaneBody>
        {[
          "/events?event=e1",
          "/events?task=t1",
          "/events?posting=p1",
          "/events?new=1&day=2026-12-08",
          "/events?new=1&day=2026-12-09",
          "/events?new=task",
          "/meetings/m1",
        ].map((href) => (
          <Link key={href} href={href}>
            {href}
          </Link>
        ))}
      </PaneBody>
    </Pane>
  );
}

function draw({ address }: { address: string }) {
  const query = new URL(address, "http://x").searchParams;
  if (address.startsWith("/meetings/")) return <MeetingRecord />;
  if (!address.startsWith("/events")) return <List name="Resources" />;
  return ["event", "task", "posting", "new", "minutes"].some((name) =>
    query.has(name),
  ) ? (
    <CalendarRecord />
  ) : (
    <List name={query.has("view") ? "Tasks" : "Calendar"} />
  );
}

const open = (at: string, form?: "narrow") => inShell({ at, draw, form });
const press = (name: string) =>
  userEvent.click(screen.getByText(name, { exact: true }));
const where = (name: string) => spotOf(screen.queryByRole("heading", { name }));
const settle = () => act(() => new Promise((done) => setTimeout(done, 20)));
/** Presses a way out of the page `name`, and waits for the Back it asks for. */
const leave = async (name: string, by: RegExp) => {
  const pane = screen.getByRole("heading", { name }).closest("section")!;
  await userEvent.click(within(pane).getByRole("button", { name: by }));
  await settle();
};
const pressAndSettle = async (name: string) => {
  await press(name);
  await settle();
};

beforeEach(() => {
  state.permissions = OFFICER;
  state.event = {
    id: "e1",
    name: "Chapter",
    start_time: "2026-12-06T23:00:00Z",
    end_time: "2026-12-07T00:00:00Z",
    created_by: "someone-else",
  };
  state.eventFails = false;
  state.meeting = { data: undefined, isError: false };
  state.toast.mockReset();
});
afterEach(cleanup);

describe("what an address of Calendar's opens", () => {
  it.each([
    ["new=1", OFFICER, "New event"],
    ["new=1", [], "Calendar"],
    ["new=task", OFFICER, "New task"],
    ["new=task", MEMBER, "Tasks"],
    ["event=e1&edit=1", OFFICER, "Edit event"],
    ["event=e1&edit=1", MEMBER, "Event e1"],
    // Whoever made the event opens its Edit too.
    ["event=e1&edit=1", MEMBER, "Edit event", { id: "e1", created_by: "me" }],
    ["event=e1&part=people", MEMBER, "Part people"],
    ["event=e1&part=nonsense", MEMBER, "Event e1"],
    ["task=t1&edit=1", OFFICER, "Edit task"],
    ["task=t1&edit=1", MEMBER, "Task t1"],
    ["posting=p1&edit=1", OFFICER, "Edit posting"],
    ["posting=p1&edit=1", MEMBER, "Posting p1"],
    // A task's address wins over a posting's.
    ["posting=p1&task=t1", MEMBER, "Task t1"],
    ["minutes=m1", MEMBER, "Writing m1"],
  ])("?%s for %j opens %s", async (query, permissions, opens, event?) => {
    state.permissions = permissions;
    if (event) state.event = event;
    open(`/events?${query}`);
    await settle();
    expect(where(opens)).not.toBeNull();
    // A form nobody offered says nothing as it leaves.
    expect(state.toast).not.toHaveBeenCalled();
  });

  it("says why a Duplicate of what can't be read leaves", async () => {
    state.eventFails = true;
    open("/events?new=1&duplicate=e1");
    await settle();
    expect(where("Calendar")).toBe("middle");
    expect(state.toast).toHaveBeenCalledTimes(1);
  });
});

it("opens another day's New event afresh, in the place of the first", async () => {
  open("/events");
  await press("/events?new=1&day=2026-12-08");
  const typed = (name: string) =>
    within(
      screen.getByRole("heading", { name }).closest("section")!,
    ).getByLabelText("Typed");
  await userEvent.type(typed("New event 2026-12-08"), "Dinner");
  await pressAndSettle("/events?new=1&day=2026-12-09");
  expect(typed("New event 2026-12-09")).toHaveValue("");
  expect(where("New event 2026-12-09")).toBe("middle");
  expect(where("Calendar")).toBe("side");
  await goBack();
  expect(where("Calendar")).toBe("middle");
});

describe("opened from a list", () => {
  it.each([
    ["/events?event=e1", "Event e1"],
    ["/events?task=t1", "Task t1"],
    ["/events?posting=p1", "Posting p1"],
    ["/events?new=task", "New task"],
  ])(
    "%s stands at the side, and closes to the list as it was",
    async (href, name) => {
      open("/events?view=tasks&whose=chapter");
      await press(href);
      expect(where("Tasks")).toBe("middle");
      expect(where(name)).toBe("side");
      await leave(name, /^Close/);
      expect(shown()).toMatchObject({
        address: "/events?view=tasks&whose=chapter",
        over: null,
      });
      await goForward();
      expect(where(name)).toBe("side");
      await goBack();
      expect(where("Tasks")).toBe("middle");
    },
  );

  it("New event takes the middle on the day it was opened from, and what it makes takes its place", async () => {
    open("/events?day=2026-12-08");
    await press("/events?new=1&day=2026-12-08");
    expect(where("New event 2026-12-08")).toBe("middle");
    expect(where("Calendar")).toBe("side");
    await pressAndSettle("Create");
    expect(where("Event made")).toBe("side");
    expect(where("Calendar")).toBe("middle");
    await leave("Event made", /^Close/);
    expect(shown().address).toBe("/events?day=2026-12-08");
  });

  it("opens New task with Due set to the day a link names, over Tasks", async () => {
    open("/events?new=task&day=2026-12-08");
    expect(where("New task 2026-12-08")).toBe("side");
    await pressAndSettle("Cancel");
    expect(shown()).toMatchObject({
      address: "/events?view=tasks",
      over: null,
    });
  });

  it("shows one at a time in a narrow window, with an arrow back to the list", async () => {
    open("/events", "narrow");
    await press("/events?event=e1");
    expect(where("Event e1")).toBe("middle");
    expect(where("Calendar")).toBeNull();
    await leave("Event e1", /^Back to Calendar/);
    expect(where("Calendar")).toBe("middle");
  });
});

describe("an event's own forms", () => {
  it("gives Edit the middle, with the event at its side, and goes back to the list and event it left", async () => {
    open("/events");
    await press("/events?event=e1");
    await press("/events?event=e1&edit=1");
    expect(where("Edit event")).toBe("middle");
    expect(where("Event e1")).toBe("side");
    await pressAndSettle("Save");
    expect(where("Event e1")).toBe("side");
    expect(where("Calendar")).toBe("middle");
  });

  it("goes back from Edit to the event at the size it had", async () => {
    open("/events");
    await press("/events?event=e1");
    await leave("Event e1", /^Expand/);
    await press("/events?event=e1&edit=1");
    await pressAndSettle("Save");
    expect(where("Event e1")).toBe("middle");
    expect(where("Calendar")).toBe("side");
  });

  it("leaves the event too when the save made its series again under other ids", async () => {
    open("/events");
    await press("/events?event=e1");
    await press("/events?event=e1&edit=1");
    await pressAndSettle("Save the series");
    expect(shown()).toMatchObject({ address: "/events", over: null });
  });

  it("gives Duplicate the middle, filled in from it", async () => {
    open("/events");
    await press("/events?event=e1");
    await press("/events?new=1&duplicate=e1");
    expect(where("New event duplicate:e1")).toBe("middle");
    expect(where("Event e1")).toBe("side");
    await pressAndSettle("Cancel");
    expect(where("Event e1")).toBe("side");
  });

  it("opens another event in its pane, with an arrow to the first and an X to the list", async () => {
    open("/events");
    await press("/events?event=e1");
    await press("/events?event=e2");
    expect(where("Event e2")).toBe("side");
    await leave("Event e2", /^Back to Event e1/);
    expect(where("Event e1")).toBe("side");
    await press("/events?event=e2");
    await leave("Event e2", /^Close/);
    expect(shown().over).toBeNull();
  });

  it("opens a task's Edit in the task's pane, and goes back to the task", async () => {
    open("/events");
    await press("/events?task=t1");
    await press("/events?task=t1&edit=1");
    expect(where("Edit task")).toBe("side");
    expect(where("Calendar")).toBe("middle");
    await pressAndSettle("Save");
    expect(where("Task t1")).toBe("side");
  });
});

describe("minutes at their own address (#7290)", () => {
  const POSTED = { event_id: "e1", status: "posted" as const };
  const DRAFT = { event_id: "e1", status: "draft" as const };
  const NO_EVENT = { event_id: null, status: "posted" as const };

  it.each([
    ["/meetings/m1", POSTED, "Event e1"],
    ["/meetings/m1/transcript", POSTED, "Part transcript"],
    ["/meetings/m1?part=tasks", POSTED, "Part tasks"],
    ["/meetings/m1/notes", POSTED, "Event e1"],
    ["/meetings/m1", DRAFT, "Writing m1"],
    // A note-taker's own notes are on the meeting's page.
    ["/meetings/m1/notes", DRAFT, "Event e1"],
    // Posted minutes with no event have their own page (#7809).
    ["/meetings/m1", NO_EVENT, "Minutes m1"],
    ["/meetings/m1/transcript", NO_EVENT, "Part transcript"],
    ["/meetings/m1/notes", NO_EVENT, "Minutes m1"],
    [
      "/meetings/m1/notes",
      { event_id: null, status: "draft" as const },
      "Writing m1",
    ],
  ])("%s of %j opens %s", async (address, meeting, opens) => {
    state.meeting = { data: meeting, isError: false };
    open(address);
    await settle();
    expect(where(opens)).toBe("middle");
  });

  it.each([
    [POSTED, "Event e1"],
    [DRAFT, "Writing m1"],
    [NO_EVENT, "Minutes m1"],
  ])(
    "%j opens in the middle over the page it was pressed on, and goes back to it",
    async (meeting, name) => {
      state.meeting = { data: meeting, isError: false };
      open("/documents");
      await pressAndSettle("/meetings/m1");
      expect(where(name)).toBe("middle");
      expect(where("Resources")).toBe("side");
      await leave(name, /^Back to Resources/);
      expect(shown()).toMatchObject({ address: "/documents", over: null });
    },
  );
});
