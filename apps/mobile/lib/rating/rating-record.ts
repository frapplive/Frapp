import AsyncStorage from "@react-native-async-storage/async-storage";
import { OUTBOX_ANALYTICS_EVENTS } from "@repo/chat-core/outbox-analytics";
import { RATING_RULE, phoneDay, type RatingRecord } from "./rating-rule";

/** Where the phone keeps its {@link RatingRecord}. */
export const RATING_STORAGE_KEY = "frapp.mobile.rating";

const EMPTY: RatingRecord = {
  userId: null,
  days: [],
  messages: 0,
  failedAt: null,
  crashedAt: null,
  askedAt: null,
};

const time = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

function parse(raw: string | null): RatingRecord {
  if (!raw) return EMPTY;
  try {
    const kept = JSON.parse(raw) as Partial<
      Record<keyof RatingRecord, unknown>
    >;
    return {
      userId: typeof kept.userId === "string" ? kept.userId : null,
      days: Array.isArray(kept.days)
        ? kept.days.filter((day) => typeof day === "string")
        : [],
      messages: time(kept.messages) ?? 0,
      failedAt: time(kept.failedAt),
      crashedAt: time(kept.crashedAt),
      askedAt: time(kept.askedAt),
    };
  } catch {
    return EMPTY;
  }
}

let record: RatingRecord | null = null;
let reading: Promise<void> | null = null;

/** Reads storage once. A read that fails leaves `record` null and is tried again. */
async function hydrate(): Promise<void> {
  if (record) return;
  reading ??= AsyncStorage.getItem(RATING_STORAGE_KEY)
    .then((raw) => {
      record = parse(raw);
    })
    .catch(() => undefined)
    .finally(() => {
      reading = null;
    });
  await reading;
}

/**
 * Changes the record. Nothing is written over a record that couldn't be read,
 * because it may hold when they were last asked.
 */
async function change(
  next: (before: RatingRecord) => RatingRecord,
): Promise<void> {
  await hydrate();
  if (!record) return;
  const after = next(record);
  if (after === record) return;
  record = after;
  try {
    await AsyncStorage.setItem(RATING_STORAGE_KEY, JSON.stringify(after));
  } catch {
    // It holds until the app restarts.
  }
}

/** The record as `userId`'s: the days and messages of anyone else are dropped. */
function ofUser(before: RatingRecord, userId: string): RatingRecord {
  return before.userId === userId
    ? before
    : { ...before, userId, days: [], messages: 0 };
}

/** The record as it is now, or `null` when the phone can't read it. */
export async function readRatingRecord(
  userId: string,
): Promise<RatingRecord | null> {
  await hydrate();
  return record && ofUser(record, userId);
}

/** They have the app open today. */
export function noteDayUsed(userId: string): Promise<void> {
  const day = phoneDay(Date.now());
  return change((before) => {
    const mine = ofUser(before, userId);
    return mine.days.length >= RATING_RULE.daysUsed || mine.days.includes(day)
      ? mine
      : { ...mine, days: [...mine.days, day] };
  });
}

/** Something failed in front of them. */
export function noteFailure(): Promise<void> {
  return change((before) => ({ ...before, failedAt: Date.now() }));
}

/** The app crashed, or a screen broke. */
export function noteCrash(): Promise<void> {
  return change((before) => ({ ...before, crashedAt: Date.now() }));
}

/** The store was asked to show its prompt. */
export function noteAsked(): Promise<void> {
  return change((before) => ({ ...before, askedAt: Date.now() }));
}

const sendListeners = new Set<() => void>();

/** Calls `listener` each time a message of theirs reaches the server. */
export function onMessageSent(listener: () => void): () => void {
  sendListeners.add(listener);
  return () => {
    sendListeners.delete(listener);
  };
}

/** Reads a queued message's steps, as chat-core tells them (`ctx.track`). */
export function noteOutboxStep(event: string, userId: string): void {
  if (event === OUTBOX_ANALYTICS_EVENTS.confirmed) {
    void change((before) => {
      const mine = ofUser(before, userId);
      return mine.messages >= RATING_RULE.messages
        ? mine
        : { ...mine, messages: mine.messages + 1 };
    });
    for (const listener of sendListeners) listener();
  } else if (
    event === OUTBOX_ANALYTICS_EVENTS.failedTerminal ||
    event === OUTBOX_ANALYTICS_EVENTS.failedTransient ||
    event === OUTBOX_ANALYTICS_EVENTS.failedUpload
  ) {
    void noteFailure();
  }
}

let fromNotification = false;

/** A notification tapped outside the app brought it to the front. */
export function noteOpenedByNotification(): void {
  fromNotification = true;
}

/** The app went to the background, so the next open is its own. */
export function noteLeftApp(): void {
  fromNotification = false;
}

export const openedByNotification = (): boolean => fromNotification;

/** Test seam: a fresh process. */
export function resetRatingRecordForTests(): void {
  record = null;
  reading = null;
  fromNotification = false;
  sendListeners.clear();
}
