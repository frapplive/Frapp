/**
 * The cache keeps a conversation oldest to newest by the instant each row was
 * written, whatever spelling its `created_at` arrived in and whichever writer
 * put it there (#7581). Paul's phone drew yesterday evening's message under
 * this morning's: the cache placed rows by comparing `created_at` as text,
 * and Postgres's text form (`2026-12-10 08:30:00+00`) sorts before the ISO
 * form (`2026-12-10T07:30:00+00:00`) on the same UTC date.
 *
 * The suite runs in America/Los_Angeles (the package's `test` script), so the
 * rows below straddle local midnight: 07:30Z is 11:30 PM on the 9th, 08:30Z
 * and later are the 10th.
 */

import { afterEach, describe, expect, test, vi } from "vitest";
import {
  cacheFromPage,
  emptyCache,
  mergeHeldPage,
  mergeServerRow,
  mergeServerRows,
  mergeSincePage,
  mergeUnheldRows,
  reconcileNewestPage,
  selectMessages,
  sentryCacheOrderReporter,
  setCacheOrderReporter,
  upsertOptimistic,
} from "./cache";
import { dayDividerLabel, decorateThread } from "./grouping";
import { compareInstants, instantMs, normalizeInstant } from "./instant-order";
import type { ChannelCache, ChatMessage, RawChatMessage } from "./types";
import { optimisticMessage } from "./types";

const YESTERDAY_EVENING_ISO = "2026-12-10T07:30:00.500123+00:00";
const TODAY_ONE_TEXT = "2026-12-10 08:30:00.1+00";
const TODAY_TWO_ISO = "2026-12-10T09:45:00.25+00:00";
const TODAY_THREE_TEXT = "2026-12-10 16:12:00+00";
const NOW = new Date("2026-12-10T20:00:00Z"); // noon on the 10th, Pacific

function row(id: string, created_at: string): RawChatMessage {
  return {
    id,
    channel_id: "c1",
    sender_id: "u1",
    content: id,
    created_at,
    client_message_id: `cm-${id}`,
  };
}

const ROWS = [
  row("yesterday", YESTERDAY_EVENING_ISO),
  row("today-1", TODAY_ONE_TEXT),
  row("today-2", TODAY_TWO_ISO),
  row("today-3", TODAY_THREE_TEXT),
];
const ASCENDING = ["yesterday", "today-1", "today-2", "today-3"];

function ids(cache: ChannelCache): string[] {
  return selectMessages(cache).map((m) => m.id);
}

function dayLines(messages: ChatMessage[]): string[] {
  return decorateThread(
    messages.map((message) => ({ message, visibility: "visible" as const })),
  )
    .filter((d) => d.startsDay)
    .map((d) => dayDividerLabel(d.row.message.created_at, NOW));
}

afterEach(() => setCacheOrderReporter(null));

describe("normalizeInstant", () => {
  test("rewrites Postgres's text form to ISO, keeping microseconds", () => {
    expect(normalizeInstant("2026-12-10 06:43:00.123456+00")).toBe(
      "2026-12-10T06:43:00.123456+00:00",
    );
    expect(normalizeInstant("2026-12-10 06:43:00-0500")).toBe(
      "2026-12-10T06:43:00-05:00",
    );
    expect(normalizeInstant("2026-12-10 06:43:00Z")).toBe(
      "2026-12-10T06:43:00Z",
    );
  });

  test("leaves ISO and unreadable text as it is", () => {
    expect(normalizeInstant(YESTERDAY_EVENING_ISO)).toBe(YESTERDAY_EVENING_ISO);
    expect(normalizeInstant("2026-12-10T06:43:00.1Z")).toBe(
      "2026-12-10T06:43:00.1Z",
    );
    expect(normalizeInstant("not a time")).toBe("not a time");
  });
});

describe("compareInstants", () => {
  test("orders by instant, not text, across spellings and offsets", () => {
    // As text, the space form sorts first; as instants it is an hour later.
    expect(TODAY_ONE_TEXT < YESTERDAY_EVENING_ISO).toBe(true);
    expect(
      compareInstants(TODAY_ONE_TEXT, YESTERDAY_EVENING_ISO),
    ).toBeGreaterThan(0);
    expect(
      compareInstants("2026-12-10T03:00:00-05:00", "2026-12-10T07:59:59Z"),
    ).toBeGreaterThan(0);
  });

  test("tells microseconds apart inside one millisecond", () => {
    expect(
      compareInstants(
        "2026-12-10T00:00:00.123400Z",
        "2026-12-10T00:00:00.1235+00",
      ),
    ).toBeLessThan(0);
    expect(
      compareInstants("2026-12-10T00:00:00.123Z", "2026-12-10 00:00:00.123+00"),
    ).toBe(0);
  });

  test("sorts an unreadable time last", () => {
    expect(instantMs("garbage")).toBe(Number.POSITIVE_INFINITY);
    expect(compareInstants("garbage", TODAY_TWO_ISO)).toBeGreaterThan(0);
  });
});

describe("every writer keeps the cache ascending, with Yesterday then Today", () => {
  const orders: Array<[string, RawChatMessage[]]> = [
    ["ascending", ROWS],
    ["descending (a newest-first page)", [...ROWS].reverse()],
    ["shuffled", [ROWS[2]!, ROWS[0]!, ROWS[3]!, ROWS[1]!]],
  ];

  test.each(orders)("a page built from rows arriving %s", (_, rows) => {
    const cache = cacheFromPage(rows, []);
    expect(cache.order).toEqual(ASCENDING);
    const messages = selectMessages(cache);
    expect(dayLines(messages)).toEqual(["Yesterday", "Today"]);
    // Every row is ISO once it is in the cache, so Hermes can parse it.
    for (const m of messages) expect(m.created_at).toContain("T");
  });

  test("Realtime INSERTs one by one, in either spelling", () => {
    let cache = emptyCache();
    for (const r of [ROWS[1]!, ROWS[3]!, ROWS[0]!, ROWS[2]!]) {
      cache = mergeServerRow(cache, r);
    }
    expect(cache.order).toEqual(ASCENDING);
  });

  test("a Realtime UPDATE that changes a held row's time moves it", () => {
    let cache = cacheFromPage(ROWS, []);
    cache = mergeServerRow(cache, row("yesterday", "2026-12-10 17:00:00+00"));
    expect(cache.order).toEqual(["today-1", "today-2", "today-3", "yesterday"]);
  });

  test("an older page merged under the newest one", () => {
    const newest = cacheFromPage(ROWS.slice(1), []);
    const { cache } = mergeUnheldRows(newest, [ROWS[0]!], []);
    expect(cache.order).toEqual(ASCENDING);
  });

  test("a since= page after a reconnect", () => {
    const held = cacheFromPage(ROWS.slice(0, 2), []);
    const cache = mergeSincePage(held, [ROWS[3]!, ROWS[2]!], 50);
    expect(cache.order).toEqual(ASCENDING);
  });

  test("a refetched newest page keeps a held newer row in its place", () => {
    // The cache holds a live arrival in the text form; the page that lands
    // under it ends at today-2. The kept row goes after the page, sorted.
    const current = cacheFromPage([ROWS[3]!, ROWS[0]!], []);
    const fresh = cacheFromPage(ROWS.slice(0, 3), []);
    expect(reconcileNewestPage(current, fresh).order).toEqual(ASCENDING);
  });

  test("a refetched newest page sorts the newer rows it keeps among themselves", () => {
    const later = row("today-4", "2026-12-10T18:00:00Z");
    // A cache some earlier writer left out of order: today-4 above today-3.
    const current: ChannelCache = {
      ...cacheFromPage([later, ROWS[3]!], []),
      order: ["today-4", "today-3"],
    };
    const fresh = cacheFromPage(ROWS.slice(0, 3), []);
    expect(reconcileNewestPage(current, fresh).order).toEqual([
      ...ASCENDING,
      "today-4",
    ]);
  });

  test("an optimistic send, then its confirmation", () => {
    let cache = cacheFromPage(ROWS.slice(0, 3), []);
    const pending = {
      ...optimisticMessage({
        clientMessageId: "cm-today-3",
        channelId: "c1",
        senderId: "u1",
        content: "today-3",
      }),
      created_at: "2026-12-10T16:11:59.000Z",
    };
    cache = upsertOptimistic(cache, pending);
    expect(cache.order.at(-1)).toBe("cm-today-3");
    cache = mergeServerRow(cache, ROWS[3]!);
    expect(cache.order).toEqual(ASCENDING);
  });

  test("an outbox hydrate and a first-paint seed under a fetched page", () => {
    // The outbox writes its queued row first; the seed (first-paint-cache)
    // then merges a kept tail onto it; the newest page lands over both.
    const queued = {
      ...optimisticMessage({
        clientMessageId: "queued",
        channelId: "c1",
        senderId: "u1",
        content: "queued",
      }),
      created_at: "2026-12-10T19:00:00.000Z",
    };
    const outbox = upsertOptimistic(emptyCache(), queued);
    const seeded = mergeServerRows(outbox, [ROWS[2]!, ROWS[0]!, ROWS[1]!]);
    expect(seeded.order).toEqual([...ASCENDING.slice(0, 3), "queued"]);
    const fresh = cacheFromPage([...ROWS].reverse(), []);
    expect(reconcileNewestPage(seeded, fresh).order).toEqual([
      ...ASCENDING,
      "queued",
    ]);
  });
});

describe("selectMessages checks the order it draws", () => {
  const scrambled = (): ChannelCache => {
    const cache = cacheFromPage(ROWS, []);
    return { ...cache, order: ["today-1", "today-2", "today-3", "yesterday"] };
  };

  test("draws a cache left out of order sorted, and reports it once per channel", () => {
    const reporter = vi.fn();
    setCacheOrderReporter(reporter);
    expect(ids(scrambled())).toEqual(ASCENDING);
    expect(ids(scrambled())).toEqual(ASCENDING);
    expect(reporter).toHaveBeenCalledTimes(1);
    expect(reporter).toHaveBeenCalledWith({ channelId: "c1", misplaced: 1 });
  });

  test("reports nothing for an ordered cache", () => {
    const reporter = vi.fn();
    setCacheOrderReporter(reporter);
    expect(ids(cacheFromPage(ROWS, []))).toEqual(ASCENDING);
    expect(reporter).not.toHaveBeenCalled();
  });

  test("keeps rows at the same instant in the order the cache holds them", () => {
    const a = row("a", "2026-12-10T10:00:00Z");
    const b = row("b", "2026-12-10 10:00:00+00");
    const early = row("early", "2026-12-10T09:00:00Z");
    const cache = cacheFromPage([a, b, early], []);
    expect(ids({ ...cache, order: ["b", "a", "early"] })).toEqual([
      "early",
      "b",
      "a",
    ]);
  });

  test("a reporter that throws still gets the member their list", () => {
    setCacheOrderReporter(() => {
      throw new Error("sentry down");
    });
    expect(ids(scrambled())).toEqual(ASCENDING);
  });
});

test("the Sentry reporter sends ids and a count, never content", () => {
  const sentry = { addBreadcrumb: vi.fn(), captureMessage: vi.fn() };
  sentryCacheOrderReporter(sentry)({ channelId: "c1", misplaced: 2 });
  expect(sentry.addBreadcrumb).toHaveBeenCalledWith(
    expect.objectContaining({ data: { channel_id: "c1", misplaced: 2 } }),
  );
  expect(sentry.captureMessage).toHaveBeenCalledWith(
    "Chat: message cache out of order",
    expect.objectContaining({
      fingerprint: ["chat-cache-order"],
      extra: { channel_id: "c1", misplaced: 2 },
    }),
  );
});

describe("review cases (#7581)", () => {
  test("rows with different offsets are placed by instant through a writer", () => {
    // As text, the -05:00 row sorts first; it is a minute later.
    const cache = cacheFromPage(
      [
        row("later", "2026-12-10T03:00:00-05:00"),
        row("earlier", "2026-12-10T07:59:00Z"),
      ],
      [],
    );
    expect(cache.order).toEqual(["earlier", "later"]);
  });

  test("a newer edit in Postgres's text form is taken over an older ISO one", () => {
    const held = cacheFromPage(
      [
        {
          ...row("m", TODAY_TWO_ISO),
          content: "first",
          edited_at: "2026-12-10T08:00:00+00:00",
        },
      ],
      [],
    );
    const next = mergeHeldPage(held, [
      {
        ...row("m", TODAY_TWO_ISO),
        content: "second",
        edited_at: "2026-12-10 09:00:00+00",
      },
    ]);
    expect(selectMessages(next)[0]!.content).toBe("second");
  });

  test("a send confirmed earlier than the device clock said moves up", () => {
    let cache = cacheFromPage([ROWS[0]!, ROWS[1]!], []);
    // The phone's clock ran fast: it stamped the send after today-2.
    cache = upsertOptimistic(cache, {
      ...optimisticMessage({
        clientMessageId: "cm-today-2",
        channelId: "c1",
        senderId: "u1",
        content: "x",
      }),
      created_at: "2026-12-10T10:30:00.000Z",
    });
    cache = mergeServerRow(cache, ROWS[3]!);
    expect(cache.order).toEqual([
      "yesterday",
      "today-1",
      "cm-today-2",
      "today-3",
    ]);
    cache = mergeServerRow(cache, ROWS[2]!);
    expect(cache.order).toEqual(ASCENDING);
  });

  test("a queued send upserted again keeps its place", () => {
    const send = (created_at: string) => ({
      ...optimisticMessage({
        clientMessageId: "queued",
        channelId: "c1",
        senderId: "u1",
        content: "q",
      }),
      _status: "failed" as const,
      created_at,
    });
    let cache = upsertOptimistic(
      cacheFromPage([ROWS[0]!], []),
      send("2026-12-10T08:00:00.000Z"),
    );
    cache = mergeServerRows(cache, [ROWS[1]!, ROWS[2]!]);
    // The channel reopens: the outbox hydrate stamps the row with now.
    cache = upsertOptimistic(cache, send("2026-12-10T19:00:00.000Z"));
    expect(cache.order).toEqual(["yesterday", "queued", "today-1", "today-2"]);
    expect(cache.byId.queued!.created_at).toBe("2026-12-10T08:00:00.000Z");
  });

  test("a page holding an unreadable time still keeps the live rows newer than it", () => {
    const current = cacheFromPage([ROWS[3]!], []);
    const fresh = cacheFromPage(
      [ROWS[0]!, ROWS[1]!, row("odd", "not a time")],
      [],
    );
    expect(reconcileNewestPage(current, fresh).order).toEqual([
      "yesterday",
      "today-1",
      "today-3",
      "odd",
    ]);
  });
});

describe("batch merge ordering and tie-breaking", () => {
  test("places held rows before equal-instant incoming rows and preserves arrival order among incoming ties", () => {
    const held = cacheFromPage(
      [
        row("held-1", "2026-12-10T10:00:00.000Z"),
        row("held-2", "2026-12-10 10:00:00.000+00"),
      ],
      [],
    );
    const next = mergeServerRows(held, [
      row("in-a", "2026-12-10T10:00:00+00:00"),
      row("in-b", "2026-12-10 10:00:00+00"),
      row("earlier", "2026-12-10T09:59:59.999999Z"),
    ]);
    expect(next.order).toEqual([
      "earlier",
      "held-1",
      "held-2",
      "in-a",
      "in-b",
    ]);
  });

  test("repositions already-held rows whose created_at changed in a batch merge", () => {
    const held = cacheFromPage(ROWS, []);
    const next = mergeServerRows(held, [
      row("yesterday", "2026-12-10 17:00:00+00"),
      row("today-3", "2026-12-10T07:00:00Z"),
    ]);
    expect(next.order).toEqual([
      "today-3",
      "today-1",
      "today-2",
      "yesterday",
    ]);
  });

  test("reuses order array when batch updates held rows without changing their instant", () => {
    const held = cacheFromPage(ROWS, []);
    const next = mergeHeldPage(held, [
      {
        ...row("today-1", "2026-12-10T08:30:00.100000+00:00"),
        content: "edited",
        edited_at: "2026-12-10T09:00:00Z",
      },
    ]);
    expect(next.order).toBe(held.order);
    expect(next.byId["today-1"]?.content).toBe("edited");
  });

  test("emits duplicate server IDs once at their final timestamp", () => {
    const held = cacheFromPage([ROWS[0]!, ROWS[2]!], []);
    const next = mergeServerRows(held, [
      row("dup", "2026-12-10T08:00:00Z"),
      row("today-1", TODAY_ONE_TEXT),
      row("dup", "2026-12-10T15:00:00Z"),
    ]);
    expect(next.order).toEqual([
      "yesterday",
      "today-1",
      "today-2",
      "dup",
    ]);
  });

  test("orders unreadable timestamps last with held before incoming in batch merges", () => {
    const held = cacheFromPage(
      [ROWS[0]!, row("held-odd", "not a time")],
      [],
    );
    const next = mergeServerRows(held, [
      row("in-odd-1", "still not a time"),
      ROWS[1]!,
      row("in-odd-2", "nope"),
    ]);
    expect(next.order).toEqual([
      "yesterday",
      "today-1",
      "held-odd",
      "in-odd-1",
      "in-odd-2",
    ]);
  });
});
