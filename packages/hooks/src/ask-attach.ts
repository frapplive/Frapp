import { useMemo, useState } from "react";
import { formatEventRelativeWhen } from "@repo/formatting";
import {
  ASK_ATTACHED_KINDS,
  ASK_ATTACHED_MAX,
  isDirectChannel,
  isModuleEnabled,
  type AskAttachedKind,
  type AskAttachedShown,
} from "@repo/validation";
import { asRows } from "./chapter-channels";
import { taskDueLine } from "./task-card";
import { useCurrentChapter } from "./use-chapters";
import { useChannels } from "./use-chat";
import { useEvent, useEvents } from "./use-events";
import { useTask, useTasks } from "./use-tasks";

/**
 * What Ask's field carries with a question (Paul, 2026-12-19: "attach chats
 * or events as they want"): the record the page or screen opened Ask beside
 * first (#7997), then what the field's + attached. Web's field and the
 * phone's both keep their chips here, so the two can't drift.
 *
 * - The opened record rides along with each question until its X, and a
 *   new one brings a chip back, as the web panel's chip always has.
 * - What the + attached goes with the question it was attached to.
 * - At most {@link ASK_ATTACHED_MAX}: the + says so once the field is full.
 */
export function useAskAttachments(opened: AskAttachedShown | null) {
  const [picked, setPicked] = useState<readonly AskAttachedShown[]>([]);
  const [dropped, setDropped] = useState<string | null>(null);
  const openedKey = opened ? attachedKey(opened) : null;
  // Opening another record clears the X, so coming back to the first one
  // brings its chip back (state from the previous render, as React's
  // "storing information from previous renders" does).
  const [seenKey, setSeenKey] = useState(openedKey);
  if (openedKey !== seenKey) {
    setSeenKey(openedKey);
    if (openedKey !== null && openedKey !== dropped) setDropped(null);
  }
  const openChip = opened && openedKey !== dropped ? opened : null;
  const chips = useMemo(
    () =>
      [
        ...(openChip ? [openChip] : []),
        ...picked.filter(
          (chip) => !openChip || attachedKey(chip) !== attachedKey(openChip),
        ),
      ].slice(0, ASK_ATTACHED_MAX),
    [openChip, picked],
  );
  const full = chips.length >= ASK_ATTACHED_MAX;
  return {
    chips,
    full,
    /** Whether this record is already on the field. */
    has: (record: AskAttached) =>
      chips.some((chip) => attachedKey(chip) === attachedKey(record)),
    add: (record: AskAttachedShown) => {
      if (full || chips.some((c) => attachedKey(c) === attachedKey(record))) {
        return;
      }
      setPicked((now) => [...now, record]);
    },
    remove: (record: AskAttached) => {
      const key = attachedKey(record);
      if (openChip && attachedKey(openChip) === key) setDropped(key);
      setPicked((now) => now.filter((chip) => attachedKey(chip) !== key));
    },
    /** The question went: what the + attached goes with it. */
    sent: () => setPicked([]),
  };
}

type AskAttached = Pick<AskAttachedShown, "kind" | "id">;

/**
 * The record Ask was opened on (#7997): the page beside web's panel, or the
 * screen whose ⋯ opened the phone's, named once it is read as the member,
 * as the field's first chip. Each app works out which record is open; this
 * names it, the same way in both. A direct conversation has none: its
 * stored name is its members' ids, and the server reads none for one.
 */
export function useAskOpenedRecord(
  opened: AskAttached | null,
): AskAttachedShown | null {
  const eventId = opened?.kind === "event" ? opened.id : "";
  const taskId = opened?.kind === "task" ? opened.id : "";
  const channelId = opened?.kind === "channel" ? opened.id : "";
  const event = useEvent(eventId);
  const task = useTask(taskId);
  const channels = useChannels({ enabled: !!channelId });
  if (eventId) {
    const name = event.data?.name;
    return name ? { kind: "event", id: eventId, name } : null;
  }
  if (taskId) {
    // The task read's schema is loose here, as elsewhere (`chat/task-card`).
    const title = (task.data as { title?: string } | undefined)?.title;
    return title ? { kind: "task", id: taskId, name: title } : null;
  }
  if (channelId) {
    const channel = asRows<ChannelRow>(channels.data).find(
      (each) => each.id === channelId,
    );
    // The chip draws the channel's symbol, so the name goes without its #.
    return channel && !isDirectChannel(channel)
      ? { kind: "channel", id: channelId, name: channel.name }
      : null;
  }
  return null;
}

/** One record's key among the chips. */
export function attachedKey(record: AskAttached): string {
  return `${record.kind}:${record.id}`;
}

/** The chapter module each kind lives in; a chat is always there. */
const ATTACH_MODULE: Record<AskAttachedKind, string | null> = {
  channel: null,
  event: "events",
  task: "tasks",
};

/**
 * What the + offers: Chat, and Event and Task while the chapter has those
 * parts of the app on (the server reads none of a part that is off).
 */
export function useAskAttachKinds(): readonly AskAttachedKind[] {
  const modules = useCurrentChapter().data?.enabled_modules;
  return useMemo(
    () =>
      ASK_ATTACHED_KINDS.filter((kind) => {
        const key = ATTACH_MODULE[kind];
        return key === null || isModuleEnabled(modules, key);
      }),
    [modules],
  );
}

/** A record the + offers, as its picker lists it. */
export interface AskAttachChoice extends AskAttachedShown {
  /** The line under its name: an event's day and time, a task's due line. */
  detail: string | null;
  /** An event's group: still to come, or already past. */
  section: "coming" | "earlier" | null;
}

/**
 * What the + offers for one kind (its picker's search narrows them, by the
 * rule every picker matches by): the member's channels (never a direct message, which Frapp Intelligence never
 * reads), the events their calendar shows (coming up first, soonest first,
 * then earlier ones, latest first), or the tasks they can open (open ones
 * first, soonest due). Each list is read only while its picker is open.
 */
export function useAskAttachChoices(
  kind: AskAttachedKind | null,
  now: Date = new Date(),
): { rows: AskAttachChoice[]; loading: boolean } {
  const channels = useChannels({ enabled: kind === "channel" });
  const events = useEvents({ enabled: kind === "event" });
  const tasks = useTasks({ enabled: kind === "task" });
  const source =
    kind === "channel" ? channels : kind === "event" ? events : tasks;
  // To the minute, so a list isn't remade on every draw.
  const at = Math.floor(now.getTime() / 60_000) * 60_000;
  const rows = useMemo(() => {
    if (kind === null) return [];
    return kind === "channel"
      ? channelChoices(channels.data)
      : kind === "event"
        ? eventChoices(events.data, new Date(at))
        : taskChoices(tasks.data, new Date(at));
  }, [kind, channels.data, events.data, tasks.data, at]);
  return { rows, loading: kind !== null && source.isPending };
}

interface ChannelRow {
  id: string;
  name: string;
  type: string;
  is_audit_log?: boolean | null;
}

export function channelChoices(data: unknown): AskAttachChoice[] {
  return asRows<ChannelRow>(data)
    .filter((channel) => !isDirectChannel(channel) && !channel.is_audit_log)
    .map((channel) => ({
      kind: "channel" as const,
      id: channel.id,
      name: channel.name,
      detail: null,
      section: null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

type EventRow = Parameters<typeof formatEventRelativeWhen>[0] & {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
};

export function eventChoices(data: unknown, now: Date): AskAttachChoice[] {
  const at = now.getTime();
  const rows = asRows<EventRow>(data).map((event) => ({
    event,
    // Still to come while it hasn't ended.
    coming: Date.parse(event.end_time) >= at,
    start: Date.parse(event.start_time),
  }));
  const coming = rows
    .filter((row) => row.coming)
    .sort((a, b) => a.start - b.start);
  const earlier = rows
    .filter((row) => !row.coming)
    .sort((a, b) => b.start - a.start);
  return [...coming, ...earlier].map(({ event, coming: ahead }) => ({
    kind: "event" as const,
    id: event.id,
    name: event.name,
    detail: formatEventRelativeWhen(event, now),
    section: ahead ? ("coming" as const) : ("earlier" as const),
  }));
}

interface TaskRow {
  id: string;
  title: string;
  status?: Parameters<typeof taskDueLine>[1];
  due_at?: string | null;
  due_date?: string | null;
}

export function taskChoices(data: unknown, now: Date): AskAttachChoice[] {
  const due = (task: TaskRow) => task.due_at ?? task.due_date ?? null;
  const when = (task: TaskRow) => {
    const at = due(task);
    return at ? Date.parse(at) : Number.POSITIVE_INFINITY;
  };
  const open = (task: TaskRow) => task.status !== "COMPLETED";
  return asRows<TaskRow>(data)
    .slice()
    .sort((a, b) => Number(open(b)) - Number(open(a)) || when(a) - when(b))
    .map((task) => ({
      kind: "task" as const,
      id: task.id,
      name: task.title,
      detail: taskDueLine(due(task), task.status ?? null, now)?.text ?? null,
      section: null,
    }));
}
