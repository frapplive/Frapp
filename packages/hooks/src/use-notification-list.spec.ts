import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NOTIFICATIONS_WORDS } from "@repo/validation";
import {
  useNotificationList,
  type NotificationRow,
} from "./use-notification-list";

const state = vi.hoisted(() => ({
  rows: undefined as unknown,
  readOne: vi.fn(),
  readMany: { mutate: vi.fn(), isPending: false },
}));
vi.mock("./use-notifications", () => ({
  useNotifications: () => ({ data: state.rows }),
  useMarkNotificationRead: () => ({ mutate: state.readOne }),
  useMarkNotificationsRead: () => state.readMany,
}));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({
    byId: { sam: "Sam Ortiz" },
    nameFor: (id: string) => (id === "sam" ? "Sam Ortiz" : null),
    avatarFor: (id: string) => `${id}.png`,
    avatarTintFor: (id: string) => `tint-${id}`,
  }),
}));
vi.mock("./use-point-words", () => ({
  usePointWords: () => ({ point: "merit", points: "merits" }),
}));

const errorToast =
  vi.fn<
    (message: { line: string; track?: string; retry?: () => void }) => number
  >();
const NOW = new Date(2026, 11, 3, 15);
const at = (day: number, hour: number) =>
  new Date(2026, 11, day, hour).toISOString();
const row = (
  id: string,
  over: Partial<NotificationRow> = {},
): NotificationRow => ({
  id,
  title: `Notice ${id}`,
  body: null,
  data: { target: { screen: "events" } },
  read_at: null,
  created_at: at(3, 9),
  ...over,
});
const chat = (senderId = "sam") => ({
  target: { screen: "chat", channelId: "c1" },
  senderId,
});

const open = (hasPlace: (place: string) => boolean = () => true) =>
  renderHook(() => useNotificationList({ hasPlace, toasts: { errorToast } }))
    .result;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  state.rows = [];
  state.readOne.mockReset();
  state.readMany.mutate.mockReset();
  state.readMany.isPending = false;
  errorToast.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useNotificationList", () => {
  it("tells nothing yet from nothing unread, and has nothing to mark", () => {
    const empty = open().current;
    expect(empty).toMatchObject({
      nothingYet: true,
      nothingShown: true,
      unreadCount: 0,
      readAllOff: true,
    });

    state.rows = [row("a", { read_at: at(3, 10) })];
    const list = open();
    expect(list.current).toMatchObject({
      nothingYet: false,
      nothingShown: false,
      readAllOff: true,
    });
    act(() => list.current.setFilter("unread"));
    expect(list.current).toMatchObject({
      nothingYet: false,
      nothingShown: true,
      today: [],
    });
  });

  it("splits today from earlier, and says each row whole", () => {
    state.rows = [
      row("a", { title: "Meeting moved", body: "Now at 8" }),
      row("b", {
        title: "You earned 10",
        data: { target: { screen: "points" } },
        read_at: at(2, 10),
        created_at: at(1, 9),
      }),
    ];
    const { today, earlier, unreadCount } = open().current;
    expect(unreadCount).toBe(1);
    const clock = new Date(2026, 11, 3, 9).toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
    });
    expect(today).toHaveLength(1);
    expect(today[0]).toMatchObject({
      key: "a",
      unread: true,
      kind: "events",
      person: null,
      body: "Now at 8",
      time: clock,
      label: `Unread, Event, Meeting moved, Now at 8, ${clock}`,
    });
    // Read, and the chapter's own word for points.
    expect(earlier.map((item) => [item.unread, item.label])).toEqual([
      [false, "Merits, You earned 10, Tuesday"],
    ]);
  });

  it("wears the face of the person behind it, named or not", () => {
    state.rows = [
      row("a", { data: chat() }),
      row("b", {
        data: { target: { screen: "members" }, memberUserId: "stranger" },
      }),
    ];
    expect(open().current.today.map((item) => item.person)).toEqual([
      { name: "Sam Ortiz", src: "sam.png", tint: "tint-sam" },
      { name: null, src: "stranger.png", tint: "tint-stranger" },
    ]);
  });

  it("opens what a row names: a member the roster holds, a place the shell has", () => {
    state.rows = [
      row("a", {
        data: { target: { screen: "members" }, memberUserId: "sam" },
      }),
      row("b", {
        data: { target: { screen: "members" }, memberUserId: "stranger" },
      }),
      row("c", { data: { target: { screen: "events", eventId: "e1" } } }),
    ];
    expect(open().current.today.map((item) => item.destination)).toEqual([
      { to: "member", userId: "sam" },
      { to: "place", place: "directory" },
      { to: "event", eventId: "e1" },
    ]);
    const noCalendar = open((place) => place !== "calendar");
    expect(
      noCalendar.current.today.map((item) => item.destination?.to),
    ).toEqual(["member", "place", undefined]);
  });

  it("marks one row read, a conversation's unread rows together, and a read one not again", () => {
    state.rows = [
      row("a"),
      row("b", { data: chat() }),
      row("c", { data: chat() }),
      row("d", { data: chat(), read_at: at(3, 10) }),
      row("e", { read_at: at(3, 10) }),
    ];
    const [one, conversation, read] = open().current.today;
    expect(conversation?.data).toEqual(chat());
    one!.read();
    expect(state.readOne.mock.calls).toEqual([["a"]]);
    expect(state.readMany.mutate).not.toHaveBeenCalled();
    conversation!.read();
    expect(state.readMany.mutate.mock.calls).toEqual([[{ ids: ["b", "c"] }]]);
    read!.read();
    expect(state.readOne).toHaveBeenCalledTimes(1);
    expect(state.readMany.mutate).toHaveBeenCalledTimes(1);
  });

  it("marks all read, greyed while it is on its way, and says why it failed", () => {
    state.rows = [row("a")];
    const list = open();
    expect(list.current.readAllOff).toBe(false);
    list.current.readAll();
    const [sent, options] = state.readMany.mutate.mock.calls[0] as [
      unknown,
      { onError: (error: unknown) => void },
    ];
    expect(sent).toBeUndefined();

    options.onError(new TypeError("Failed to fetch"));
    expect(errorToast).toHaveBeenCalledWith({
      line: `${NOTIFICATIONS_WORDS.markAllReadFailed} No connection.`,
      track: "notifications: mark all read failed",
      retry: expect.any(Function),
    });
    errorToast.mock.calls[0]![0].retry!();
    expect(state.readMany.mutate).toHaveBeenCalledTimes(2);

    // Refused: trying again would be refused again.
    options.onError({ statusCode: 403, message: "No." });
    expect(errorToast.mock.calls[1]![0].retry).toBeUndefined();

    state.readMany.isPending = true;
    expect(open().current.readAllOff).toBe(true);
  });

  it("names someone from another chapter, whom the roster doesn't hold", () => {
    state.rows = [
      row("a", {
        title: "Theo Grant, Kappa Tau, in #presidents, Greek Council",
        data: { ...chat("theo"), between: true, senderName: "Theo Grant" },
      }),
    ];

    expect(open().current.today[0]).toMatchObject({
      person: { name: "Theo Grant" },
      around: {
        before: "",
        name: "Theo Grant",
        after: ", Kappa Tau, in #presidents, Greek Council",
      },
    });
  });
});
