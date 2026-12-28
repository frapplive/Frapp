import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recordMentionAddress } from "@repo/validation";
import { SCHEDULE_COPY } from "./scheduled-message-times";
import { useScheduledEdit, useScheduledLine } from "./use-scheduled-line";
import type { ScheduledMessage } from "./use-scheduled-messages";

type Handlers = { onSuccess: () => void; onError: (error: unknown) => void };

const hooks = vi.hoisted(() => ({
  rows: undefined as ScheduledMessage[] | undefined,
  asked: vi.fn(),
  send: { mutate: vi.fn(), isPending: false },
  remove: { mutate: vi.fn(), isPending: false },
  update: { mutate: vi.fn(), isPending: false },
  /** Who the channel's `@` can reach, once it is read. */
  members: [] as { user_id: string; display_name: string }[],
}));
vi.mock("./use-scheduled-messages", () => ({
  useScheduledMessages: (channelId: string, threadRootId: string | null) => {
    hooks.asked(channelId, threadRootId);
    return { data: hooks.rows };
  },
  useSendScheduledMessageNow: () => hooks.send,
  useDeleteScheduledMessage: () => hooks.remove,
  useUpdateScheduledMessage: () => hooks.update,
}));
vi.mock("./composer-mentions", () => ({
  useComposerMentions: () => ({ members: hooks.members, roles: [] }),
}));
vi.mock("./record-mentions", () => ({
  useRecordMentionLabelFor: () => () => "+Wash the rags",
}));

const toasts = {
  toast: vi.fn(),
  errorToast: vi.fn<(message: { line: string; retry?: () => void }) => number>(
    () => 7,
  ),
  dismissToast: vi.fn(() => true),
};
const OFFLINE = new TypeError("Failed to fetch");
const REFUSED = { statusCode: 403, message: "You can't post here." };

const NOW = new Date(2026, 10, 4, 12);
const at = (hours: number) =>
  new Date(NOW.getTime() + hours * 60 * 60_000).toISOString();

function row(over: Partial<ScheduledMessage> = {}): ScheduledMessage {
  return {
    id: "s1",
    channel_id: "c1",
    content: "dues close friday",
    mention_picks: null,
    attachments: [],
    reply_to_id: null,
    thread_root_id: null,
    send_at: at(2),
    status: "pending",
    failure_reason: null,
    created_at: at(-1),
    updated_at: at(-1),
    ...over,
  };
}

/** The handlers the last press of `mutation` was given. */
const last = (mutation: { mutate: ReturnType<typeof vi.fn> }) =>
  mutation.mutate.mock.lastCall![1] as Handlers;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  hooks.rows = [];
  hooks.members = [];
  hooks.asked.mockReset();
  for (const mutation of [hooks.send, hooks.remove, hooks.update]) {
    mutation.mutate.mockReset();
    mutation.isPending = false;
  }
  for (const say of Object.values(toasts)) say.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("what is scheduled here", () => {
  const open = (threadRootId: string | null = null) =>
    renderHook(() => useScheduledLine("c1", threadRootId, toasts));

  it("has no line while nothing is scheduled, or nothing has loaded", () => {
    expect(open().result.current.line).toBeNull();
    hooks.rows = undefined;
    const { result } = open();
    expect(result.current.line).toBeNull();
    expect(result.current.rows).toEqual([]);
  });

  it("reads the conversation's, or only a thread's, soonest first", () => {
    hooks.rows = [row({ id: "late", send_at: at(5) }), row({ id: "soon" })];
    const { result } = open("root");
    expect(hooks.asked).toHaveBeenLastCalledWith("c1", "root");
    expect(result.current.rows.map((each) => each.id)).toEqual([
      "soon",
      "late",
    ]);
    expect(result.current.line?.label).toMatch(
      /^2 scheduled messages · next today at 2:00/,
    );
  });

  it("sends one now and says so", () => {
    const { result } = open();
    act(() => result.current.sendNow("s1"));
    expect(hooks.send.mutate).toHaveBeenCalledWith("s1", expect.anything());
    expect(toasts.toast).not.toHaveBeenCalled();
    act(() => last(hooks.send).onSuccess());
    expect(toasts.toast).toHaveBeenCalledWith({ line: SCHEDULE_COPY.sent });
    expect(toasts.errorToast).not.toHaveBeenCalled();
  });

  it("offers to send that one again when trying again can help, and takes the notice down as it does", () => {
    const { result } = open();
    act(() => result.current.sendNow("s2"));
    act(() => last(hooks.send).onError(OFFLINE));
    expect(toasts.errorToast).toHaveBeenCalledWith({
      line: expect.stringMatching(`^${SCHEDULE_COPY.couldntSend}`),
      track: "Scheduled messages: send now failed",
      retry: expect.any(Function),
    });
    act(() => toasts.errorToast.mock.lastCall![0].retry!());
    expect(hooks.send.mutate).toHaveBeenCalledTimes(2);
    expect(hooks.send.mutate).toHaveBeenLastCalledWith("s2", expect.anything());
    expect(toasts.dismissToast).toHaveBeenCalledWith(7);
  });

  it("offers no second try on one the server refuses", () => {
    const { result } = open();
    act(() => result.current.sendNow("s1"));
    act(() => last(hooks.send).onError(REFUSED));
    expect(toasts.errorToast.mock.lastCall![0].retry).toBeUndefined();
  });

  it("closes the confirm once it is deleted, and also when it couldn't be, saying so", () => {
    const { result } = open();
    const settled = vi.fn();
    act(() => result.current.remove("s1", settled));
    expect(hooks.remove.mutate).toHaveBeenCalledWith("s1", expect.anything());
    expect(settled).not.toHaveBeenCalled();
    act(() => last(hooks.remove).onSuccess());
    expect(settled).toHaveBeenCalledOnce();
    expect(toasts.errorToast).not.toHaveBeenCalled();

    act(() => result.current.remove("s1", settled));
    act(() => last(hooks.remove).onError(OFFLINE));
    expect(settled).toHaveBeenCalledTimes(2);
    expect(toasts.errorToast).toHaveBeenCalledWith({
      line: expect.stringMatching(`^${SCHEDULE_COPY.couldntDelete}`),
    });
  });

  it("says which of the two is under way", () => {
    hooks.send.isPending = true;
    expect(open().result.current).toMatchObject({
      sending: true,
      removing: false,
    });
    hooks.send.isPending = false;
    hooks.remove.isPending = true;
    expect(open().result.current).toMatchObject({
      sending: false,
      removing: true,
    });
  });
});

describe("editing one", () => {
  it("keeps who its words already name as picks, once the channel's people are read", () => {
    const { result, rerender } = renderHook(() =>
      useScheduledEdit(
        row({
          content: "@Sam bring the keys",
          mention_picks: [{ user_id: "u2", label: "Sam" }],
        }),
        [],
      ),
    );
    expect(result.current.reached).toMatchObject({
      of: "s1",
      rostered: false,
      people: [{ user_id: "u2" }],
      roles: [],
    });
    hooks.members = [{ user_id: "u2", display_name: "Sam" }];
    rerender();
    expect(result.current.reached.rostered).toBe(true);
  });

  const TASK = "11111111-1111-4111-8111-111111111111";
  const ROLE = { kind: "role" as const, id: "r1", label: "Cabinet" };
  const mentions = {
    bodyFor: (text: string) => `body of ${text}`,
    picksFor: () => [{ user_id: "u9", label: "Maya Kim" }],
    rolePicksFor: () => [ROLE],
  };
  const open = (over: Partial<ScheduledMessage> = {}, origins: string[] = []) =>
    renderHook(() => useScheduledEdit(row(over), origins));
  type Edit = ReturnType<typeof open>["result"];
  const save = (result: Edit, saved = vi.fn()) => {
    act(() => result.current.save(mentions, saved));
    return saved;
  };
  const sent = () => hooks.update.mutate.mock.lastCall![0];

  it("opens on what is saved, unchanged and ready to save", () => {
    const { result } = open();
    expect(result.current).toMatchObject({
      text: "dues close friday",
      date: "2026-11-04",
      time: "14:00",
      failed: false,
      problem: null,
      unmet: null,
      changed: false,
      saving: false,
      failure: null,
    });
    expect(result.current.opened.days).toEqual({
      first: "2026-11-04",
      last: "2027-03-04",
    });
  });

  it("offers days from today, whenever it was to go", () => {
    const { result } = open({ send_at: at(72) });
    expect(result.current.date).toBe("2026-11-07");
    expect(result.current.opened.days.first).toBe("2026-11-04");
  });

  it("shows a linked record by its label, on this app's own address too", () => {
    const content = `see ${recordMentionAddress("task", TASK, "https://own.test")}`;
    const { result } = open({ content }, ["https://own.test"]);
    expect(result.current.text).toBe("see +Wash the rags");
    expect(result.current.opened.links).toEqual([
      expect.objectContaining({ id: TASK, kind: "task" }),
    ]);
    // Another site's address stays the words it is.
    expect(open({ content }).result.current.text).toBe(content);
  });

  it("sends only the words when only they changed, its own picks before the stored ones", () => {
    const stored = { user_id: "u3", label: "Maya Kim" };
    const other = { user_id: "u4", label: "Theo Park" };
    const { result } = open({ mention_picks: [stored, other] });
    act(() => result.current.write("ask @Maya Kim and @Theo Park"));
    expect(result.current.changed).toBe(true);
    save(result);
    expect(sent()).toEqual({
      id: "s1",
      content: "body of ask @Maya Kim and @Theo Park",
      mentionPicks: [{ user_id: "u9", label: "Maya Kim" }, other],
      rolePicks: [ROLE],
    });
  });

  it("sends only the time when only it changed, by its day or its hour", () => {
    const day = open().result;
    act(() => day.current.setDate("2026-11-05"));
    expect(day.current.changed).toBe(true);
    save(day);
    expect(sent()).toEqual({ id: "s1", sendAt: new Date(2026, 10, 5, 14) });

    const hour = open().result;
    act(() => hour.current.setTime("15:30"));
    expect(hour.current.changed).toBe(true);
    save(hour);
    expect(sent()).toEqual({ id: "s1", sendAt: new Date(2026, 10, 4, 15, 30) });
  });

  it("waits on words, unless a file goes without any", () => {
    const { result } = open();
    act(() => result.current.write("  "));
    expect(result.current.unmet).toBe(SCHEDULE_COPY.emptyWord);
    save(result);
    expect(hooks.update.mutate).not.toHaveBeenCalled();

    const photo = {
      content_type: "image/png",
    } as ScheduledMessage["attachments"][number];
    expect(
      open({ content: "", attachments: [photo] }).result.current.unmet,
    ).toBeNull();
  });

  it("waits on a time that has passed, and says why", () => {
    const { result } = open();
    act(() => result.current.setTime("09:00"));
    expect(result.current.problem).toBe("Pick a time in the future.");
    expect(result.current.unmet).toBe("Time already passed");
    save(result);
    expect(hooks.update.mutate).not.toHaveBeenCalled();
  });

  it("opens one that didn't send with no time, which sends it as it is saved", () => {
    const { result } = open({ status: "failed", send_at: at(-2) });
    expect(result.current).toMatchObject({
      failed: true,
      date: "",
      time: "",
      problem: null,
      unmet: null,
      changed: false,
    });
    save(result);
    expect(sent()).toEqual({ id: "s1" });

    // Half a time is no time.
    act(() => result.current.setDate("2026-11-05"));
    expect(result.current.unmet).toBe("Date and time needed");
    act(() => result.current.setTime("09:00"));
    save(result);
    expect(sent()).toEqual({ id: "s1", sendAt: new Date(2026, 10, 5, 9) });
    act(() => result.current.setDate(""));
    expect(result.current.unmet).toBe("Date and time needed");
  });

  it("can't empty the time of one still to send", () => {
    const { result } = open();
    act(() => result.current.setDate(""));
    act(() => result.current.setTime(""));
    expect(result.current.unmet).toBe("Date and time needed");
  });

  it("saves once while a save is under way", () => {
    hooks.update.isPending = true;
    const { result } = open();
    expect(result.current.saving).toBe(true);
    save(result);
    expect(hooks.update.mutate).not.toHaveBeenCalled();
  });

  it("keeps why a save failed until the words change or it is saved again", () => {
    const { result } = open();
    const saved = save(result);
    act(() => last(hooks.update).onError(OFFLINE));
    expect(result.current.failure).toEqual({
      line: expect.stringMatching(`^${SCHEDULE_COPY.couldntSave}`),
      retry: true,
    });
    expect(saved).not.toHaveBeenCalled();
    act(() => result.current.write("dues close monday"));
    expect(result.current.failure).toBeNull();

    save(result, saved);
    act(() => last(hooks.update).onError(REFUSED));
    expect(result.current.failure).toMatchObject({ retry: false });
    save(result, saved);
    expect(result.current.failure).toBeNull();
    act(() => last(hooks.update).onSuccess());
    expect(saved).toHaveBeenCalledOnce();
  });
});
