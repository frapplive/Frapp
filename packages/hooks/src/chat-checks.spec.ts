import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import { setRecorder } from "@repo/observability/identified-posthog";
import { recordRows } from "@repo/observability/testing/recorded-rows";
import { memberFallbackLabel, UNKNOWN_MEMBER_LABEL } from "@repo/validation";
import {
  createChatChecks,
  messagesInOrder,
  mineOnScreen,
  realNames,
  type ChatReads,
  type DrawnAuthor,
  type DrawnName,
  type DrawnRow,
  type Placed,
} from "./chat-checks";
import type { HeldRoster } from "./use-members";

const ANA = "2f4a1c00-0000-4000-8000-000000000001";
const BEN = "7b000000-0000-4000-8000-000000000002";

/** A row sent at `minute`, as the list draws it. */
function row(minute: number, over: Partial<ChatMessage> = {}): DrawnRow {
  const id = `m${minute}`;
  return {
    visibility: "visible",
    message: {
      id,
      client_message_id: `c-${id}`,
      sender_id: ANA,
      author_name: null,
      content: "words",
      kind: "text",
      payload: null,
      attachment_count: 0,
      is_deleted: false,
      created_at: `2026-12-10T10:${String(minute).padStart(2, "0")}:00.000000+00:00`,
      _status: "confirmed",
      ...over,
    } as ChatMessage,
  };
}

describe("my message on the screen", () => {
  const seen = { top: 100, height: 600 };
  /** From one edge to the other, in a list seen from 100 to 700. */
  const at = (top: number, bottom: number, last = true): Placed => ({
    row: { top, height: bottom - top },
    seen,
    last,
  });

  it.each([
    ["at the bottom", at(640, 700)],
    ["under the composer by all but its first line", at(675, 760)],
    ["one line, half of it showing", at(684, 716)],
    ["taller than the list", at(-900, 700)],
    ["taller than the list, and read from its start", at(120, 1_900)],
    ["pushed up by what came after it", at(20, 80, false)],
    [
      "in a list that isn't on the screen",
      { ...at(0, 0), seen: { top: 0, height: 0 } },
    ],
  ])("is right %s", (_where, placed) => {
    expect(mineOnScreen(placed)).toBeNull();
  });

  it.each([
    ["below", at(700, 760)],
    ["below", at(690, 760)],
    ["below", at(2_000, 2_060, false)],
    ["above", at(20, 80)],
    ["not-drawn", { ...at(0, 0), row: null }],
    ["not-drawn", at(300, 300)],
  ])("is %s", (word, placed) => {
    expect(mineOnScreen(placed)).toBe(word);
  });

  it("isn't drawn where there is no list yet", () => {
    expect(mineOnScreen(null)).toBe("not-drawn");
  });
});

describe("messages in order", () => {
  it("is right about what a conversation draws", () => {
    expect(messagesInOrder([])).toBeNull();
    expect(
      messagesInOrder([
        // The same instant in Postgres's own spelling, which sorts first as text.
        row(1),
        row(2, { created_at: "2026-12-10 10:01:00+00" }),
        // From before messages had an id of their own.
        row(3, { client_message_id: "m3" }),
        row(4, { content: "", attachment_count: 2 }),
        row(5, { content: "", gif: {} as ChatMessage["gif"] }),
        row(6, {
          content: "",
          forwarded_from: {} as ChatMessage["forwarded_from"],
        }),
        row(7, { content: "", kind: "poll" }),
        row(8, {
          content: "",
          kind: "system_audit",
          payload: { action: "member_renamed" },
        }),
        row(9, { content: "", is_deleted: true }),
        // What somebody blocked wrote is held back.
        { ...row(10, { content: "" }), visibility: "tombstone" },
        // Its file is still going up, or never did.
        row(11, { id: "c-m11", content: "", _status: "pending" }),
        row(12, { id: "c-m12", content: "", _status: "failed" }),
        // A sticker that didn't come along from the old chat.
        row(13, { content: "", kind: "imported", payload: { stickers: 1 } }),
      ]),
    ).toBeNull();
  });

  it("knows one that is out of order, by a microsecond too", () => {
    expect(messagesInOrder([row(2), row(1)])).toBe("out-of-order");
    expect(
      messagesInOrder([
        row(1, { created_at: "2026-12-10T10:00:00.000002+00:00" }),
        row(2, { created_at: "2026-12-10T10:00:00.000001+00:00" }),
      ]),
    ).toBe("out-of-order");
  });

  it("knows one that is there twice, by either id", () => {
    expect(messagesInOrder([row(1), row(2), row(1, row(3).message)])).toBe(
      null,
    );
    expect(messagesInOrder([row(1), row(2, { id: "m1" })])).toBe("twice");
    // As it was sent, and as the server answered.
    expect(
      messagesInOrder([
        row(1, { client_message_id: "c1" }),
        row(2, { id: "c1", client_message_id: "c1", _status: "pending" }),
      ]),
    ).toBe("twice");
  });

  it("knows an empty one", () => {
    expect(messagesInOrder([row(1, { content: " \n" })])).toBe("empty");
    expect(
      messagesInOrder([row(1, { content: "", kind: "system_audit" })]),
    ).toBe("empty");
  });
});

describe("real names", () => {
  const READ_AT = Date.parse("2026-12-10T10:30:00Z");
  /** One that was read at half past ten, with Ana in it by this name. */
  const roster = (
    name: string | null = "Ana Lima",
    readAt: number | null = READ_AT,
  ): HeldRoster => ({
    nameOf: (id) => (id === ANA ? name : undefined),
    readAt: () => readAt,
  });
  const name = (over: Partial<DrawnName>): DrawnName => ({
    on: "message",
    userId: ANA,
    authorName: null,
    sentAt: null,
    drawn: memberFallbackLabel(ANA),
    ...over,
  });
  const ben = { userId: BEN, drawn: memberFallbackLabel(BEN) };

  it("is wrong of a stand-in for somebody the app can name", () => {
    expect(realNames([name({})], roster())).toBe("message");
    expect(realNames([name({ on: "typing" })], roster())).toBe("typing");
    expect(realNames([name({ on: "quote" })], roster())).toBe("quote");
    // An imported message carries its author's name.
    const drawn = UNKNOWN_MEMBER_LABEL;
    expect(
      realNames([name({ userId: null, authorName: "Cy", drawn })], roster()),
    ).toBe("message");
  });

  it("is wrong of one for somebody who came after the roster was read, and it wasn't read again", () => {
    const joined = name({ ...ben, sentAt: "2026-12-10T10:31:00.000001+00:00" });
    expect(realNames([joined], roster())).toBe("message");
    // Typing is now.
    expect(realNames([name({ ...ben, on: "typing" })], roster())).toBe(
      "typing",
    );
    // It is being read, or there is only what the phone kept.
    expect(realNames([joined], roster("Ana Lima", null))).toBeNull();
  });

  it.each([
    ["a real name", { drawn: "Ana Lima" }],
    // The roster has a newer one, and the row a real one.
    ["an older name", { drawn: "Ana" }],
    ["the viewer", { drawn: "You" }],
    [
      "somebody who had left when the roster was read",
      { ...ben, sentAt: "2026-12-10T10:29:00Z" },
    ],
    [
      "an account that is gone",
      { userId: null, authorName: " ", drawn: UNKNOWN_MEMBER_LABEL },
    ],
  ])("is right about %s", (_who, over) => {
    expect(realNames([name(over)], roster())).toBeNull();
  });

  it("is right about somebody who calls themselves that, or never set a name", () => {
    const drawn = memberFallbackLabel(ANA);
    for (const held of [drawn, null]) {
      const sentAt = "2026-12-10T10:31:00Z";
      expect(realNames([name({ drawn, sentAt })], roster(held))).toBeNull();
    }
  });
});

describe("an open conversation", () => {
  let recorded: ReturnType<typeof recordRows>;
  const after = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const said = async () =>
    (await recorded.soFar()).map(({ name, code }) => [name, code]);

  beforeEach(() => {
    vi.useFakeTimers();
    recorded = recordRows();
  });
  afterEach(() => {
    setRecorder(null);
    vi.useRealTimers();
  });

  const GOOD: Placed = {
    row: { top: 0, height: 50 },
    seen: { top: 0, height: 500 },
    last: true,
  };
  const LOST: Placed = { ...GOOD, row: null };

  type Reads = Parameters<typeof createChatChecks>[0];
  function opened(over: Partial<Reads> = {}) {
    const reads = {
      messages: () => [row(1), row(2)].map(({ message }) => message),
      rows: vi.fn(() => [row(1), row(2)]),
      names: vi.fn((): DrawnAuthor[] => []),
      typists: () => [],
      place: vi.fn<ChatReads["place"]>((_id, found) => found(GOOD)),
      scrolling: vi.fn(() => false),
      roster: { nameOf: () => "Ana Lima", readAt: () => 0 },
      ...over,
    };
    return { reads, checks: createChatChecks(reads) };
  }

  it("looks for my message a second after it is sent, and once more before it says so", async () => {
    const place = vi.fn<ChatReads["place"]>((_id, found) => found(LOST));
    const { checks } = opened({ place });
    checks.sent("c-1");
    await after(999);
    expect(place).not.toHaveBeenCalled();
    await after(1);
    expect(place).toHaveBeenCalledWith("c-1", expect.any(Function));
    expect(await said()).toEqual([]);
    await after(1_000);
    expect(await said()).toEqual([["mine-on-screen", "not-drawn"]]);
    // Once for each time a conversation is opened.
    checks.sent("c-2");
    await after(5_000);
    expect(await said()).toHaveLength(1);
  });

  it("says nothing of a message that is there, or that a slow phone drew late", async () => {
    let placed = GOOD;
    const { checks, reads } = opened({ place: (_id, found) => found(placed) });
    checks.sent("c-1");
    await after(5_000);
    placed = LOST;
    checks.sent("c-2");
    await after(1_500);
    placed = GOOD;
    await after(5_000);
    expect(await said()).toEqual([]);
    expect(reads.rows).not.toHaveBeenCalled();
  });

  it("looks for each of several, and lets go of the one that was refused", async () => {
    const at = new Map([
      ["c-1", GOOD],
      ["c-2", LOST],
      // The next ones pushed it up.
      ["c-3", { ...GOOD, row: { top: -90, height: 50 }, last: false }],
      ["c-4", { ...GOOD, row: { top: 510, height: 50 } }],
    ]);
    const { checks } = opened({ place: (id, found) => found(at.get(id)!) });
    for (const id of ["c-1", "c-2", "c-3"]) checks.sent(id);
    checks.letGo("c-2");
    await after(5_000);
    expect(await said()).toEqual([]);
    checks.sent("c-3");
    checks.sent("c-4");
    checks.letGo("c-3");
    await after(2_000);
    expect(await said()).toEqual([["mine-on-screen", "below"]]);
  });

  it("never looks for one that was deleted since", async () => {
    const place = vi.fn<ChatReads["place"]>((_id, found) => found(LOST));
    let deleted = false;
    const { checks } = opened({
      place,
      messages: () => [
        row(1, { client_message_id: "c-1", is_deleted: deleted }).message,
        row(2, { client_message_id: "c-2" }).message,
      ],
    });
    checks.sent("c-1");
    await after(1_000);
    expect(place).toHaveBeenCalledOnce();
    // Between the looks.
    deleted = true;
    await after(5_000);
    expect(place).toHaveBeenCalledOnce();
    expect(await said()).toEqual([]);
    // It takes no other with it.
    checks.sent("c-2");
    await after(5_000);
    expect(await said()).toEqual([["mine-on-screen", "not-drawn"]]);
  });

  it("lets go of one I scrolled away from", async () => {
    const asked: string[] = [];
    let answer: ((placed: Placed) => void) | undefined;
    const { checks } = opened({
      place: (id, found) => {
        asked.push(id);
        answer = found;
      },
    });
    checks.sent("c-1");
    await after(500);
    checks.letGo();
    await after(5_000);
    expect(asked).toEqual([]);

    checks.sent("c-3");
    await after(1_000);
    expect(asked).toEqual(["c-3"]);
    // Measured, on the phone, after they scrolled: at the first look, and at the second.
    checks.letGo();
    answer?.(LOST);
    await after(5_000);
    expect(asked).toEqual(["c-3"]);
    checks.sent("c-4");
    await after(1_000);
    answer?.(LOST);
    await after(1_000);
    expect(asked).toEqual(["c-3", "c-4", "c-4"]);
    checks.letGo();
    answer?.(LOST);
    expect(await said()).toEqual([]);
  });

  it("reads the list once after a burst of changes, and not while it moves", async () => {
    let moving = true;
    const { checks, reads } = opened({ scrolling: () => moving });
    for (let each = 0; each < 50; each += 1) checks.changed();
    await after(3_500);
    expect(reads.rows).not.toHaveBeenCalled();
    moving = false;
    await after(1_000);
    expect(reads.rows).toHaveBeenCalledOnce();
    expect(reads.names).toHaveBeenCalledOnce();
    await after(60_000);
    expect(reads.rows).toHaveBeenCalledOnce();
    expect(await said()).toEqual([]);
  });

  it("says each thing wrong with the list once, when it still is a second later", async () => {
    let rows = [row(2), row(1)];
    const drawn = memberFallbackLabel(BEN);
    const { checks } = opened({
      rows: () => rows,
      typists: () => [{ id: BEN, name: drawn }],
      roster: { nameOf: () => "Ben Osei", readAt: () => 0 },
    });
    checks.changed();
    await after(1_000);
    expect(await said()).toEqual([]);
    // Only the list was on its way.
    rows = [row(1), row(2)];
    await after(1_000);
    expect(await said()).toEqual([["real-names", "typing"]]);
    rows = [row(1), row(1)];
    checks.changed();
    await after(2_000);
    checks.changed();
    await after(5_000);
    expect(await said()).toEqual([
      ["real-names", "typing"],
      ["messages-in-order", "twice"],
    ]);
  });

  it("goes by who wrote the message a name is of, over it and in a reply's quote", async () => {
    // Read at five past, with Ana in it: Ben left before that, and Cy came after.
    const roster: HeldRoster = {
      nameOf: (id) => (id === ANA ? "Ana Lima" : undefined),
      readAt: () => Date.parse("2026-12-10T10:05:00Z"),
    };
    const CY = "c1000000-0000-4000-8000-000000000003";
    const messages = [
      row(1, { sender_id: BEN }),
      row(2),
      row(3, { sender_id: null, author_name: "Dee Park" }),
      row(9, { sender_id: CY }),
    ].map(({ message }) => message);
    const sees = async (
      on: DrawnAuthor["on"],
      messageId: string,
      drawn: string,
    ) => {
      const before = (await said()).length;
      const { checks } = opened({
        messages: () => messages,
        names: () => [{ on, messageId, drawn }],
        roster,
      });
      checks.changed();
      await after(2_000);
      checks.stop();
      return (await said()).slice(before).map(([, code]) => code);
    };
    for (const on of ["message", "quote"] as const) {
      expect(await sees(on, "m2", memberFallbackLabel(ANA))).toEqual([on]);
      expect(await sees(on, "m3", UNKNOWN_MEMBER_LABEL)).toEqual([on]);
      expect(await sees(on, "m9", memberFallbackLabel(CY))).toEqual([on]);

      expect(await sees(on, "m1", memberFallbackLabel(BEN))).toEqual([]);
      expect(await sees(on, "m2", "Ana Lima")).toEqual([]);
      // No longer loaded, so nobody can say whose it is.
      expect(await sees(on, "m0", memberFallbackLabel(ANA))).toEqual([]);
    }
  });

  it("does nothing once it is left, behind another app, or with nothing recording", async () => {
    const { checks, reads } = opened({
      rows: vi.fn(() => [row(2), row(1)]),
      place: vi.fn<ChatReads["place"]>((_id, found) => found(LOST)),
    });
    const nothing = async () => {
      await after(5_000);
      expect(reads.rows).not.toHaveBeenCalled();
      expect(reads.place).not.toHaveBeenCalled();
    };
    recorded.recorder.away();
    checks.sent("c-1");
    checks.changed();
    await nothing();
    setRecorder(null);
    recorded.recorder.back();
    checks.sent("c-1");
    checks.changed();
    await nothing();
    setRecorder(recorded.recorder);
    checks.sent("c-1");
    checks.changed();
    checks.stop();
    checks.sent("c-1");
    checks.changed();
    recorded.recorder.away();
    recorded.recorder.back();
    await nothing();
  });

  it("looks at what came while the app was behind another, once it is back", async () => {
    let rows = [row(1)];
    const { checks } = opened({ rows: () => rows });
    checks.changed();
    await after(1_000);
    recorded.recorder.away();
    rows = [row(1), row(1)];
    checks.changed();
    await after(60_000);
    recorded.recorder.back();
    await after(2_000);
    expect(await said()).toEqual([["messages-in-order", "twice"]]);
  });

  it("keeps every error to itself, and tells the first", async () => {
    const wrong = () => {
      throw new Error("broken");
    };
    const { checks } = opened({ rows: wrong, names: wrong, place: wrong });
    checks.sent("c-1");
    checks.changed();
    await after(5_000);
    const late = opened({ scrolling: wrong });
    late.checks.changed();
    await after(5_000);
    expect(recorded.broke).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: "broken" }),
    );
    expect(await said()).toEqual([]);
  });
});
