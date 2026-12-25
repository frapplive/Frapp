import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  hideUntil,
  needsYouKeys,
  needsYouList,
  shownNeedsYou,
  useHideFromNeedsYou,
  useNeedsYou,
  type NeedsYouRead,
} from "./needs-you";
import { dueTasks } from "./calendar-task-view";
import { readTaskRows } from "./task-page";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import {
  useClearMessageReminder,
  useSetMessageReminder,
} from "./use-message-reminders";

const at = (day: number, hour = 12, minute = 0) =>
  new Date(2026, 11, day, hour, minute);
// A Monday evening.
const NOW = at(21, 19, 6);

type Ask = NeedsYouRead["asks"][number];
type Reminder = NeedsYouRead["reminders"][number];

const ask = (id: string, overrides: Partial<Ask> = {}): Ask => ({
  kind: "poll",
  message_id: id,
  thread_root_id: null,
  channel_id: "social",
  channel_name: "social",
  channel_type: "PUBLIC",
  title: "Which night for formal?",
  closes_at: at(22, 17).toISOString(),
  created_at: at(20).toISOString(),
  ...overrides,
});

const reminder = (id: string, overrides: Partial<Reminder> = {}): Reminder => ({
  id: `r-${id}`,
  message_id: id,
  thread_root_id: null,
  channel_id: "exec",
  channel_name: "exec",
  channel_type: "PRIVATE",
  author_name: "Jordan Park",
  preview: "Can you send the venue contract?",
  message_created_at: at(20).toISOString(),
  message_available: true,
  remind_at: at(21, 18).toISOString(),
  fired_at: null,
  due: true,
  ...overrides,
});

const task = (id: string, due: Record<string, unknown>) => ({
  id,
  title: `Task ${id}`,
  assignee_id: "me",
  status: "TODO",
  stored_status: "TODO",
  due_date: null,
  due_at: null,
  ...due,
});

const list = (
  read: Partial<NeedsYouRead>,
  tasks: Record<string, unknown>[] = [],
  now = NOW,
) =>
  needsYouList({
    tasks: dueTasks(readTaskRows(tasks), "me", now),
    read: {
      asks: [],
      council_jobs: null,
      council_invites: [],
      council_requests: [],
      reminders: [],
      bid_vote: null,
      billing: null,
      ...read,
    },
    now,
  });

describe("needsYouList (#8301)", () => {
  it("lists tasks, cards and due reminders in one order, soonest first", () => {
    const { rows } = list(
      {
        asks: [
          ask("shirts", { title: "Shirt color", closes_at: null }),
          ask("formal"),
        ],
        reminders: [reminder("contract")],
      },
      [
        task("agenda", { due_date: "2026-12-20" }),
        task("later", { due_date: "2026-12-23" }),
      ],
    );
    expect(rows.map((row) => row.key)).toEqual([
      "task:agenda",
      "reminder:contract",
      "poll:formal",
      "poll:shirts",
    ]);
  });

  it("puts a council's invite and a chapter's request by the day each came, above what closes later", () => {
    const { rows } = list({
      asks: [ask("formal"), ask("shirts", { closes_at: null })],
      council_jobs: null,
      council_invites: [
        {
          link_id: "link-1",
          council_name: "Interfraternity Council",
          recruits: true,
          asked_by: null,
          created_at: at(21, 9).toISOString(),
        },
      ],
      council_requests: [
        {
          link_id: "link-2",
          chapter_name: "Phi Gamma Delta",
          asked_by: {
            name: "Morgan Ellis",
            title: "President",
            school_email: null,
          },
          created_at: at(21, 10).toISOString(),
        },
      ],
      reminders: [reminder("contract")],
    });
    expect(rows.map((row) => row.key)).toEqual([
      "council:link-1",
      "council-request:link-2",
      "reminder:contract",
      "poll:formal",
      "poll:shirts",
    ]);
    expect(rows[0]).toMatchObject({
      kind: "council",
      title: "Interfraternity Council",
      detail: "Council invite",
      day: null,
      recruits: true,
    });
    expect(rows[1]).toMatchObject({
      kind: "council-request",
      title: "Phi Gamma Delta",
      detail: "Asks to join",
      day: null,
    });
  });

  it("asks for the council's roles under what has a day (#8921)", () => {
    const { rows } = list({
      asks: [ask("formal")],
      council_jobs: { council_name: "Interfraternity Council", left: 6 },
    });
    expect(rows.map((row) => row.key)).toEqual(["poll:formal", "council-jobs"]);
    expect(rows[1]).toMatchObject({
      title: "Match 6 roles",
      detail: "Interfraternity Council",
      day: "Council",
    });
  });

  it("draws a copy kept from before invites were served", () => {
    const kept = { asks: [ask("formal")], reminders: [] } as unknown;
    const { rows } = needsYouList({
      tasks: [],
      read: kept as NeedsYouRead,
      now: NOW,
    });
    expect(rows.map((row) => row.key)).toEqual(["poll:formal"]);
  });

  it("says what each row is and when, the phone's line and web's day", () => {
    const { rows } = list(
      {
        asks: [
          ask("formal"),
          ask("shifts", {
            kind: "signup",
            channel_name: "recruitment",
            closes_at: at(24).toISOString(),
          }),
          ask("dinner", {
            kind: "headcount",
            channel_name: "",
            channel_type: "DM",
            closes_at: at(30).toISOString(),
          }),
          ask("shirts", { kind: "form", closes_at: null }),
        ],
        reminders: [reminder("contract")],
      },
      [
        task("agenda", { due_date: "2026-12-20" }),
        task("bus", { due_at: at(21, 21).toISOString() }),
      ],
    );
    expect(
      rows.map((row) => [
        row.detail,
        row.day,
        row.kind === "task" ? row.late : null,
      ]),
    ).toEqual([
      ["Due yesterday", "Yesterday", true],
      ["Reminder · Jordan Park in exec", "Today", null],
      ["Due today at 9 PM", "Today", false],
      ["Poll in social · closes tomorrow", "Tomorrow", null],
      ["Sign-up in recruitment · closes Thursday", "Thursday", null],
      [
        "Headcount in a direct message · closes December 30",
        "December 30",
        null,
      ],
      ["Form in social", null, null],
    ]);
  });

  it("drops a card the moment it closes", () => {
    const read = { asks: [ask("formal")] };
    expect(list(read, [], at(22, 16, 59)).rows).toHaveLength(1);
    expect(list(read, [], at(22, 17)).rows).toHaveLength(0);
  });

  it("says what is left in the vote on bids, and when it closes", () => {
    const vote = {
      vote_id: "v1",
      mode: "until",
      closes_at: at(22, 20).toISOString(),
      left: 3,
    } as const;
    const row = (now = NOW) => list({ bid_vote: vote }, [], now).rows[0];
    expect(row()).toEqual({
      kind: "bid-vote",
      key: "bid-vote:v1",
      voteId: "v1",
      title: "Bid vote \u00b7 3 left",
      detail: "Closes tomorrow at 8:00 PM",
      day: "Tomorrow",
    });
    expect(row(at(22, 9))?.detail).toBe("Closes today at 8:00 PM");
    // It is due by its closing time among the rest, and leaves with it.
    expect(
      list({ asks: [ask("formal")], bid_vote: vote }).rows.map(
        (each) => each.kind,
      ),
    ).toEqual(["poll", "bid-vote"]);
    expect(row(at(22, 20))).toBeUndefined();
  });

  it("puts a vote happening in the room first, with nothing to count", () => {
    const { rows } = list(
      {
        bid_vote: { vote_id: "v1", mode: "room", closes_at: null, left: 1 },
      },
      [task("agenda", { due_date: "2026-12-20" })],
    );
    expect(rows[0]).toMatchObject({
      kind: "bid-vote",
      title: "Bid vote",
      detail: "Voting now",
      day: "Now",
    });
    expect(rows).toHaveLength(2);
  });

  it("says what the chapter's plan needs, and by when (#8877)", () => {
    const row = (kind: NonNullable<NeedsYouRead["billing"]>["kind"]) =>
      list({ billing: { kind, on: "2027-08-31" } }).rows[0];
    expect(row("free_ending")).toEqual({
      kind: "billing",
      key: "billing:free_ending",
      title: "Free period ends",
      detail: "August 31, 2027 · no card added",
      day: "August 31, 2027",
    });
    expect(row("plan_ending")).toMatchObject({
      title: "Frapp ends",
      detail: "August 31, 2027",
      day: "August 31, 2027",
    });
    // These two already happened: a day beside them would read as when, so
    // they count what is left.
    const left = (day: number) =>
      list(
        { billing: { kind: "card_failed", on: "2026-12-24" } },
        [],
        at(day, 9),
      ).rows[0]?.day;
    expect([21, 23, 24].map(left)).toEqual([
      "3 days left",
      "1 day left",
      "Last day",
    ]);
    expect(row("free_ended")).toMatchObject({
      title: "No card yet",
      detail: "Frapp ends August 31, 2027",
    });
    expect(row("card_failed")).toMatchObject({
      title: "Card declined",
      detail: "Frapp ends August 31, 2027",
    });
  });

  it("holds reminders to come apart until they are due", () => {
    const read = {
      reminders: [
        reminder("risk", { remind_at: at(28, 10).toISOString() }),
        reminder("bus", { remind_at: at(25, 9).toISOString() }),
      ],
    };
    const before = list(read);
    expect(before.rows).toEqual([]);
    expect(before.reminders.map((row) => row.detail)).toEqual([
      "Reminder · Friday 9:00 AM",
      "Reminder · December 28",
    ]);
    const after = list(read, [], at(25, 9));
    expect(after.rows.map((row) => row.key)).toEqual(["reminder:bus"]);
    expect(after.reminders.map((row) => row.key)).toEqual(["reminder:risk"]);
  });

  it("names no one and opens nothing once the channel can't be read", () => {
    const { rows } = list({
      reminders: [
        reminder("gone", {
          channel_name: null,
          channel_type: null,
          author_name: "",
          message_available: false,
        }),
      ],
    });
    expect(rows[0]).toMatchObject({ detail: "Reminder", opens: false });
  });
});

describe("shownNeedsYou", () => {
  it("draws three rows, then says how many more", () => {
    const { rows } = list({
      asks: ["a", "b", "c", "d", "e"].map((id) => ask(id)),
    });
    expect(shownNeedsYou(rows, false)).toMatchObject({ more: 2 });
    expect(shownNeedsYou(rows, false).rows).toHaveLength(3);
    expect(shownNeedsYou(rows, true).rows).toHaveLength(5);
    expect(shownNeedsYou(rows.slice(0, 3), false).more).toBe(0);
  });
});

const KEY = needsYouKeys.chapter("chapter-1");

function setup(write: ReturnType<typeof vi.fn>) {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData<NeedsYouRead>(KEY, {
    asks: [ask("formal"), ask("dinner", { kind: "headcount" })],
    council_jobs: null,
    council_invites: [],
    council_requests: [],
    reminders: [reminder("contract")],
    bid_vote: null,
    billing: null,
  });
  const wrapper = createHookWrapper({
    client: { PUT: write, DELETE: write },
    queryClient,
    chapterId: "chapter-1",
  });
  const held = () => queryClient.getQueryData<NeedsYouRead>(KEY)!;
  return { wrapper, held };
}

describe("a council event's empty role (#8909)", () => {
  const ends = new Date(Date.now() + 3 * 86_400_000).toISOString();
  const visit = {
    id: "visit-1",
    name: "Risk training",
    starts_at: ends,
    ends_at: ends,
    need_kind: "roles",
    open_roles: ["Risk manager"],
    council: { id: "c", name: "Interfraternity Council", mark_text: "IFC" },
  };
  const GET = vi.fn((path: string) =>
    Promise.resolve({
      data:
        path === "/v1/council-events"
          ? [visit]
          : path === "/v1/users/me/permissions"
            ? { permissions: ["events:update"] }
            : {
                asks: [],
                council_jobs: null,
                council_invites: [],
                reminders: [],
                bid_vote: null,
              },
    }),
  );
  const list = (has: { tasks: boolean; events: boolean }) =>
    renderHook(() => useNeedsYou(has), {
      wrapper: createHookWrapper({ client: { GET }, chapterId: "chapter-1" }),
    }).result;

  it("shows in a chapter with Events, Tasks or not, and nowhere else", async () => {
    const shown = list({ tasks: false, events: true });
    await waitFor(() => expect(shown.current?.rows).toHaveLength(1));
    const hidden = list({ tasks: false, events: false });
    await waitFor(() => expect(GET).toHaveBeenCalled());
    expect(hidden.current).toBeNull();
  });
});

describe("useHideFromNeedsYou", () => {
  it("snoozes the card inside the server's 90 days and drops its row", async () => {
    const write = vi.fn().mockResolvedValue({});
    const { wrapper, held } = setup(write);
    const { result } = renderHook(() => useHideFromNeedsYou(), { wrapper });
    await act(() =>
      result.current.mutateAsync({
        row: { kind: "headcount", messageId: "dinner" },
        hidden: true,
      }),
    );
    const [path, options] = write.mock.calls[0]!;
    expect(path).toBe("/v1/activity/snoozes");
    expect(options.body).toMatchObject({ kind: "signup", item_id: "dinner" });
    expect(held().asks.map((row) => row.message_id)).toEqual(["formal"]);
    const days = (hideUntil(NOW).getTime() - NOW.getTime()) / 86_400_000;
    expect(days).toBeGreaterThan(89);
    expect(days).toBeLessThan(90);
  });

  it("puts the row back when the write fails", async () => {
    const write = vi.fn().mockResolvedValue({ error: new Error("no") });
    const { wrapper, held } = setup(write);
    const { result } = renderHook(() => useHideFromNeedsYou(), { wrapper });
    await act(() =>
      result.current
        .mutateAsync({
          row: { kind: "poll", messageId: "formal" },
          hidden: true,
        })
        .catch(() => undefined),
    );
    expect(held().asks).toHaveLength(2);
  });
});

describe("a reminder's writes on Needs you", () => {
  it("takes a cleared one off at once", async () => {
    const { wrapper, held } = setup(vi.fn().mockResolvedValue({}));
    const { result } = renderHook(() => useClearMessageReminder(), { wrapper });
    await act(() => result.current.mutateAsync("contract"));
    expect(held().reminders).toEqual([]);
  });

  it("moves one reminded later to its new time", async () => {
    const { wrapper, held } = setup(vi.fn().mockResolvedValue({}));
    const { result } = renderHook(() => useSetMessageReminder(), { wrapper });
    const remindAt = at(23, 9);
    await act(() =>
      result.current.mutateAsync({ messageId: "contract", remindAt }),
    );
    expect(held().reminders[0]).toMatchObject({
      remind_at: remindAt.toISOString(),
      due: false,
    });
  });
});
