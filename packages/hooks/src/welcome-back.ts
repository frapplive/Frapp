/**
 * Welcome back (Cutover 4.6, #6564; `M-Phone` 3 to 5, `N-PhoneStates` "Back
 * after 41 days", the "Jordan, new phone" lane of `O-Paths`): the rules both
 * apps read when an account that already has a chapter signs in on a phone
 * or a browser that has never held it.
 *
 * Pure, so web's `apps/web/frapp/onboarding/welcome-back/` and the phone's
 * `apps/mobile/frapp/onboarding/welcome-back/` decide alike. Each app keeps
 * its own memory of the accounts it has held (the phone's AsyncStorage, the
 * browser's localStorage); this module only reads and writes the list.
 *
 * - Never for a brand-new member: joining's welcome (`join-steps.ts`) marks
 *   the account held, and a chapter founded after this sign-in is the
 *   founder's own, not a return.
 * - Never a front door: that shows once per person (2026-12-01).
 * - Only on a sign-in that is new: a phone or browser that has held the
 *   account since before this rule shipped has an older session, so it is
 *   marked held without a word.
 */

import type { SignedInDevice } from "./signed-in-devices";
import { formatDayWord, formatDueDate, selectNextTask } from "./up-next";
import { records } from "./narrow";
import { WELCOME_BACK_WORDS } from "@repo/validation";

/** How recent this device's sign-in must be for Welcome back to show. */
export const WELCOME_BACK_FRESH_MS = 24 * 60 * 60 * 1000;

/** Away this many days or more: the long-away variant ("Back after 41 days"). */
export const LONG_AWAY_DAYS = 30;

/**
 * How long the gate waits on the reads Welcome back needs (the viewer's
 * `users.id`, the devices list) before it lets the member in without it,
 * as What's new waits on the account (`WHATS_NEW_ACCOUNT_WAIT_MS`). Welcome
 * back never blocks entry: a member it gave up on is asked again on the
 * next launch.
 */
export const WELCOME_BACK_WAIT_MS = 4000;

/** How many accounts a device remembers having held; the oldest drop off. */
export const HELD_ACCOUNTS_MAX = 20;

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

/** The stored list of accounts this device has held, read leniently. */
export function readHeldAccounts(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string" && !!id)
      : [];
  } catch {
    return [];
  }
}

/** The list with `userId` added last, capped at `HELD_ACCOUNTS_MAX`. */
export function withHeldAccount(
  held: readonly string[],
  userId: string,
): string[] {
  const rest = held.filter((id) => id !== userId);
  return [...rest, userId].slice(-HELD_ACCOUNTS_MAX);
}

/**
 * What the gate makes of Welcome back:
 * - `deciding`: a read it needs has not answered yet. The gate holds, for
 *   `WELCOME_BACK_WAIT_MS` at most.
 * - `due`: show it before the app.
 * - `not-due`: straight in.
 */
export type WelcomeBackGate = "deciding" | "due" | "not-due";

export type WelcomeBackDecision = {
  gate: WelcomeBackGate;
  /**
   * Write the account to this device's memory now, so the question is never
   * asked again here: it is settled for good (already held, an old session,
   * a chapter the member founded on this sign-in).
   */
  remember: boolean;
  /**
   * Not-due only because a read failed, went offline or took too long: the
   * member goes in now and is asked again next launch. Once given up, the
   * gate keeps the answer for the visit, so a read that answers late never
   * pulls the member out of the app.
   */
  gaveUp?: true;
};

const DECIDING: WelcomeBackDecision = { gate: "deciding", remember: false };
const GAVE_UP: WelcomeBackDecision = {
  gate: "not-due",
  remember: false,
  gaveUp: true,
};

/** This device's own row in the devices list. */
export function thisDevice(
  devices: readonly SignedInDevice[] | undefined,
): SignedInDevice | null {
  return devices?.find((device) => device.current) ?? null;
}

/**
 * Whether Welcome back shows on this device, before the app opens. Asked
 * after the chapter is chosen and its own questions (Terms, access, joining's
 * welcome) are answered, so it is always about the chapter being opened.
 */
export function welcomeBackDecision({
  held,
  userId,
  userFailed = false,
  devices,
  devicesFailed,
  waited = false,
  chapterCreatedAt,
  now = new Date(),
}: {
  /** This device's memory; undefined while it is still being read. */
  held: readonly string[] | undefined;
  /** The viewer's `users.id`; null until it is known. */
  userId: string | null;
  /** The `/v1/users/me` read failed or is paused offline. */
  userFailed?: boolean;
  /** `useSignedInDevices`' answer. */
  devices: readonly SignedInDevice[] | undefined;
  /** The devices read failed or is paused offline. */
  devicesFailed: boolean;
  /** `WELCOME_BACK_WAIT_MS` has passed with a read still unanswered. */
  waited?: boolean;
  /** When the chapter being opened was created. */
  chapterCreatedAt: string | null | undefined;
  now?: Date;
}): WelcomeBackDecision {
  // A read that fails, is paused offline or is slow never holds the app:
  // straight in, asked again next launch.
  if (held === undefined) return waited ? GAVE_UP : DECIDING;
  if (!userId) return waited || userFailed ? GAVE_UP : DECIDING;
  if (held.includes(userId)) return { gate: "not-due", remember: false };
  if (devices === undefined) {
    return waited || devicesFailed ? GAVE_UP : DECIDING;
  }
  const signedInAt = Date.parse(thisDevice(devices)?.signed_in_at ?? "");
  // No sign-in time (a session from before signed-in devices began) or an
  // old one: this device has held the account all along.
  if (!Number.isFinite(signedInAt)) return { gate: "not-due", remember: true };
  if (now.getTime() - signedInAt > WELCOME_BACK_FRESH_MS) {
    return { gate: "not-due", remember: true };
  }
  // A chapter created after this sign-in is one the member just founded.
  const created = Date.parse(chapterCreatedAt ?? "");
  if (Number.isFinite(created) && created >= signedInAt) {
    return { gate: "not-due", remember: true };
  }
  return { gate: "due", remember: false };
}

/**
 * When the member was last here before this device: the newest use of any
 * of their other devices. The API keeps each app's last day
 * (`member_app_seen`) but serves it to no client, so the devices list stands
 * in for it; a member with no other device still signed in has no answer.
 */
export function awaySince(
  devices: readonly SignedInDevice[] | undefined,
): string | null {
  let newest: { at: number; iso: string } | null = null;
  for (const device of devices ?? []) {
    if (device.current || !device.last_seen_at) continue;
    const at = Date.parse(device.last_seen_at);
    if (!Number.isFinite(at)) continue;
    if (!newest || at > newest.at) newest = { at, iso: device.last_seen_at };
  }
  return newest?.iso ?? null;
}

/** Whole days between `since` and `now`; null without a `since`. */
export function daysAway(
  since: string | null,
  now: Date = new Date(),
): number | null {
  if (!since) return null;
  const at = Date.parse(since);
  if (!Number.isFinite(at)) return null;
  return Math.max(0, Math.floor((now.getTime() - at) / DAY_MS));
}

/** Whether a member away `days` gets the long-away variant. */
export function isLongAway(days: number | null): days is number {
  return days !== null && days >= LONG_AWAY_DAYS;
}

/** How many members joined after `since`, the viewer aside. */
export function newFacesSince(
  members: readonly { id: string; joined_at?: string | null }[],
  since: string | null,
  viewerMemberId: string | null | undefined,
): number {
  const from = Date.parse(since ?? "");
  if (!Number.isFinite(from)) return 0;
  return members.filter((member) => {
    if (member.id === viewerMemberId) return false;
    const joined = Date.parse(member.joined_at ?? "");
    return Number.isFinite(joined) && joined > from;
  }).length;
}

/** What came with the member, one chip each (`M-Phone` 3). */
export type WelcomeBackChip =
  "profile" | "photo-less-profile" | "channels" | "settings";

/** The chips, in the board's order, each only when there is something in it. */
export function welcomeBackChips({
  name,
  photo,
  channelCount,
  hasSettings,
}: {
  name: string | null | undefined;
  photo: string | null | undefined;
  channelCount: number;
  hasSettings: boolean;
}): WelcomeBackChip[] {
  const chips: WelcomeBackChip[] = [];
  if (name?.trim()) chips.push(photo ? "profile" : "photo-less-profile");
  if (channelCount > 0) chips.push("channels");
  if (hasSettings) chips.push("settings");
  return chips;
}

/** One row of the long-away card. */
export type CatchUpRow =
  | { kind: "announcements"; count: number; latest: string | null }
  | { kind: "events"; count: number; next: string | null }
  | { kind: "tasks"; count: number; due: string | null };

/**
 * A missed-things row's words and its aside, the same on both apps:
 * "6 announcements" with "Latest: Formal tickets", "2 events this week"
 * with the first one's day, "1 task for you" with the nearest due date.
 */
export function catchUpRowWords(row: CatchUpRow): [string, string | null] {
  if (row.kind === "announcements") {
    return [
      WELCOME_BACK_WORDS.announcements(row.count),
      row.latest ? WELCOME_BACK_WORDS.latest(row.latest) : null,
    ];
  }
  return row.kind === "events"
    ? [WELCOME_BACK_WORDS.events(row.count), row.next]
    : [WELCOME_BACK_WORDS.tasks(row.count), row.due];
}

function str(row: Record<string, unknown>, key: string): string | null {
  const raw = row[key];
  return typeof raw === "string" && raw.trim() ? raw : null;
}

/**
 * The long-away card's rows (`N-PhoneStates` "Back after 41 days"), from
 * reads both apps already make: the announcements channel's unread count and
 * latest message, the chapter's events starting this week, and the viewer's
 * open tasks. A row with nothing in it is left out.
 */
export function catchUpRows({
  announcements,
  events,
  tasks,
  viewerUserId,
  now = new Date(),
}: {
  announcements: { unread: number; latest: string | null } | null;
  events: unknown;
  tasks: unknown;
  viewerUserId: string | null;
  now?: Date;
}): CatchUpRow[] {
  const rows: CatchUpRow[] = [];
  if (announcements && announcements.unread > 0) {
    rows.push({
      kind: "announcements",
      count: announcements.unread,
      latest: announcements.latest?.trim() || null,
    });
  }

  const start = now.getTime();
  const week = records(events)
    .map((row) => ({
      name: str(row, "name"),
      at: Date.parse(str(row, "start_time") ?? ""),
    }))
    .filter(
      (event) =>
        event.name !== null &&
        Number.isFinite(event.at) &&
        event.at >= start &&
        event.at < start + WEEK_MS,
    )
    .sort((a, b) => a.at - b.at);
  if (week.length > 0) {
    const first = week[0]!;
    rows.push({
      kind: "events",
      count: week.length,
      next: `${first.name} · ${formatDayWord(new Date(first.at), now)}`,
    });
  }

  if (viewerUserId) {
    const open = records(tasks).filter(
      (row) =>
        str(row, "assignee_id") === viewerUserId &&
        (str(row, "status") ?? "TODO") !== "COMPLETED",
    );
    if (open.length > 0) {
      const next = selectNextTask(open, viewerUserId);
      rows.push({
        kind: "tasks",
        count: open.length,
        due: next ? formatDueDate(next.due_date, now) || null : null,
      });
    }
  }
  return rows;
}

/**
 * The member's other phone still signed in, for the card in the first
 * channel after Welcome back: the most recently used one.
 */
export function otherSignedInPhone(
  devices: readonly SignedInDevice[] | undefined,
): SignedInDevice | null {
  let best: SignedInDevice | null = null;
  for (const device of devices ?? []) {
    if (device.current || device.app !== "mobile") continue;
    const at = Date.parse(device.last_seen_at ?? "");
    const bestAt = Date.parse(best?.last_seen_at ?? "");
    if (!best || (Number.isFinite(at) && !(at <= bestAt))) best = device;
  }
  return best;
}
