import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CLOSES_AT_CASES,
  closesAtHasPassed,
  formatDueLabel,
} from "@repo/formatting";
import {
  ACTIVITY_GLYPH_NAV,
  activityArchiveGroups,
  activityBadgeIsAsk,
  channelLinkRows,
  activityGroups,
  activityShowAllLabel,
  activityLinkKind,
  activityCardIsOpen,
  activityPollIsOpen,
  activityRowAction,
  activityDetailParts,
  activityReviewQueue,
  activityReviewRows,
  activityToDos,
  activityMinutesMeeting,
  findActivityTaskRow,
  type Activity,
  type ChannelLink,
  type ActivityArchive,
  type ActivityRow,
} from "./activity-rows";
import {
  activityAgenda,
  activityCouldNotLoad,
  activityRunningCount,
} from "./activity-agenda";
import { taskAwaitsReview, type TaskReviewer } from "./task-review";

/**
 * A channel's Links rows from the links Activity's read served for it, each
 * with no Done or Hide, as the channel's own read would serve them.
 */
const channelLinks = (data: Activity, channelId: string, now?: Date) =>
  channelLinkRows(
    data.links
      .filter((link) => link.channel_id === channelId)
      .map((link) => ({ ...link, unread: false, state: null })),
    now,
    data,
  );

/**
 * The shared deadline cases (#5242): `CLOSES_AT_CASES` from `@repo/formatting`
 * also runs through chat-core's `isCardClosed`, so an Activity row agrees with
 * the chat card on every case, and the guard below keeps both helpers calling
 * the shared rule rather than a copy of it.
 */
describe("Activity's poll and card rows share the deadline rule (#5242)", () => {
  it.each(CLOSES_AT_CASES)("%s", (_label, closesAt, now, passed) => {
    const at = new Date(now);
    // The Activity read's closes_at is `string | null`: no undefined.
    const closes_at = closesAt ?? null;
    expect(closesAtHasPassed(closesAt, now)).toBe(passed);
    expect(activityPollIsOpen({ is_closed: false, closes_at }, at)).toBe(
      !passed,
    );
    expect(activityCardIsOpen({ closes_at }, at)).toBe(!passed);
  });
});

describe("the deadline rule has one owner (#5242)", () => {
  const source = readFileSync(join(__dirname, "activity-rows.ts"), "utf8");
  it.each(["activityPollIsOpen", "activityCardIsOpen"])(
    "%s calls closesAtHasPassed, with no comparison of its own",
    (name) => {
      const start = source.indexOf(`export function ${name}(`);
      expect(start, `${name} is declared`).toBeGreaterThanOrEqual(0);
      const body = source.slice(start, source.indexOf("\n}\n", start));
      expect(body).toContain("closesAtHasPassed(");
      expect(body).not.toMatch(/getTime\(\)\s*(<=|<|>=|>)/);
      expect(body).not.toContain("parseInstant(");
    },
  );
});

const task = (overrides: Record<string, unknown> = {}) => ({
  id: "task-1",
  title: "Book the venue",
  due_date: "2099-01-01",
  status: "TODO",
  stored_status: "TODO",
  assignee_id: "me",
  assignee_name: "Me",
  created_by: "officer",
  created_by_name: "Olive",
  point_reward: null,
  completed_at: null,
  confirmed_at: null,
  created_at: "2026-11-01T00:00:00.000Z",
  ...overrides,
});
const poll = (overrides: Record<string, unknown> = {}) => ({
  message_id: "poll-1",
  channel_id: "channel-1",
  channel_name: "general",
  channel_type: "PUBLIC",
  sender_id: "officer",
  question: "Formal venue?",
  option_count: 2,
  closes_at: "2099-01-01T00:00:00.000Z",
  closed_at: null,
  is_closed: false,
  has_voted: false,
  created_at: "2026-11-01T00:00:00.000Z",
  message: {},
  ...overrides,
});
const event = (overrides: Record<string, unknown> = {}) => ({
  id: "event-1",
  name: "Chapter meeting",
  location: "Great Room",
  start_time: "2099-01-01T19:00:00.000Z",
  end_time: "2099-01-01T20:00:00.000Z",
  attendance: "required",
  point_value: 10,
  check_in_opens_minutes: 10,
  check_in_open: false,
  check_in_needs_location: false,
  check_in_needs_code: false,
  checked_in: null,
  ...overrides,
});

const link = (overrides: Record<string, unknown> = {}) => ({
  id: "link-1",
  url: "https://docs.google.com/forms/d/e/abc/viewform",
  host: "docs.google.com",
  title: null,
  message_id: "message-1",
  thread_root_id: null,
  channel_id: "channel-1",
  channel_name: "rush",
  channel_type: "PUBLIC",
  posted_by: "olive",
  posted_by_name: "Olive",
  posted_at: "2026-11-10T15:00:00.000Z",
  ...overrides,
});

/** A link as a channel's own read serves it, with the member's state (#5809). */
const channelLink = (
  overrides: Record<string, unknown> = {},
  state: ChannelLink["state"] = null,
) =>
  ({
    ...link(overrides),
    unread: false,
    snoozed_until: null,
    state,
  }) as ChannelLink;

const card = (overrides: Record<string, unknown> = {}) => ({
  kind: "signup",
  message_id: "card-1",
  channel_id: "channel-1",
  channel_name: "general",
  channel_type: "PUBLIC",
  sender_id: "olive",
  title: "Sober drivers",
  item_count: 4,
  closes_at: null,
  created_at: "2026-11-10T15:00:00.000Z",
  unread: false,
  ...overrides,
});

const activity = (overrides: Partial<Record<string, unknown>> = {}) =>
  ({
    needs_you: {
      tasks: [],
      task_confirmations: [],
      hours_approvals: [],
      polls: [],
    },
    coming_up: [],
    links: [],
    made_by_you: { polls: [], tasks: [], events: [] },
    needs_you_count: 0,
    unavailable: [],
    ...overrides,
  }) as unknown as Activity;

/** A row in one phrase: its kind, its title and what its badge says. */
const say = (row: ActivityRow) =>
  `${row.kind}:${row.title}:${row.badge?.label ?? "-"}`;

const rowsOf = (data: Activity) =>
  Object.fromEntries(
    activityGroups(data).map((group) => [group.id, group.rows.map(say)]),
  );

/** The member's own to-dos, each as it stands alone, in the read's order. */
const todoRows = (data: Activity, now?: Date): ActivityRow[] =>
  activityToDos(data, now).map((todo) => todo.dated);

/**
 * Every row the page draws from a read: the To review card's queue, the
 * member's own to-dos (reminders included), then Running. Links are a
 * channel's own (`channelLinkRows`), not Activity's.
 */
const allRows = (data: Activity, now?: Date): ActivityRow[] => [
  ...activityReviewRows(data, now),
  ...todoRows(data, now),
  ...activityGroups(data, now).flatMap((group) => group.rows),
];

describe("sign-up and form cards (#3926 step 4)", () => {
  const NOW = new Date("2026-11-13T12:00:00.000Z");
  const withCards = (
    cards: Record<string, unknown>[],
    extra: Record<string, unknown> = {},
  ) =>
    activity({
      needs_you: {
        tasks: [],
        task_confirmations: [],
        hours_approvals: [],
        polls: [],
        cards,
      },
      ...extra,
    });

  it("lists each on the To do list with its ask, kind and channel, and a read under its own kind", () => {
    const rows = todoRows(
      withCards([
        card({ message_id: "sheet" }),
        card({
          message_id: "head",
          kind: "headcount",
          title: "Formal",
          item_count: 2,
        }),
        card({
          message_id: "form",
          kind: "form",
          title: "Room picks",
          item_count: 1,
          channel_type: "DM",
        }),
      ]),
      NOW,
    );
    expect(
      rows.map((row) => [row.title, row.detail, row.badge?.label, row.glyph]),
    ).toEqual([
      ["Sober drivers", "Sign-up · 4 slots · #general", "Sign up", "signup"],
      ["Formal", "Headcount · #general", "Answer", "signup"],
      ["Room picks", "Form · 1 question · Direct message", "Fill out", "form"],
    ]);
    expect(rows.map((row) => row.readRef)).toEqual([
      { kind: "signup", item_id: "sheet" },
      { kind: "signup", item_id: "head" },
      { kind: "form", item_id: "form" },
    ]);
    expect(rows.every((row) => activityBadgeIsAsk(row))).toBe(true);
    // Answered on the card in chat: nothing to do on the row itself.
    expect(rows.map((row) => activityRowAction(row))).toEqual([
      null,
      null,
      null,
    ]);
    expect(rows[0]!.faceId).toBe("olive");
  });

  it("says a closing within a day in the warning phrase, and leaves once closed", () => {
    const soon = card({
      message_id: "soon",
      closes_at: "2026-11-13T15:00:00.000Z",
    });
    const later = card({
      message_id: "later",
      closes_at: "2026-11-20T15:00:00.000Z",
    });
    const gone = card({
      message_id: "gone",
      closes_at: "2026-11-13T11:00:00.000Z",
    });
    const rows = todoRows(withCards([soon, later, gone]), NOW);

    expect(rows.map((row) => row.readRef?.item_id)).toEqual(["soon", "later"]);
    expect(rows[0]!.soon).toBe("closes in 3 hours");
    expect(rows[1]!.soon).toBeNull();
  });

  it("reads a cached read from before cards were served as none", () => {
    expect(todoRows(activity(), NOW)).toEqual([]);
  });

  it("names the sign-up and form glyphs", () => {
    expect(ACTIVITY_GLYPH_NAV.signup).toBe("signup");
    expect(ACTIVITY_GLYPH_NAV.form).toBe("form");
  });
});

describe("activityGroups", () => {
  it("carries how far along a poll or event the member made is, and nothing else does (#4792)", () => {
    const data = activity({
      needs_you: {
        tasks: [],
        task_confirmations: [],
        hours_approvals: [],
        polls: [poll({ message_id: "theirs", progress: null })],
      },
      made_by_you: {
        polls: [
          poll({ message_id: "mine", progress: { done: 41, total: 60 } }),
          // A read from before the field has no count.
          poll({ message_id: "old" }),
          // Nobody else can answer: no bar, never "0 of 0".
          poll({ message_id: "alone", progress: { done: 0, total: 0 } }),
        ],
        tasks: [],
        events: [event({ id: "mine", progress: { done: 60, total: 60 } })],
      },
    });
    const made = activityGroups(data).find((g) => g.id === "running")!.rows;
    // Events you made, then polls you posted.
    expect(made.map((row) => row.progress)).toEqual([
      {
        done: 60,
        total: 60,
        label: "60 of 60",
        spoken: "60 of 60 checked in",
      },
      { done: 41, total: 60, label: "41 of 60", spoken: "41 of 60 voted" },
      null,
      null,
    ]);
    expect(todoRows(data).every((row) => row.progress === null)).toBe(true);
  });

  it("takes a poll and its count off the page on the tick it closes", () => {
    const data = activity({
      made_by_you: {
        polls: [
          poll({
            closes_at: "2026-11-10T18:00:00.000Z",
            progress: { done: 3, total: 5 },
          }),
        ],
        tasks: [],
        events: [],
      },
    });
    // It leaves Running, bar and all: it is in the Archive (#5127).
    const made = activityGroups(
      data,
      new Date("2026-11-10T18:00:01.000Z"),
    ).find((g) => g.id === "running")!;
    expect(made.rows).toEqual([]);
  });

  it("draws one group, Running: Reminders are To do's and Links a channel's (#5779)", () => {
    expect(
      activityGroups(activity()).map((group) => [group.id, group.label]),
    ).toEqual([["running", "Running"]]);
  });

  it("lists an event open for check-in with its ask, and leaves out one the member checked in to", () => {
    const data = activity({
      coming_up: [
        event({
          id: "now",
          name: "Now",
          check_in_open: true,
          checked_in: false,
        }),
        event({
          id: "in",
          name: "Already in",
          check_in_open: true,
          checked_in: true,
        }),
        event({ id: "later", name: "Later" }),
      ],
    });

    expect(todoRows(data).map(say)).toEqual([
      "event:Now:Check in",
      "event:Later:Required",
    ]);
  });

  it("says what each row asks of the member", () => {
    const data = activity({
      needs_you: {
        tasks: [
          task({
            title: "Late",
            status: "OVERDUE",
            stored_status: "IN_PROGRESS",
            due_date: "2026-11-01",
          }),
        ],
        task_confirmations: [
          task({
            id: "t2",
            title: "Done by Ada",
            status: "COMPLETED",
            stored_status: "COMPLETED",
          }),
        ],
        hours_approvals: [
          {
            id: "h1",
            user_id: "ada",
            member_name: "Ada",
            date: "2026-11-08",
            duration_minutes: 90,
            description: "Food bank",
            created_at: "2026-11-08T00:00:00.000Z",
          },
        ],
        polls: [poll()],
      },
    });

    // The review queue, then the member's own list.
    expect(allRows(data).map(say)).toEqual([
      "task:Done by Ada:Confirm",
      "hours:Food bank:Approve",
      "task:Late:Overdue",
      "poll:Formal venue?:Vote",
    ]);
  });

  it("gives a finished task no due countdown, and leaves a confirmed one for the Archive (#5127)", () => {
    const done = {
      due_date: "2020-01-01",
      status: "COMPLETED",
      stored_status: "COMPLETED",
      assignee_name: "Ada",
    };
    const [made] = activityGroups(
      activity({
        made_by_you: {
          polls: [],
          tasks: [
            task({ id: "waiting", ...done }),
            task({
              id: "confirmed",
              ...done,
              confirmed_at: "2026-11-02T00:00:00.000Z",
            }),
          ],
          events: [],
        },
      }),
    );

    expect(made?.rows.map((row) => [row.detail, row.badge?.label])).toEqual([
      ["Ada", "Waiting on an officer"],
    ]);
  });

  it("names each section behind Running that could not be read, and only those", () => {
    const groups = activityGroups(
      activity({
        unavailable: [
          "polls",
          "tasks",
          "hours_approvals",
          "made_events",
          "links",
          "reminders",
        ],
      }),
    );

    // Hours waiting on approval are the To review card's to name, reminders
    // the To do list's, and links no longer Activity's.
    expect(groups.map((group) => group.unavailable)).toEqual([
      ["tasks", "made_events", "polls"],
    ]);
  });

  it("lists an event the member made under Running, apart from the same event on their To do list", () => {
    const mine = event({ id: "mine", name: "Formal" });
    const data = activity({
      coming_up: [mine],
      made_by_you: { polls: [], tasks: [], events: [mine] },
    });

    expect(todoRows(data).map(say)).toEqual(["event:Formal:Required"]);
    expect(rowsOf(data)).toEqual({
      running: ["event:Formal:Required"],
    });
    const keys = allRows(data).map((row) => row.key);
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("labels a direct-message poll without its server-made channel name", () => {
    const [row] = todoRows(
      activity({
        needs_you: {
          tasks: [],
          task_confirmations: [],
          hours_approvals: [],
          polls: [
            poll({
              channel_type: "DM",
              channel_name: "dm-a-b",
              closes_at: null,
            }),
          ],
        },
      }),
    );

    expect(row?.detail).toBe("Direct message · no closing time");
  });

  it("keeps one row per place when the same task is both waiting and made by the member", () => {
    const shared = task({
      id: "same",
      status: "COMPLETED",
      stored_status: "COMPLETED",
    });
    const keys = allRows(
      activity({
        needs_you: {
          tasks: [],
          task_confirmations: [shared],
          hours_approvals: [],
          polls: [],
        },
        made_by_you: { polls: [], tasks: [shared], events: [] },
      }),
    ).map((row) => row.key);

    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(2);
  });

  describe("closed polls (#4258)", () => {
    const NOW = new Date("2026-11-11T12:00:00.000Z");
    const data = activity({
      needs_you: {
        tasks: [],
        task_confirmations: [],
        hours_approvals: [],
        polls: [
          // Open at the read; its time ran out before `NOW`.
          poll({
            message_id: "lapsed",
            question: "Lapsed",
            closes_at: "2026-11-11T11:00:00.000Z",
          }),
          poll({
            message_id: "open",
            question: "Open",
            closes_at: "2026-11-11T13:00:00.000Z",
          }),
        ],
      },
      made_by_you: {
        polls: [
          poll({
            message_id: "m-open",
            question: "Still open",
            closes_at: null,
          }),
          poll({
            message_id: "m-by-hand",
            question: "Closed by hand",
            is_closed: true,
            closed_at: "2026-11-10T09:00:00.000Z",
            closes_at: "2026-11-20T00:00:00.000Z",
            created_at: "2026-11-09T00:00:00.000Z",
          }),
          poll({
            message_id: "m-by-time",
            question: "Ran out",
            closes_at: "2026-11-11T10:00:00.000Z",
            created_at: "2026-11-08T00:00:00.000Z",
          }),
        ],
        tasks: [],
        events: [],
      },
      needs_you_count: 2,
    });

    it("lists open polls only: a closed one is in the Archive (#5127)", () => {
      const groups = activityGroups(data, NOW);
      const made = groups.find((group) => group.id === "running");

      expect(todoRows(data, NOW).map((row) => row.title)).toEqual(["Open"]);
      expect(made?.rows.map((row) => row.title)).toEqual(["Still open"]);
    });

    it("reads a poll as open until its closing time and closed from then on", () => {
      const at = { is_closed: false, closes_at: "2026-11-11T12:00:00.000Z" };
      expect(activityPollIsOpen(at, new Date("2026-11-11T11:59:59.000Z"))).toBe(
        true,
      );
      expect(activityPollIsOpen(at, NOW)).toBe(false);
      expect(
        activityPollIsOpen({ is_closed: true, closes_at: null }, NOW),
      ).toBe(false);
      expect(
        activityPollIsOpen({ is_closed: false, closes_at: null }, NOW),
      ).toBe(true);
    });
  });

  it("lists a channel's sign-up links, said by what they are, who posted them and where", () => {
    const data = activity({
      links: [
        link(),
        link({
          id: "link-2",
          url: "https://calendly.com/olive/rush",
          host: "calendly.com",
          posted_by: null,
          posted_by_name: "",
          channel_type: "DM",
          channel_name: "dm-a-b",
        }),
      ],
    });
    const rows = channelLinks(data, "channel-1");

    expect(rows.map((row) => row.title)).toEqual(["Google Form", "Calendly"]);
    expect(rows[0]!.detail).toMatch(/^Olive · #rush · /);
    // No poster name for an imported author, and no server-made DM name.
    expect(rows[1]!.detail).toMatch(/^Direct message · /);
    expect(rows.every((row) => row.badge === null)).toBe(true);
  });

  it("titles a link by its page's name, with its kind leading the detail (#4187)", () => {
    const data = activity({
      links: [
        link({ title: "5K volunteer shifts" }),
        link({
          id: "link-2",
          url: "https://docs.google.com/spreadsheets/d/abc/edit",
          title: "  ",
        }),
      ],
    });
    const rows = channelLinks(data, "channel-1");

    expect(rows[0]!.title).toBe("5K volunteer shifts");
    expect(rows[0]!.detail).toMatch(/^Google Form · Olive · #rush · /);
    // A blank name is no name: the row keeps its kind, and the detail doesn't repeat it.
    expect(rows[1]!.title).toBe("Google Sheet");
    expect(rows[1]!.detail).toMatch(/^Olive · #rush · /);
  });

  it("marks the member's Done and Hidden links, and takes the dot from Activity's read (#5809)", () => {
    const data = activity({ links: [link({ id: "open", unread: true })] });
    const rows = channelLinkRows(
      [
        channelLink({ id: "open" }, null),
        channelLink({ id: "done" }, "done"),
        channelLink({ id: "hidden" }, "hidden"),
      ],
      undefined,
      data,
    );

    expect(
      rows.map((row) => [row.key, row.detail.split(" · ")[0], row.unread]),
    ).toEqual([
      ["link:open", "Olive", true],
      ["link:done", "Done", false],
      ["link:hidden", "Hidden", false],
    ]);
    // Without Activity's read in hand, no row is dotted.
    expect(
      channelLinkRows([channelLink({ id: "open", unread: true })]).map(
        (row) => row.unread,
      ),
    ).toEqual([false]);
  });

  it("lists only the links posted in the channel asked for (#5779)", () => {
    const data = activity({
      links: [
        link({ id: "rush-1" }),
        link({
          id: "general-1",
          channel_id: "channel-2",
          channel_name: "general",
        }),
        link({ id: "rush-2", url: "https://calendly.com/olive/rush" }),
      ],
    });

    expect(channelLinks(data, "channel-1").map((row) => row.key)).toEqual([
      "link:rush-1",
      "link:rush-2",
    ]);
    expect(channelLinks(data, "channel-2").map((row) => row.key)).toEqual([
      "link:general-1",
    ]);
    expect(channelLinks(data, "channel-3")).toEqual([]);
  });

  it("keeps links off Activity's own lists, and a failed links read off Running (#5779)", () => {
    const data = activity({
      links: [link()],
      needs_you: {
        tasks: [task()],
        task_confirmations: [],
        hours_approvals: [],
        polls: [],
      },
      unavailable: ["links"],
    });

    expect(rowsOf(data)).toEqual({ running: [] });
    expect(allRows(data).map((row) => row.kind)).not.toContain("link");
    expect(activityGroups(data)[0]!.unavailable).toEqual([]);
    // The channel still has the links the read served.
    expect(channelLinks(data, "channel-1").map(say)).toEqual([
      "link:Google Form:-",
    ]);
  });
});

describe("Running by kind (#4173, #5779)", () => {
  // Wednesday 11 November 2026, midday local time.
  const NOW = new Date(2026, 10, 11, 12, 0, 0);
  const partsOf = (data: Activity) =>
    Object.fromEntries(
      activityGroups(data, NOW).map((group) => [
        group.id,
        group.parts.map((part) => ({
          label: part.label,
          titles: part.rows.map((row) => row.title),
          limit: part.limit,
        })),
      ]),
    );

  it("splits Running by kind, a few rows each, and leaves out an empty kind", () => {
    const data = activity({
      made_by_you: {
        polls: [poll({ question: "Shirt color" })],
        events: [],
        tasks: [1, 2, 3, 4].map((n) =>
          task({ id: `t${n}`, title: `Task ${n}` }),
        ),
      },
    });
    expect(partsOf(data)["running"]).toEqual([
      {
        label: "Tasks you assigned",
        titles: ["Task 1", "Task 2", "Task 3", "Task 4"],
        limit: 3,
      },
      { label: "Polls you posted", titles: ["Shirt color"], limit: 3 },
    ]);
  });

  it("leaves a task the member gave themselves to To do, even while it is snoozed out of To do (#5779)", () => {
    const self = task({ id: "self", title: "Book the hall", created_by: "me" });
    const other = task({
      id: "t2",
      title: "Sweep",
      created_by: "me",
      assignee_id: "sam",
    });
    // Snoozed: the awake read To do lists from has dropped it.
    const data = activity({
      made_by_you: { polls: [], events: [], tasks: [self, other] },
    });
    const [running] = activityGroups(data, NOW);
    expect(running!.rows.map((row) => row.title)).toEqual(["Sweep"]);
    const items = activity({
      made_by_you: {
        polls: [],
        events: [],
        tasks: [],
        task_items: [
          { kind: "task", task: self },
          { kind: "task", task: other },
        ],
      },
    });
    expect(activityGroups(items, NOW)[0]!.rows.map((row) => row.title)).toEqual(
      ["Sweep"],
    );
  });

  it("judges a date-only task's Overdue by the member's own day, not the server's (#5774)", () => {
    // The server's UTC day has rolled over; the member's evening hasn't.
    const evening = new Date(2026, 10, 20, 21, 0, 0);
    const dueToday = task({
      id: "today",
      title: "Pay dues",
      due_date: "2026-11-20",
      status: "OVERDUE",
      stored_status: "TODO",
    });
    const data = activity({
      needs_you: {
        tasks: [dueToday],
        task_confirmations: [],
        hours_approvals: [],
        polls: [],
      },
    });
    const [todo] = activityToDos(data, evening);
    expect(todo!.overdue).toBe(false);
    expect(todo!.dated.badge?.label).not.toBe("Overdue");
    const late = activityToDos(data, new Date(2026, 10, 21, 9, 0, 0));
    expect(late[0]!.overdue).toBe(true);
  });

  it("puts the tasks the member assigned first, then the events they made, then their polls", () => {
    const data = activity({
      made_by_you: {
        polls: [poll({ question: "Shirt color" })],
        events: [event({ id: "formal", name: "Formal" })],
        tasks: [task({ id: "t1", title: "Sweep" })],
      },
    });
    const [running] = activityGroups(data, NOW);
    expect(running!.parts.map((part) => [part.id, part.label])).toEqual([
      ["tasks", "Tasks you assigned"],
      ["events", "Events you made"],
      ["polls", "Polls you posted"],
    ]);
    expect(running!.rows.map((row) => row.title)).toEqual([
      "Sweep",
      "Formal",
      "Shirt color",
    ]);
  });

  it("gives each row its kind's glyph, and an event a date block whose detail leaves the day to the block", () => {
    const data = activity({
      needs_you: {
        tasks: [task()],
        task_confirmations: [task({ id: "c" })],
        hours_approvals: [],
        polls: [],
      },
      coming_up: [event({ start_time: "2026-11-12T17:00:00" })],
    });
    const [coming, mine] = todoRows(data, NOW);
    const [waiting] = activityReviewRows(data, NOW);
    expect([mine!.glyph, waiting!.glyph]).toEqual(["task", "confirm"]);
    expect(coming!.glyph).toBe("event");
    expect(coming!.dateBlock).toEqual({ month: "NOV", day: "12" });
    // The block is decoration: the detail says the day in words.
    expect(coming!.detail).toMatch(/^Tomorrow · .* · Great Room$/);
    expect([mine!.dateBlock, waiting!.dateBlock]).toEqual([null, null]);
  });

  it("draws an all-day event by its day, never its stored midnight (#6098)", () => {
    const data = activity({
      coming_up: [
        event({
          // The saver's midnight in another zone.
          start_time: "2026-11-12T05:00:00.000Z",
          end_time: "2026-11-13T05:00:00.000Z",
          timing: "all_day",
          start_date: "2026-11-12",
          end_date: "2026-11-12",
          is_tentative: true,
          calendar_only: true,
          attendance: "optional",
        }),
      ],
    });
    const [todo] = activityToDos(data, NOW);
    expect(todo!.dated.dateBlock).toEqual({ month: "NOV", day: "12" });
    expect(todo!.dated.detail).toBe("Tomorrow · All day · Great Room");
    expect(todo!.timed.detail).toBe("All day · Great Room");
    expect(todo!.dated.badge).toEqual({
      label: "Tentative",
      variant: "outline",
    });
    expect(todo!.at?.getHours()).toBe(0);
    expect(todo!.now).toBe(false);
  });

  it("says Tentative in the line when Required takes the badge (#6098)", () => {
    const data = activity({
      coming_up: [
        event({ start_time: "2026-11-12T17:00:00", is_tentative: true }),
      ],
    });
    const [todo] = activityToDos(data, NOW);
    expect(todo!.dated.badge?.label).toBe("Required");
    expect(todo!.dated.detail).toMatch(/· Great Room · Tentative$/);
  });

  it("calls a warning badge an ask, and nothing else", () => {
    expect(
      activityBadgeIsAsk({ badge: { label: "Vote", variant: "warning" } }),
    ).toBe(true);
    expect(
      activityBadgeIsAsk({
        badge: { label: "Overdue", variant: "destructive" },
      }),
    ).toBe(false);
    expect(activityBadgeIsAsk({ badge: null })).toBe(false);
  });
});

describe("activityLinkKind", () => {
  // The kind label follows the shared matcher on every fixture, falling back
  // to the bare host when it names none (#4215).
  const { fixtures } = JSON.parse(
    readFileSync(
      join(__dirname, "../../validation/sign-up-link-fixtures.json"),
      "utf8",
    ),
  ) as { fixtures: { url: string; kind: string | null }[] };
  it.each(fixtures.map((f) => [f.url, f.kind] as const))(
    "labels %s as the shared matcher does (%s)",
    (url, kind) => {
      const host = new URL(url).hostname;
      expect(activityLinkKind({ host, url })).toBe(kind ?? host);
    },
  );

  it.each([
    [
      "docs.google.com",
      "https://docs.google.com/forms/d/e/x/viewform",
      "Google Form",
    ],
    [
      "docs.google.com",
      "https://docs.google.com/a/school.edu/forms/d/x",
      "Google Form",
    ],
    [
      "docs.google.com",
      "https://docs.google.com/spreadsheets/d/x",
      "Google Sheet",
    ],
    ["docs.google.com", "https://docs.google.com/document/d/x", "Google Doc"],
    [
      "docs.google.com",
      "https://docs.google.com/presentation/d/x",
      "docs.google.com",
    ],
    ["forms.gle", "https://forms.gle/abc", "Google Form"],
    ["forms.office.com", "https://forms.office.com/r/abc", "Microsoft Form"],
    [
      "forms.cloud.microsoft",
      "https://forms.cloud.microsoft/r/abc",
      "Microsoft Form",
    ],
    ["chapter.typeform.com", "https://chapter.typeform.com/to/abc", "Typeform"],
    ["signupgenius.com", "https://signupgenius.com/go/abc", "SignUpGenius"],
    ["calendly.com", "https://calendly.com/olive", "Calendly"],
    ["example.org", "https://example.org/x", "example.org"],
  ])("names %s (%s) as %s", (host, url, expected) => {
    expect(activityLinkKind({ host, url })).toBe(expected);
  });
});

describe("ACTIVITY_GLYPH_NAV", () => {
  it("names a shape for every kind", () => {
    // That each name is a real glyph is each UI tree's to hold: both legacy
    // apps index `NAV_GLYPHS` with this map, so a name their set lacks fails
    // their type check. This package imports no glyph set (#6515).
    for (const name of Object.values(ACTIVITY_GLYPH_NAV)) {
      expect(name).toMatch(/^[a-z][A-Za-z]*$/);
    }
    // A task and a confirmation read apart at a glance.
    expect(ACTIVITY_GLYPH_NAV.confirm).not.toBe(ACTIVITY_GLYPH_NAV.task);
  });
});

describe("activityRowAction (#4402)", () => {
  it("puts the one-press asks on the row, and never Vote or a status", () => {
    const data = activity({
      needs_you: {
        tasks: [task({ id: "mine", title: "Mine" })],
        task_confirmations: [
          task({ id: "done", title: "Done", status: "COMPLETED" }),
          // Proof to look at first: it opens rather than confirming (#4635).
          task({
            id: "proof",
            title: "Proof",
            status: "COMPLETED",
            proof_kind: "photo",
          }),
        ],
        hours_approvals: [
          {
            id: "h1",
            user_id: "u2",
            member_name: "Sam",
            date: "2026-11-10",
            duration_minutes: 60,
            description: "Food bank",
            created_at: "2026-11-10T00:00:00.000Z",
          },
        ],
        polls: [poll()],
      },
      coming_up: [
        event({
          id: "open",
          name: "Open",
          check_in_open: true,
          checked_in: false,
        }),
        event({
          id: "zoned",
          name: "Zoned",
          check_in_open: true,
          checked_in: false,
          check_in_needs_location: true,
        }),
        event({ id: "later", name: "Later" }),
      ],
    });
    const rows = allRows(data, new Date("2026-11-12T00:00:00.000Z"));
    const actions = Object.fromEntries(
      rows.map((row) => [row.title, activityRowAction(row)]),
    );
    expect(actions).toEqual({
      Open: "check-in",
      // A zone needs a location the web can't give (#4427): it opens.
      Zoned: null,
      Mine: null,
      Done: "confirm",
      Proof: null,
      "Food bank": "approve",
      "Formal venue?": null,
      Later: null,
    });
    // The phone can supply one, so the zoned event checks in from its row.
    const zoned = rows.find((row) => row.title === "Zoned")!;
    expect(activityRowAction(zoned, { canSupplyLocation: true })).toBe(
      "check-in",
    );
  });

  it("leaves Check in off web's row while the officer's code is required (#4808)", () => {
    const data = activity({
      coming_up: [
        event({
          check_in_open: true,
          checked_in: false,
          check_in_needs_code: true,
        }),
      ],
    });
    const row = allRows(data, new Date("2026-11-12T00:00:00.000Z")).find(
      (each) => each.kind === "event",
    )!;
    expect(activityRowAction(row)).toBeNull();
    // The phone scans, and asks for the code if the press is refused.
    expect(
      activityRowAction(row, { canSupplyLocation: true, canScan: true }),
    ).toBe("check-in");
  });

  it("offers Check in when a read doesn't say whether the code is required", () => {
    const data = activity({
      coming_up: [
        event({
          check_in_open: true,
          checked_in: false,
          check_in_needs_code: undefined,
        }),
      ],
    });
    const row = allRows(data, new Date("2026-11-12T00:00:00.000Z")).find(
      (each) => each.kind === "event",
    )!;
    expect(activityRowAction(row)).toBe("check-in");
  });

  it("treats an event from a read that doesn't say as needing a location", () => {
    const data = activity({
      coming_up: [
        event({
          check_in_open: true,
          checked_in: false,
          check_in_needs_location: undefined,
        }),
      ],
    });
    const row = allRows(data, new Date("2026-11-12T00:00:00.000Z")).find(
      (each) => each.kind === "event",
    )!;
    expect(activityRowAction(row)).toBeNull();
    expect(activityRowAction(row, { canSupplyLocation: true })).toBe(
      "check-in",
    );
  });
});

describe("faces and closing soon (#4402, item 4)", () => {
  const NOW = new Date("2026-11-11T12:00:00.000Z");
  const IN = (minutes: number) =>
    new Date(NOW.getTime() + minutes * 60_000).toISOString();
  const rows = (data: Activity): ActivityRow[] => allRows(data, NOW);
  const needsYou = (
    needs: Partial<Record<string, unknown[]>>,
    rest: Record<string, unknown> = {},
  ) =>
    activity({
      needs_you: {
        tasks: [],
        task_confirmations: [],
        hours_approvals: [],
        polls: [],
        ...needs,
      },
      ...rest,
    });

  it("leads each row with whoever it is from, never the member themselves", () => {
    const data = needsYou(
      {
        tasks: [
          task({ id: "from-olive" }),
          task({ id: "own", title: "Own", created_by: "me" }),
        ],
        task_confirmations: [
          task({
            id: "done",
            title: "Done",
            assignee_id: "pledge",
            assignee_name: "Pat",
            created_by: "me",
            status: "COMPLETED",
            stored_status: "COMPLETED",
            completed_at: "2026-11-10T00:00:00.000Z",
          }),
        ],
        hours_approvals: [
          {
            id: "hours-1",
            user_id: "sam",
            member_name: "Sam",
            date: "2026-11-10",
            duration_minutes: 90,
            description: "Food bank",
            created_at: "2026-11-10T00:00:00.000Z",
          },
        ],
        polls: [poll()],
      },
      {
        links: [link()],
        coming_up: [event()],
        made_by_you: {
          polls: [poll({ message_id: "mine", question: "Mine?" })],
          tasks: [task({ id: "assigned", title: "Assigned" })],
          events: [],
        },
      },
    );
    expect(
      Object.fromEntries(
        [...rows(data), ...channelLinks(data, "channel-1", NOW)].map((row) => [
          row.key,
          row.faceId,
        ]),
      ),
    ).toEqual({
      "needs:task:from-olive": "officer",
      "needs:task:own": null,
      "needs-confirm:task:done": "pledge",
      "needs:hours:hours-1": "sam",
      "needs:poll:poll-1": "officer",
      "coming:event:event-1": null,
      "made:task:assigned": null,
      "made:poll:mine": null,
      "link:link-1": "olive",
    });
  });

  it("says a poll closing within a day relatively, as the detail's last segment", () => {
    const [row] = rows(needsYou({ polls: [poll({ closes_at: IN(150) })] }));
    expect(row!.soon).toBe("closes in 2 hours");
    expect(row!.detail).toBe("#general · closes in 2 hours");
    expect(activityDetailParts(row!)).toEqual({
      lead: "#general",
      soon: "closes in 2 hours",
    });
  });

  it("counts minutes in the last hour, and never says 0", () => {
    const soonOf = (minutes: number) =>
      rows(needsYou({ polls: [poll({ closes_at: IN(minutes) })] }))[0]!.soon;
    expect(soonOf(40)).toBe("closes in 40 minutes");
    expect(soonOf(0.5)).toBe("closes in 1 minute");
    expect(soonOf(61)).toBe("closes in 1 hour");
  });

  it("leaves a poll further out, closed, or with no closing time as it was", () => {
    const soonOf = (overrides: Record<string, unknown>) =>
      rows(needsYou({ polls: [poll(overrides)] }))[0]!.soon;
    expect(soonOf({ closes_at: IN(24 * 60) })).toBeNull();
    expect(soonOf({ closes_at: null })).toBeNull();
    // Closed by hand with time still on the clock: in the Archive, it
    // says no countdown.
    const archived = activityArchiveGroups(
      {
        events: [],
        tasks: [],
        polls: [poll({ is_closed: true, closes_at: IN(30) })],
        unavailable: [],
      } as unknown as ActivityArchive,
      null,
      NOW,
    ).flatMap((group) => group.rows);
    expect(archived).toHaveLength(1);
    expect(archived[0]!.soon).toBeNull();
    expect(archived[0]!.detail).toBe("#general");
  });

  it("says a timed task due within a day relatively; a bare date and overdue as before", () => {
    const [timed, bare, overdue] = rows(
      needsYou({
        tasks: [
          task({ id: "a", title: "A", due_at: IN(90), due_date: "2026-11-11" }),
          task({ id: "b", title: "B", due_at: null, due_date: "2026-11-11" }),
          task({
            id: "c",
            title: "C",
            status: "OVERDUE",
            due_at: IN(-90),
            due_date: "2026-11-11",
          }),
        ],
      }),
    );
    expect(timed!.soon).toBe("Due in 1 hour");
    expect(timed!.detail).toBe("from Olive · Due in 1 hour");
    expect(bare!.soon).toBeNull();
    expect(overdue!.soon).toBeNull();
    expect(overdue!.detail).toBe("from Olive · Overdue by 1 hour");
  });

  it("gives a finished task waiting on a confirm no countdown, whatever its due time", () => {
    const [row] = rows(
      needsYou({
        task_confirmations: [
          task({
            id: "done",
            assignee_id: "pledge",
            assignee_name: "Pat",
            status: "COMPLETED",
            stored_status: "COMPLETED",
            completed_at: "2026-11-11T11:00:00.000Z",
            due_at: IN(120),
          }),
        ],
      }),
    );
    expect(row!.soon).toBeNull();
    expect(row!.detail).toBe("Pat");
  });

  it("keeps the whole detail when nothing is closing soon", () => {
    expect(activityDetailParts({ detail: "a · b", soon: null })).toEqual({
      lead: "a · b",
      soon: null,
    });
    expect(
      activityDetailParts({ detail: "Due in 3 hours", soon: "Due in 3 hours" }),
    ).toEqual({ lead: "", soon: "Due in 3 hours" });
  });
});

describe("review steps (#4693)", () => {
  const waiting = (id: string, title: string) =>
    task({
      id,
      title,
      assignee_id: `member-${id}`,
      status: "COMPLETED",
      stored_status: "COMPLETED",
      point_reward: 10,
    });
  const data = activity({
    needs_you: {
      tasks: [task({ id: "mine", title: "My own task" })],
      task_confirmations: [
        waiting("t1", "Clean his room"),
        waiting("t2", "Kitchen trash"),
      ],
      hours_approvals: [],
      polls: [],
    },
  });

  it("queues the tasks waiting on a sign-off, in the list's order", () => {
    expect(activityReviewQueue(data).map((row) => row.key)).toEqual([
      "needs-confirm:task:t1",
      "needs-confirm:task:t2",
    ]);
  });

  it("finds a task's row for its review push, and nothing for one gone", () => {
    expect(findActivityTaskRow(data, "t2")?.key).toBe("needs-confirm:task:t2");
    expect(findActivityTaskRow(data, "gone")).toBeNull();
  });

  it("finds a task on the member's own list or among those they assigned, the review first", () => {
    const shared = waiting("both", "Assigned and waiting");
    const feed = activity({
      needs_you: {
        tasks: [task({ id: "mine", title: "My own task" })],
        task_confirmations: [shared],
        hours_approvals: [],
        polls: [],
      },
      made_by_you: {
        polls: [],
        tasks: [shared, task({ id: "out", title: "Assigned" })],
        events: [],
      },
    });
    expect(findActivityTaskRow(feed, "mine")?.key).toBe("needs:task:mine");
    expect(findActivityTaskRow(feed, "out")?.key).toBe("made:task:out");
    expect(findActivityTaskRow(feed, "both")?.key).toBe(
      "needs-confirm:task:both",
    );
  });
});

describe("reminders (#4957)", () => {
  const NOW = new Date("2026-11-14T12:00:00.000Z");
  const reminder = (overrides: Record<string, unknown> = {}) => ({
    id: "rem-1",
    message_id: "msg-1",
    thread_root_id: null,
    channel_id: "ch-1",
    channel_name: "general",
    channel_type: "PUBLIC",
    author_name: "Alex",
    preview: "dues are due Friday",
    message_created_at: "2026-11-13T12:00:00.000Z",
    message_available: true,
    remind_at: "2026-11-14T12:20:00.000Z",
    fired_at: null,
    due: false,
    ...overrides,
  });

  it("lists the member's reminders, a due one badged Due", () => {
    const data = activity({
      reminders: [
        reminder({
          id: "due",
          remind_at: "2026-11-14T11:00:00.000Z",
          fired_at: "2026-11-14T11:00:00.000Z",
          due: true,
        }),
        reminder({ id: "waiting", preview: "bring the banner" }),
      ],
    });
    // On the To do list since #5779, no longer a group of their own.
    const rows = todoRows(data, NOW);
    expect(rows.map(say)).toEqual([
      "reminder:dues are due Friday:Due",
      "reminder:bring the banner:-",
    ]);
    expect(rows[0]!.detail).toMatch(/^Alex · #general · Reminded /);
    expect(rows[1]!.detail).toMatch(/^Alex · #general · Remind me /);
    expect(rows[0]!.readRef).toBeNull();
    expect(rows[0]!.unread).toBe(false);
    expect(activityGroups(data, NOW)[0]!.rows).toEqual([]);
  });

  it("names no channel for a reminder the member can no longer open", () => {
    const data = activity({
      reminders: [
        reminder({
          message_available: false,
          channel_name: null,
          channel_type: null,
          author_name: "",
        }),
      ],
    });
    const [row] = todoRows(data, NOW);
    expect(row!.detail).toMatch(/^Remind me /);
  });

  it("reads an API from before reminders as none", () => {
    expect(todoRows(activity(), NOW)).toEqual([]);
  });
});

describe("minutes (#5949)", () => {
  const NOW = new Date("2026-11-24T12:00:00");
  const minutes = (overrides: Record<string, unknown> = {}) => ({
    minutes: {
      to_write: [],
      drafts: [],
      taking_notes: [],
      ...overrides,
    },
  });
  const toWrite = (id: string, start: string) => ({
    event_id: id,
    name: id === "exec" ? "Exec meeting" : "Chapter meeting",
    start_time: start,
    end_time: start,
  });
  const draft = (overrides: Record<string, unknown> = {}) => ({
    meeting_id: "mtg-1",
    event_id: "event-1",
    name: "Exec meeting",
    event_start_time: "2026-11-20T19:00:00",
    started: true,
    recording_by: null,
    recording_by_name: null,
    ...overrides,
  });
  const notes = (overrides: Record<string, unknown> = {}) => ({
    meeting_id: "mtg-2",
    event_id: "event-2",
    name: "Recruitment Committee",
    event_start_time: "2026-11-23T19:00:00",
    author_name: "Olive Officer",
    joined: false,
    added: true,
    ...overrides,
  });

  it("lists meetings to write, then the member's drafts, then their notes, after their own things", () => {
    const data = activity({
      reminders: [],
      ...minutes({
        to_write: [
          toWrite("chapter", "2026-11-23T19:00:00"),
          toWrite("exec", "2026-11-18T19:00:00"),
        ],
        drafts: [
          draft(),
          draft({ meeting_id: "untouched", started: false }),
          draft({
            meeting_id: "recording",
            recording_by: "olive",
            recording_by_name: "Olive Officer",
          }),
          draft({ meeting_id: "unlinked", event_id: null, name: "Minutes" }),
        ],
        taking_notes: [notes(), notes({ meeting_id: "mtg-3", joined: true })],
      }),
    });

    const rows = todoRows(data, NOW);

    expect(rows.map(say)).toEqual([
      "minutes-to-write:Chapter meeting:Write minutes",
      "minutes-to-write:Exec meeting:Write minutes",
      "minutes-draft:Exec meeting:Drafting",
      "minutes-draft:Exec meeting:Not started",
      "minutes-draft:Exec meeting:Olive Officer is recording",
      "minutes-draft:Minutes:Drafting",
      "minutes-notes:Recruitment Committee:Take notes",
      "minutes-notes:Recruitment Committee:Taking notes",
    ]);
    // The day the meeting met, in words, as the Events lists say it.
    expect(rows[0]!.detail).toBe("Yesterday");
    expect(rows[1]!.detail).toBe("November 18");
    expect(rows[5]!.detail).toBe("No meeting · November 20");
    expect(rows[6]!.detail).toBe("Yesterday · Minutes by Olive Officer");
    // Write minutes and Take notes ask; a draft's state never does.
    expect(rows.map((row) => activityBadgeIsAsk(row))).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
      true,
      false,
    ]);
    expect(rows[4]!.badge?.variant).toBe("destructive");
    // No dot and no Snooze: nothing to name them by.
    for (const row of rows) {
      expect(row.readRef).toBeNull();
      expect(row.unread).toBe(false);
      expect(row.glyph).toBe("minutes");
      expect(activityRowAction(row)).toBeNull();
    }
  });

  it("files them in a Minutes run of their own, after the days and before No deadline", () => {
    const data = activity({
      needs_you: {
        tasks: [
          task({ id: "today", due_date: "2026-11-24" }),
          task({ id: "anytime", title: "Whenever", due_date: null }),
        ],
        task_confirmations: [],
        hours_approvals: [],
        polls: [],
      },
      ...minutes({
        to_write: [
          toWrite("a", "2026-11-23T19:00:00"),
          toWrite("b", "2026-11-22T19:00:00"),
          toWrite("c", "2026-11-21T19:00:00"),
          toWrite("d", "2026-11-20T19:00:00"),
        ],
      }),
    });

    const agenda = activityAgenda(data, "all", NOW);

    expect(agenda.days.map((day) => [day.id, day.label, day.limit])).toEqual([
      ["day:0", "Today", 3],
      ["minutes", "Minutes", 3],
      ["anytime", "No deadline", null],
    ]);
    expect(agenda.days[1]!.rows.map((row) => row.key)).toEqual([
      "minutes:write:a",
      "minutes:write:b",
      "minutes:write:c",
      "minutes:write:d",
    ]);
    // Narrowed to a kind, the minutes step out, as reminders do.
    expect(
      activityAgenda(data, "tasks", NOW).days.map((day) => day.id),
    ).toEqual(["day:0", "anytime"]);
  });

  it("names a failed minutes read under To do", () => {
    const agenda = activityAgenda(
      activity({ unavailable: ["minutes"] }),
      "all",
      NOW,
    );
    expect(agenda.unavailable).toEqual(["minutes"]);
    expect(activityCouldNotLoad(agenda.unavailable)).toBe(
      "Couldn't load minutes.",
    );
  });

  it("reads an API from before minutes as none", () => {
    expect(todoRows(activity(), NOW)).toEqual([]);
  });

  it("gives the meeting a Write minutes row starts on", () => {
    const [row] = todoRows(
      activity(minutes({ to_write: [toWrite("exec", "2026-11-18T19:00:00")] })),
      NOW,
    );
    expect(row!.kind).toBe("minutes-to-write");
    if (row!.kind !== "minutes-to-write") return;
    expect(activityMinutesMeeting(row!)).toEqual({
      id: "exec",
      name: "Exec meeting",
      start_time: "2026-11-18T19:00:00",
      end_time: "2026-11-18T19:00:00",
    });
  });
});

describe("activityArchiveGroups (#5127)", () => {
  const NOW = new Date("2026-11-16T18:00:00.000Z");
  const archive = (
    overrides: Partial<Record<keyof ActivityArchive, unknown>> = {},
  ) =>
    ({
      events: [],
      tasks: [],
      polls: [],
      unavailable: [],
      ...overrides,
    }) as unknown as ActivityArchive;

  it("draws Events, Tasks, then Polls, leaving out an empty one", () => {
    const groups = activityArchiveGroups(
      archive({
        events: [event({ start_time: "2026-11-14T19:00:00.000Z" })],
        polls: [poll({ is_closed: true })],
      }),
      "me",
      NOW,
    );
    expect(groups.map((group) => group.label)).toEqual(["Events", "Polls"]);
    expect(activityArchiveGroups(archive(), "me", NOW)).toEqual([]);
  });

  it("says Checked in on an event the member checked in to, and asks nothing of one they didn't", () => {
    const [group] = activityArchiveGroups(
      archive({
        events: [
          event({ id: "went", checked_in: true }),
          event({ id: "missed", checked_in: false }),
        ],
      }),
      "me",
      NOW,
    );
    expect(group!.rows.map((row) => row.badge?.label ?? null)).toEqual([
      "Checked in",
      null,
    ]);
  });

  it("names a task's state, and who it was for when the member assigned it", () => {
    const [group] = activityArchiveGroups(
      archive({
        tasks: [
          task({
            id: "mine",
            status: "COMPLETED",
            stored_status: "COMPLETED",
            point_reward: 5,
            completed_at: "2026-11-15T00:00:00.000Z",
          }),
          task({
            id: "assigned",
            assignee_id: "sam",
            assignee_name: "Sam",
            created_by: "me",
            status: "COMPLETED",
            stored_status: "COMPLETED",
            point_reward: 5,
            completed_at: "2026-11-14T00:00:00.000Z",
            confirmed_at: "2026-11-14T01:00:00.000Z",
          }),
        ],
      }),
      "me",
      NOW,
    );
    expect(
      group!.rows.map((row) => [row.title, row.detail, row.badge?.label]),
    ).toEqual([
      ["Book the venue", "from Olive", "Waiting on an officer"],
      ["Book the venue", "Sam", "Confirmed"],
    ]);
    expect(group!.rows.every((row) => row.key.startsWith("archive:"))).toBe(
      true,
    );
  });

  it("marks a poll Closed, with the member's own leading with its glyph", () => {
    const [group] = activityArchiveGroups(
      archive({
        polls: [
          poll({ message_id: "theirs", is_closed: true, has_voted: true }),
          poll({ message_id: "mine", sender_id: "me", is_closed: true }),
        ],
      }),
      "me",
      NOW,
    );
    expect(
      group!.rows.map((row) => [row.badge?.label, row.faceId, row.progress]),
    ).toEqual([
      ["Closed", "officer", null],
      ["Closed", null, null],
    ]);
  });

  it("keeps a section that couldn't load, to say so", () => {
    expect(
      activityArchiveGroups(archive({ unavailable: ["tasks"] }), "me", NOW),
    ).toEqual([{ id: "tasks", label: "Tasks", rows: [], unavailable: true }]);
  });
});

describe("Tasks you assigned from task_items (#5492 step 5b)", () => {
  // Noon local, 2026-11-18 (a Wednesday): due dates read the same in every zone.
  const now = new Date(2026, 10, 18, 12);
  const group = (overrides: Record<string, unknown> = {}) => ({
    id: "group-1",
    audience: "everyone",
    target_id: null,
    target_name: null,
    total: 30,
    done: 12,
    confirmed: 4,
    task_id: "copy-7",
    title: "Clean the house",
    description: null,
    due_date: "2026-11-20",
    due_at: null,
    point_reward: 5,
    proof_kind: "none",
    overdue: false,
    preview_assignee_ids: ["u1", "u2", "u3", "u4", "u5"],
    created_at: "2026-11-17T00:00:00.000Z",
    ...overrides,
  });
  /** Thirty copies of one task in `tasks`, as Paul's screenshot had them. */
  const copies = Array.from({ length: 30 }, (_, index) =>
    task({
      id: `copy-${index}`,
      title: "Clean the house",
      assignee_id: `u${index}`,
      assignee_name: `Member ${index}`,
    }),
  );
  const read = (items: unknown[] | undefined) =>
    activity({
      made_by_you: {
        polls: [],
        tasks: [...copies, task({ id: "solo", title: "Book the venue" })],
        events: [],
        ...(items === undefined ? {} : { task_items: items }),
      },
    });
  /** Without `task_items`: a read from an API before the field. */
  const withoutItems = (data: Activity): Activity => {
    const older: Partial<Activity["made_by_you"]> = { ...data.made_by_you };
    delete older.task_items;
    return { ...data, made_by_you: older as Activity["made_by_you"] };
  };
  const madeTasks = (data: Activity) =>
    activityGroups(data, now)
      .find((g) => g.id === "running")!
      .parts.find((part) => part.id === "tasks")!.rows;

  it("counts what the read says it holds past the 25 it served (#6253)", () => {
    const items = Array.from({ length: 25 }, (_, index) => ({
      kind: "task",
      task: task({ id: `t${index}`, assignee_id: `u${index}` }),
    }));
    const data = read(items);
    data.made_by_you.task_items_total = 31;
    const running = activityGroups(data, now).find((g) => g.id === "running")!;
    const tasks = running.parts.find((part) => part.id === "tasks")!;

    expect(tasks.rows).toHaveLength(25);
    expect(tasks.count).toBe(31);
    expect(running.count).toBe(31);
    expect(activityRunningCount(null, running)).toBe("31");
    // The control offers what the page has, never "all" of 31.
    expect(activityShowAllLabel(tasks)).toBe("Show 25 of 31");
    expect(activityShowAllLabel({ rows: tasks.rows, count: 25 })).toBe(
      "Show all 25",
    );
  });

  it("counts the rows when the read says nothing, or reads less than it drew", () => {
    const items = [{ kind: "task", task: task({ id: "solo" }) }];
    const older = read(items);
    const tasks = (data: Activity) =>
      activityGroups(data, now)
        .find((g) => g.id === "running")!
        .parts.find((part) => part.id === "tasks")!;
    expect(tasks(older).count).toBe(1);
    older.made_by_you.task_items_total = 0;
    expect(tasks(older).count).toBe(1);
    // `tasks`' copies are never counted against a total of items.
    const copiesOnly = withoutItems(read(items));
    copiesOnly.made_by_you.task_items_total = 99;
    expect(tasks(copiesOnly).count).toBe(tasks(copiesOnly).rows.length);
  });

  it("draws a task sent to 30 members as one row: Everyone and its due, faces, a done bar that says the 30", () => {
    const rows = madeTasks(
      read([
        { kind: "group", group: group() },
        { kind: "task", task: task({ id: "solo", title: "Book the venue" }) },
      ]),
    );
    expect(rows.map((row) => row.key)).toEqual([
      "made:task-group:group-1",
      "made:task:solo",
    ]);
    const row = rows[0]!;
    expect(row.kind).toBe("task-group");
    expect(row.title).toBe("Clean the house");
    expect(row.detail).toBe(`Everyone · ${formatDueLabel("2026-11-20", now)}`);
    expect(row.kind === "task-group" && row.faceIds).toEqual([
      "u1",
      "u2",
      "u3",
      "u4",
      "u5",
    ]);
    expect(row.progress).toEqual({
      done: 12,
      total: 30,
      label: "12 of 30",
      spoken: "12 of 30 done",
    });
    expect(row.badge).toBeNull();
    // What the member made has no dot and is never snoozed.
    expect(row.unread).toBe(false);
    expect(row.readRef).toBeNull();
  });

  it("names a role's or a group's target, naming the total only in the bar", () => {
    const due = formatDueLabel("2026-11-20", now);
    const [role, people] = madeTasks(
      read([
        {
          kind: "group",
          group: group({
            id: "g-role",
            audience: "role",
            target_name: "Philanthropy",
            total: 6,
          }),
        },
        {
          kind: "group",
          group: group({ id: "g-people", audience: "people", total: 4 }),
        },
      ]),
    );
    expect(role!.detail).toBe(`Everyone in Philanthropy · ${due}`);
    expect(people!.detail).toBe(`4 people · ${due}`);
  });

  it("badges a group Overdue when any copy is, and only then", () => {
    const [overdue, onTime] = madeTasks(
      read([
        {
          kind: "group",
          group: group({ id: "late", overdue: true, due_date: "2026-11-16" }),
        },
        { kind: "group", group: group({ id: "fine" }) },
      ]),
    );
    expect(overdue!.badge).toEqual({
      label: "Overdue",
      variant: "destructive",
    });
    expect(onTime!.badge).toBeNull();
  });

  it("falls back to each copy from an API before task_items", () => {
    const old = madeTasks(read(undefined));
    expect(old).toHaveLength(31);
    expect(old.every((row) => row.kind === "task")).toBe(true);
  });

  it("finds the group's row by the copy it opens", () => {
    const data = read([{ kind: "group", group: group() }]);
    expect(findActivityTaskRow(data, "copy-7", now)?.key).toBe(
      "made:task-group:group-1",
    );
    expect(
      findActivityTaskRow(withoutItems(data), "copy-7", now)?.key,
      "without task_items, the copy's own row",
    ).toBe("made:task:copy-7");
    expect(findActivityTaskRow(data, "copy-8", now)).toBeNull();
  });
});

describe("taskAwaitsReview (#5492, #5513)", () => {
  const officer: TaskReviewer = { viewerId: "me", canManage: true };
  /** A member's completion of a task the viewer assigned. */
  const done = (overrides: Record<string, unknown> = {}) =>
    task({
      id: "done-1",
      title: "Sweep the porch",
      assignee_id: "sam",
      created_by: "me",
      status: "COMPLETED",
      stored_status: "COMPLETED",
      point_reward: 10,
      proof_kind: "none",
      ...overrides,
    });
  /** The row Running draws for it. */
  const madeRow = (overrides: Record<string, unknown> = {}) =>
    activityGroups(
      activity({
        made_by_you: {
          polls: [],
          events: [],
          tasks: [],
          task_items: [{ kind: "task", task: done(overrides) }],
        },
      }),
      new Date(),
    )
      .find((group) => group.id === "running")!
      .rows.find((row) => row.kind === "task")!;
  const awaits = (overrides: Record<string, unknown> = {}, who = officer) =>
    taskAwaitsReview(done(overrides), who);

  it("is a member's completion waiting on an officer's sign-off", () => {
    expect(awaits()).toBe(true);
    // A proof task too, which needs a sign-off with no points.
    expect(awaits({ point_reward: null, proof_kind: "photo" })).toBe(true);
  });

  it("is not one the viewer can't or needn't sign off", () => {
    // No tasks:manage, or no viewer yet.
    expect(awaits({}, { viewerId: "me", canManage: false })).toBe(false);
    expect(awaits({}, { viewerId: null, canManage: true })).toBe(false);
    // Their own: the API refuses a self-confirm.
    expect(awaits({ assignee_id: "me" })).toBe(false);
    // Confirmed, paid, not done, or needing no sign-off.
    expect(awaits({ confirmed_at: "2026-11-03T00:00:00.000Z" })).toBe(false);
    expect(awaits({ points_awarded: true })).toBe(false);
    expect(awaits({ status: "TODO", stored_status: "TODO" })).toBe(false);
    expect(awaits({ point_reward: null, proof_kind: "none" })).toBe(false);
  });

  it("puts Confirm on a To review row only, never on a made row", () => {
    const reviewRow = (overrides: Record<string, unknown> = {}) =>
      activityReviewRows(
        activity({
          needs_you: {
            tasks: [],
            task_confirmations: [done(overrides)],
            hours_approvals: [],
            polls: [],
          },
        }),
      )[0]!;
    expect(activityRowAction(reviewRow())).toBe("confirm");
    // A proof task opens instead, so the proof is seen first (#4635).
    expect(activityRowAction(reviewRow({ proof_kind: "photo" }))).toBeNull();
    // The made row's badge is no ask: no one-press Confirm there.
    expect(activityRowAction(madeRow())).toBeNull();
  });
});
