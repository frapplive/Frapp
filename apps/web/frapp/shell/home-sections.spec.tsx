import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  councilQuestion,
  type CouncilQuestion,
  type NeedsYouList,
  type NeedsYouRow,
  type NowOrNext,
} from "@repo/hooks";
import { TASK_VIEW_WORDS } from "@repo/hooks/calendar-task-view";
import type { HomeEventRow } from "@repo/hooks/now-or-next";
import {
  CHANNELS_HOME_WORDS,
  COUNCIL_INVITE_WORDS,
  COUNCIL_REQUEST_WORDS,
  councilEventWebHref,
  councilVisitWebHref,
  eventWebHref,
} from "@repo/validation";
import { chatDeepLink } from "@/lib/chat/chat-links";
import { taskPagePath } from "../tasks/task-paths";

/**
 * Now and Needs you over the sidebar's channels (#8304, #8301): what a row
 * opens, its right click, the box on a note, and the fold. Which
 * rows there are and their words are `@repo/hooks`' own specs.
 */
const data = vi.hoisted(() => ({
  shown: null as NowOrNext | null,
  /** A council's own. */
  next: null as unknown,
  list: null as NeedsYouList | null,
  /** Ticked a moment ago, so kept though the list has let them go. */
  ticked: [] as NeedsYouRow[],
  asked: vi.fn(),
  kind: "chapter",
  collapsed: new Set<string>(),
  fold: vi.fn(),
  tick: vi.fn(),
  held: false,
  hide: vi.fn(),
  clear: vi.fn(),
  remind: vi.fn(),
  push: vi.fn(),
  state: "in",
  council: {
    asking: null as CouncilQuestion | null,
    open: vi.fn(),
    close: vi.fn(),
    answer: vi.fn(),
  },
}));

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: data.push, replace: vi.fn() }),
}));
vi.mock("./reads-notices", () => ({ ReadsNotices: () => null }));
// A new chapter's setup, over these, has its own spec.
vi.mock("./setup-row", () => ({ SetupRow: () => null }));
vi.mock("@repo/hooks/council-calendar", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/council-calendar")>()),
  useCouncilNext: () => ({ state: "in", row: data.next, here: null }),
}));
vi.mock("@repo/hooks/shell-look", () => ({
  useShellLook: () => ({ chapter: {}, access: { kind: data.kind } }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useNowOrNext: (options: unknown) => {
    data.asked("events", options);
    return data.shown;
  },
  useNeedsYou: (options: unknown) => {
    data.asked("needs you", options);
    return data.list;
  },
  useNowOrNextState: () => data.state,
  useNeedsYouState: () => data.state,
  useNeedsYouWrites: () => ({
    hide: data.hide,
    clear: data.clear,
    remind: data.remind,
  }),
  useNeedsYouTicks: (list: readonly NeedsYouRow[]) => ({
    rows: [
      ...list.map((row) => ({ row, done: false })),
      ...data.ticked.map((row) => ({ row, done: true })),
    ],
    tick: data.tick,
  }),
  useCouncilAnswer: () => data.council,
  useSidebarPreferences: () => ({ collapsed: data.collapsed }),
  useSetSidebarSectionCollapsed: () => ({ mutate: data.fold }),
}));

vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: data.held ? "ended" : null }),
}));

import { goBack, inShell, shown, spotOf } from "@/tests/in-shell";
import { HomeSections } from "./home-sections";

/** The sections as the channel list holds them. */
const Sections = () => (
  <HomeSections
    places={{ held: {}, settled: vi.fn(), waiting: false, landed: vi.fn() }}
  />
);

const place = { channelId: "social", messageId: "m-1", threadRootId: null };
const rows = {
  task: {
    kind: "task",
    key: "task:t-1",
    taskId: "t-1",
    title: "Book the bus",
    detail: "Due yesterday",
    late: true,
    tick: {} as never,
  },
  poll: {
    ...place,
    kind: "poll",
    key: "poll:m-1",
    title: "Which night for formal?",
    detail: "Poll in social · closes tomorrow",
  },
  reminder: {
    ...place,
    messageId: "m-2",
    threadRootId: "m-root",
    kind: "reminder",
    key: "reminder:m-2",
    title: "Send the venue contract",
    detail: "Reminder · Jordan Park in exec",
    opens: true,
  },
  signup: {
    ...place,
    messageId: "m-3",
    kind: "signup",
    key: "signup:m-3",
    title: "Parents weekend setup",
    detail: "Sign-up in events",
  },
  council: {
    kind: "council",
    key: "council:link-1",
    linkId: "link-1",
    askedAt: "2026-12-23T12:00:00",
    askedBy: null,
    councilName: "Interfraternity Council",
    recruits: true,
    title: "Interfraternity Council",
    detail: "Council invite",
  },
  request: {
    kind: "council-request",
    key: "council-request:link-2",
    linkId: "link-2",
    askedAt: "2026-12-23T12:00:00",
    askedBy: null,
    chapterName: "Phi Gamma Delta",
    mark_text: null,
    color: "#6d4aa0",
    title: "Phi Gamma Delta",
    detail: "Asks to join",
  },
  vote: {
    kind: "bid-vote",
    key: "bid-vote:v-1",
    voteId: "v-1",
    title: "Bid vote",
    detail: "3 left",
  },
} satisfies Record<string, NeedsYouRow>;

const user = userEvent.setup();
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => user.click(button(name));
const rightClick = (name: string | RegExp) =>
  user.pointer({ keys: "[MouseRight]", target: button(name) });
const pick = (name: string) =>
  user.click(screen.getByRole("menuitem", { name }));

beforeEach(() => {
  data.shown = null;
  data.next = null;
  data.list = null;
  data.ticked = [];
  data.council.asking = null;
  data.council.open.mockClear();
  data.council.close.mockClear();
  data.council.answer.mockClear();
  data.kind = "chapter";
  data.held = false;
  data.collapsed = new Set();
  for (const spy of [
    data.asked,
    data.fold,
    data.tick,
    data.hide,
    data.clear,
    data.remind,
    data.push,
  ])
    spy.mockClear();
});

const ticket = (row: Partial<HomeEventRow>): HomeEventRow => ({
  eventId: "e-1",
  title: "Chapter meeting",
  time: "7:00 PM",
  place: "Until 8:30 PM · Great Hall",
  picture: "board",
  color: "plain",
  marked: false,
  council: null,
  ...row,
});

describe("Now and Up next (#8304)", () => {
  it("draws a ticket for each event that is on, and opens the one pressed", async () => {
    data.shown = {
      kind: "now",
      rows: [
        ticket({ marked: true }),
        ticket({ eventId: "e-2", title: "Study hours" }),
      ],
    };
    render(<Sections />);
    const now = screen.getByRole("region", { name: CHANNELS_HOME_WORDS.now });
    expect(now).toHaveTextContent("Until 8:30 PM · Great Hall");
    // Only the one they are at wears the stamp.
    expect(
      within(now).getAllByText(CHANNELS_HOME_WORDS.checkedIn),
    ).toHaveLength(1);
    expect(within(now).getAllByRole("button")).toHaveLength(2);
    await press(/^Study hours/);
    expect(data.push).toHaveBeenCalledWith(eventWebHref("e-2"));
  });

  it("shows the event ahead while nothing is on, and the council's beside it", async () => {
    data.shown = {
      kind: "next",
      rows: [
        ticket({ place: "Tomorrow · Chapter house" }),
        ticket({
          eventId: "v-1",
          title: "Prevention workshop",
          council: {
            id: "c-1",
            name: "Interfraternity Council",
            mark_text: "IFC",
            color: "#3e7bd6",
          },
        }),
      ],
    };
    render(<Sections />);
    expect(
      screen.getByRole("region", { name: CHANNELS_HOME_WORDS.upNext }),
    ).toHaveTextContent("Tomorrow · Chapter house");
    await press(/^Prevention workshop/);
    expect(data.push).toHaveBeenCalledWith(councilVisitWebHref("v-1"));
  });

  it("draws a council's own event, and opens it on its Calendar (#9148)", async () => {
    data.kind = "council";
    data.next = {
      kind: "event",
      key: "e-9",
      time: "3:00 PM",
      place: "Harlan 110 · 6 from each chapter",
      end: "6:00 PM",
      color: "lime",
      picture: "gavel",
      on: true,
      next: true,
      event: {
        id: "e-9",
        name: "Risk training",
        location: "Harlan 110",
        start_time: "2026-12-28T20:00:00.000Z",
        end_time: "2026-12-28T23:00:00.000Z",
      },
    };
    render(<Sections />);
    await press(/^Risk training, 3:00 PM, Until .* · Harlan 110$/);
    expect(data.push).toHaveBeenCalledWith(councilEventWebHref("e-9"));
    expect(
      screen.getByRole("region", { name: CHANNELS_HOME_WORDS.now }),
    ).toBeInTheDocument();
  });

  it("asks a council for no chapter's events and no tasks, which it hasn't got", () => {
    data.kind = "council";
    render(<Sections />);
    expect(data.asked).not.toHaveBeenCalledWith("events", expect.anything());
    expect(data.asked).toHaveBeenCalledWith("needs you", {
      tasks: false,
      events: false,
    });
  });
});

describe("where a row's own thing stands", () => {
  const openOver = (row: RegExp) => {
    inShell({
      at: "/documents",
      draw: ({ address }) => <h1>{address}</h1>,
      sidebar: () => <Sections />,
    });
    return press(row);
  };

  it.each([
    ["the next event", /^Chapter meeting/, "/events?event=e-1"],
    ["a task", /^Book the bus/, "/events?task=t-1"],
  ])(
    "opens %s at the side of the page, and Back closes it",
    async (_what, row, address) => {
      data.shown = { kind: "next", rows: [ticket({})] };
      data.list = { rows: [rows.task], reminders: [] };
      await openOver(row);
      await waitFor(() =>
        expect(spotOf(screen.getByText(address))).toBe("side"),
      );
      expect(spotOf(screen.getByText("/documents"))).toBe("middle");
      await goBack();
      expect(shown()).toMatchObject({ address: "/documents", over: null });
    },
  );
});

describe("Needs you (#8301)", () => {
  it("isn't there when nothing waits", () => {
    render(<Sections />);
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows three rows, then the rest, then three again", async () => {
    data.list = {
      rows: [rows.task, rows.poll, rows.reminder, rows.signup],
      reminders: [],
    };
    render(<Sections />);
    expect(screen.queryByText(rows.signup.title)).toBeNull();
    await press(CHANNELS_HOME_WORDS.showMore(1));
    expect(screen.getByText(rows.signup.title)).toBeInTheDocument();
    await press(CHANNELS_HOME_WORDS.showLess);
    expect(screen.queryByText(rows.signup.title)).toBeNull();
  });

  it("opens the task, the card in its channel and the reply in its thread", async () => {
    data.list = { rows: [rows.task, rows.poll, rows.reminder], reminders: [] };
    render(<Sections />);
    await press(/^Book the bus/);
    await press(/^Which night/);
    await press(/^Send the venue/);
    expect(data.push.mock.calls.map(([path]) => path)).toEqual([
      taskPagePath("t-1"),
      chatDeepLink({ channelId: "social", messageId: "m-1" }),
      chatDeepLink({
        channelId: "social",
        messageId: "m-2",
        threadRootId: "m-root",
      }),
    ]);
  });

  it("opens a council's invite as a question, going nowhere", async () => {
    data.list = { rows: [rows.council], reminders: [] };
    render(<Sections />);
    expect(button(/^Interfraternity Council/)).toHaveTextContent(
      rows.council.detail,
    );
    await press(/^Interfraternity Council/);
    expect(data.council.open).toHaveBeenCalledWith(rows.council);
    expect(data.push).not.toHaveBeenCalled();
    await rightClick(/^Interfraternity Council/);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it.each([
    [COUNCIL_INVITE_WORDS.join, "accepted"],
    [COUNCIL_INVITE_WORDS.decline, "declined"],
  ])("answers the invite with %s", async (word, answer) => {
    data.list = { rows: [rows.council], reminders: [] };
    data.council.asking = councilQuestion(rows.council);
    render(<Sections />);
    const dialog = screen.getByRole("dialog", {
      name: "Join Interfraternity Council?",
    });
    expect(dialog).toHaveTextContent(COUNCIL_INVITE_WORDS.sees(true)!);
    await user.click(within(dialog).getByRole("button", { name: word }));
    expect(data.council.answer).toHaveBeenCalledWith(answer);
  });

  it.each([
    ["Escape", () => user.keyboard("{Escape}")],
    [
      COUNCIL_INVITE_WORDS.later,
      () =>
        user.click(
          screen.getByRole("button", { name: COUNCIL_INVITE_WORDS.later }),
        ),
    ],
  ])("leaves the invite waiting on %s", async (_how, leave) => {
    data.list = { rows: [rows.council], reminders: [] };
    data.council.asking = councilQuestion(rows.council);
    render(<Sections />);
    await leave();
    expect(data.council.close).toHaveBeenCalled();
    expect(data.council.answer).not.toHaveBeenCalled();
  });

  it("opens a chapter's request with who is asking", async () => {
    data.list = { rows: [rows.request], reminders: [] };
    data.council.asking = councilQuestion({
      ...rows.request,
      askedBy: {
        name: "Morgan Ellis",
        title: "President",
        school_email: "morgan@northfield.edu",
      },
    });
    render(<Sections />);
    const dialog = screen.getByRole("dialog", {
      name: "Let Phi Gamma Delta join?",
    });
    expect(dialog).toHaveTextContent("President · morgan@northfield.edu");
    await user.click(
      within(dialog).getByRole("button", {
        name: COUNCIL_REQUEST_WORDS.accept,
      }),
    );
    expect(data.council.answer).toHaveBeenCalledWith("accepted");
  });

  it("hides a card from its right click", async () => {
    data.list = { rows: [rows.poll], reminders: [] };
    render(<Sections />);
    await rightClick(/^Which night/);
    await pick(CHANNELS_HOME_WORDS.hide);
    expect(data.hide).toHaveBeenCalledWith(rows.poll);
  });

  it("opens the vote on bids, which can't be hidden", async () => {
    data.list = { rows: [rows.vote], reminders: [] };
    render(<Sections />);
    await rightClick(/^Bid vote/);
    expect(screen.queryByRole("menu")).toBeNull();
    await press(/^Bid vote/);
    expect(data.push).toHaveBeenCalledWith("/rush?vote=v-1");
  });

  it("clears a due reminder from its tick, without opening it", async () => {
    data.list = { rows: [rows.reminder], reminders: [] };
    render(<Sections />);
    await user.click(
      screen.getByRole("checkbox", {
        name: CHANNELS_HOME_WORDS.doneWith(rows.reminder.title),
      }),
    );
    expect(data.clear).toHaveBeenCalledWith("m-2");
    expect(data.push).not.toHaveBeenCalled();
  });

  it("ticks a task from its box, unless the chapter can't write", async () => {
    data.list = { rows: [rows.task], reminders: [] };
    const drawn = render(<Sections />);
    const box = { name: TASK_VIEW_WORDS.tick(rows.task.title) };
    await user.click(screen.getByRole("checkbox", box));
    expect(data.tick).toHaveBeenCalledWith({ row: rows.task, done: false });
    expect(data.push).not.toHaveBeenCalled();
    drawn.unmount();
    data.held = true;
    render(<Sections />);
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("offers a reminder the message menu's times, to move it later", async () => {
    data.list = { rows: [rows.reminder], reminders: [] };
    render(<Sections />);
    await rightClick(/^Send the venue/);
    screen
      .getByRole("menuitem", { name: CHANNELS_HOME_WORDS.remindLater })
      .focus();
    await user.keyboard("{ArrowRight}");
    await user.keyboard("{Enter}");
    expect(data.remind).toHaveBeenCalledWith("m-2", expect.any(Date));
  });

  it("keeps a reminder whose channel is gone clearable, opening nothing", async () => {
    data.list = { rows: [{ ...rows.reminder, opens: false }], reminders: [] };
    render(<Sections />);
    await press(/^Send the venue/);
    expect(data.push).not.toHaveBeenCalled();
    await rightClick(/^Send the venue/);
    expect(
      screen.queryByRole("menuitem", { name: CHANNELS_HOME_WORDS.openMessage }),
    ).toBeNull();
    await pick(CHANNELS_HOME_WORDS.done);
    expect(data.clear).toHaveBeenCalledWith("m-2");
  });

  it("keeps reminders to come under one line, each with a box that takes it back", async () => {
    data.list = { rows: [], reminders: [rows.reminder] };
    render(<Sections />);
    expect(screen.queryByText(rows.reminder.title)).toBeNull();
    await press(CHANNELS_HOME_WORDS.remindersSet(1));
    await user.click(
      screen.getByRole("checkbox", {
        name: CHANNELS_HOME_WORDS.clearReminderOf(rows.reminder.title),
      }),
    );
    expect(data.clear).toHaveBeenCalledWith("m-2");
  });

  it("keeps the last one a moment once it is ticked, though nothing else waits", () => {
    data.list = null;
    data.ticked = [rows.task];
    render(<Sections />);
    expect(
      screen.getByRole("checkbox", {
        name: TASK_VIEW_WORDS.untick(rows.task.title),
      }),
    ).toBeChecked();
  });

  it("folds with the member's other sections", async () => {
    data.list = { rows: [rows.poll], reminders: [] };
    data.collapsed = new Set(["needs-you"]);
    render(<Sections />);
    expect(screen.queryByText(rows.poll.title)).toBeNull();
    await press(/Needs you/);
    expect(data.fold).toHaveBeenCalledWith({
      sectionKey: "needs-you",
      collapsed: false,
    });
  });
});
