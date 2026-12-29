import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  hideUntil,
  needsYouBox,
  needsYouKeys,
  needsYouList,
  shownNeedsYou,
  useHideFromNeedsYou,
  useNeedsYou,
  useNeedsYouRetry,
  useNeedsYouTicks,
  type NeedsYouRead,
} from "./needs-you";
import { dueTasks } from "./calendar-task-view";
import { readTaskRows } from "./task-page";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import {
  useClearMessageReminder,
  useSetMessageReminder,
} from "./use-message-reminders";

const moves = vi.hoisted(() => ({ markDone: vi.fn(), reopen: vi.fn() }));
vi.mock("./use-task-page", async (original) => ({
  ...(await original<object>()),
  useTaskStatusMoves: () => ({ ...moves, start: vi.fn(), pending: false }),
}));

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
          mark_text: "ΦΓΔ",
          color: "#6d4aa0",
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
      recruits: true,
    });
    expect(rows[1]).toMatchObject({
      kind: "council-request",
      title: "Phi Gamma Delta",
      detail: "Asks to join",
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

  it("says what each row is and when", () => {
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
      rows.map((row) => [row.detail, row.kind === "task" ? row.late : null]),
    ).toEqual([
      ["Due yesterday", true],
      ["Reminder · Jordan Park in exec", null],
      ["Due today at 9 PM", false],
      ["Poll in social · closes tomorrow", null],
      ["Sign-up in recruitment · closes Thursday", null],
      ["Headcount in a direct message · closes December 30", null],
      ["Form in social", null],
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
    });
    expect(row("plan_ending")).toMatchObject({
      title: "Frapp ends",
      detail: "August 31, 2027",
    });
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

describe("needsYouBox", () => {
  const row = list({}, [task("a", { due_date: "2026-12-20" })]).rows[0]!;
  const box = (drawn: typeof row, done: boolean, held: boolean) =>
    needsYouBox(
      { row: drawn, done },
      { due: true, held, tick: vi.fn(), clear: vi.fn() },
    );

  it("ticks a task, or is only drawn, ticked or not, where it can't", () => {
    expect(box(row, false, false)).toMatchObject({ done: false });
    expect(box(row, false, true)).toBe("open");
    expect(box(row, true, true)).toBe("done");
    expect(box({ ...row, tick: null } as typeof row, false, false)).toBe(
      "open",
    );
  });
});

describe("useNeedsYouTicks", () => {
  const three = () =>
    list(
      {},
      ["a", "b", "c"].map((id) => task(id, { due_date: "2026-12-20" })),
    ).rows;
  const drawn = (rows: ReturnType<typeof three>) =>
    renderHook((props) => useNeedsYouTicks(props.rows, vi.fn()), {
      initialProps: { rows },
    });
  const shown = (hook: ReturnType<typeof drawn>) =>
    hook.result.current.rows.map(({ row, done }) => [row.key, done]);

  it("keeps the one ticked where it was, done, whether the list still has it or not", () => {
    const rows = three();
    const hook = drawn(rows);
    act(() => hook.result.current.tick(hook.result.current.rows[1]!));
    expect(moves.markDone).toHaveBeenCalledWith(
      expect.objectContaining({ id: "b" }),
      expect.anything(),
    );
    const ticked = [
      ["task:a", false],
      ["task:b", true],
      ["task:c", false],
    ];
    expect(shown(hook)).toEqual(ticked);
    hook.rerender({ rows: rows.filter(({ key }) => key !== "task:b") });
    expect(shown(hook)).toEqual(ticked);
  });

  it("takes the tick back from its box, once it has saved", async () => {
    let saved = () => {};
    moves.markDone.mockReturnValue(
      new Promise<void>((resolve) => {
        saved = resolve;
      }),
    );
    const hook = drawn(three());
    const tickSecond = () =>
      act(async () => hook.result.current.tick(hook.result.current.rows[1]!));
    await tickSecond();
    await tickSecond();
    expect(moves.reopen).not.toHaveBeenCalled();
    await act(async () => saved());
    await tickSecond();
    expect(moves.reopen).toHaveBeenCalledWith(
      expect.objectContaining({ id: "b" }),
    );
    expect(shown(hook)[1]).toEqual(["task:b", false]);
  });
});

describe("useNeedsYouRetry", () => {
  it("reads again only what is missing", async () => {
    const GET = vi.fn((path: string) =>
      Promise.resolve(
        path === "/v1/activity/needs-you"
          ? { error: { message: "no" } }
          : { data: [] },
      ),
    );
    const { result } = renderHook(() => useNeedsYouRetry(), {
      wrapper: createHookWrapper({ client: { GET }, chapterId: "chapter-1" }),
    });
    await waitFor(() => expect(result.current.error).toBeTruthy());
    await waitFor(() => expect(result.current.retrying).toBe(false));
    GET.mockClear();
    act(() => result.current.retry());
    await waitFor(() => expect(GET).toHaveBeenCalled());
    expect(new Set(GET.mock.calls.map(([path]) => path))).toEqual(
      new Set(["/v1/activity/needs-you"]),
    );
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
