import AsyncStorage from "@react-native-async-storage/async-storage";
import { OUTBOX_ANALYTICS_EVENTS } from "@repo/chat-core/outbox-analytics";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  RATING_STORAGE_KEY,
  noteAsked,
  noteDayUsed,
  noteOutboxStep,
  onMessageSent,
  readRatingRecord,
  resetRatingRecordForTests,
} from "./rating-record";

const storage = vi.mocked(AsyncStorage);
let values: Map<string, string>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-01-20T18:00:00"));
  resetRatingRecordForTests();
  values = new Map();
  storage.getItem.mockImplementation(async (key) => values.get(key) ?? null);
  storage.setItem.mockImplementation(async (key, value) => {
    values.set(key, value);
  });
});
afterEach(() => {
  vi.useRealTimers();
});

const send = (userId = "me") =>
  noteOutboxStep(OUTBOX_ANALYTICS_EVENTS.confirmed, userId);

describe("what the phone remembers for the rating prompt (#9409)", () => {
  it("counts each day once, and keeps it past a restart", async () => {
    await noteDayUsed("me");
    await noteDayUsed("me");
    vi.setSystemTime(new Date("2027-01-21T00:05:00"));
    await noteDayUsed("me");
    resetRatingRecordForTests();
    expect((await readRatingRecord("me"))?.days).toHaveLength(2);
  });

  it("counts a message only once the server has it, and stops at five", async () => {
    noteOutboxStep(OUTBOX_ANALYTICS_EVENTS.queued, "me");
    expect((await readRatingRecord("me"))?.messages).toBe(0);
    for (let i = 0; i < 7; i++) send();
    await vi.advanceTimersByTimeAsync(0);
    expect((await readRatingRecord("me"))?.messages).toBe(5);
  });

  it("tells a listener of a message sent, not of one that failed", () => {
    const heard = vi.fn();
    const stop = onMessageSent(heard);
    noteOutboxStep(OUTBOX_ANALYTICS_EVENTS.failedTerminal, "me");
    expect(heard).not.toHaveBeenCalled();
    send();
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    send();
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it.each([
    OUTBOX_ANALYTICS_EVENTS.failedTerminal,
    OUTBOX_ANALYTICS_EVENTS.failedTransient,
    OUTBOX_ANALYTICS_EVENTS.failedUpload,
  ])("remembers a send that failed (%s)", async (step) => {
    noteOutboxStep(step, "me");
    await vi.advanceTimersByTimeAsync(0);
    expect((await readRatingRecord("me"))?.failedAt).toBe(Date.now());
  });

  it("starts another account's own count, and keeps the phone's last ask", async () => {
    await noteDayUsed("me");
    send();
    await noteAsked();
    expect(await readRatingRecord("someone-else")).toMatchObject({
      days: [],
      messages: 0,
      askedAt: Date.now(),
    });
  });

  it("writes nothing over a record it couldn't read, and reads again later", async () => {
    values.set(RATING_STORAGE_KEY, JSON.stringify({ askedAt: 1 }));
    storage.getItem.mockRejectedValueOnce(new Error("disk"));
    await noteDayUsed("me");
    expect(values.get(RATING_STORAGE_KEY)).toBe(JSON.stringify({ askedAt: 1 }));
    expect((await readRatingRecord("me"))?.askedAt).toBe(1);
  });

  it("starts over from a record that isn't one", async () => {
    values.set(RATING_STORAGE_KEY, "{");
    expect(await readRatingRecord("me")).toMatchObject({
      days: [],
      askedAt: null,
    });
  });
});
