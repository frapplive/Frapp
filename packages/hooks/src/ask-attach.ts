import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useMutation } from "@tanstack/react-query";
import { formatEventRelativeWhen } from "@repo/formatting";
import {
  ASK_ATTACH_COPY,
  ASK_ATTACHED_KINDS,
  ASK_ATTACHED_MAX,
  ASK_PHOTOS_MAX,
  isDirectChannel,
  isModuleEnabled,
  type AskAttachedKind,
  type AskAttachedShown,
} from "@repo/validation";
import { asRows } from "./chapter-channels";
import { taskDueLine } from "./task-card";
import { useCurrentChapter } from "./use-chapters";
import { useChannels } from "./use-chat";
import { useFrappClient } from "./use-frapp-client";
import { useEvent, useEvents } from "./use-events";
import { useTask, useTasks } from "./use-tasks";

/** What a field holds beside its words. A new object only when it changes. */
interface AskFieldHeld {
  /** What the + attached. */
  picked: readonly AskAttachedShown[];
  /** The opened record's key, once its X took it off. */
  dropped: string | null;
  photos: readonly AskPhotoChip[];
}

/**
 * One thread's field, held outside the screen that draws it
 * (`ask-thread-store.ts`), so going to another thread or to All threads and
 * back leaves it as it was, with an upload still running or done.
 */
export interface AskFieldStore {
  subscribe: (listener: () => void) => () => void;
  get: () => AskFieldHeld;
  set: (change: (now: AskFieldHeld) => AskFieldHeld) => void;
  /** Each photo's upload, kept to try again. */
  jobs: Map<string, () => Promise<string>>;
  tries: Map<string, number>;
}

const EMPTY_FIELD: AskFieldHeld = { picked: [], dropped: null, photos: [] };

export function createAskFieldStore(): AskFieldStore {
  let held = EMPTY_FIELD;
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    get: () => held,
    set: (change) => {
      const next = change(held);
      if (next === held) return;
      held = next;
      for (const listener of [...listeners]) listener();
    },
    jobs: new Map(),
    tries: new Map(),
  };
}

const useField = (field: AskFieldStore) =>
  useSyncExternalStore(field.subscribe, field.get, field.get);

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
export function useAskAttachments(
  opened: AskAttachedShown | null,
  field: AskFieldStore,
) {
  const { picked, dropped } = useField(field);
  const photos = useAskPhotos(field);
  const openedKey = opened ? attachedKey(opened) : null;
  // Opening another record clears the X, so coming back to the first one
  // brings its chip back.
  useEffect(() => {
    if (openedKey === null) return;
    field.set((now) =>
      now.dropped === null || now.dropped === openedKey
        ? now
        : { ...now, dropped: null },
    );
  }, [field, openedKey]);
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
      field.set((now) => ({ ...now, picked: [...now.picked, record] }));
    },
    remove: (record: AskAttached) => {
      const key = attachedKey(record);
      const isOpened = openChip !== null && attachedKey(openChip) === key;
      field.set((now) => ({
        ...now,
        dropped: isOpened ? key : now.dropped,
        picked: now.picked.filter((chip) => attachedKey(chip) !== key),
      }));
    },
    /** The question went: what the + attached goes with it. */
    sent: () => {
      field.set((now) => ({ ...now, picked: [] }));
      photos.sent();
    },
    photos,
  };
}

/**
 * A photo the + attached to a question (#8327; Paul, 2026-12-19: "let user
 * send images"): drawn from `url`, a link on the device until the question
 * goes, then sent by `storagePath` once its upload finished.
 */
export interface AskPhotoAttached {
  url: string;
  /** Absent on a kept turn read back from the server, which is never re-sent. */
  storagePath?: string;
}

/** One photo on the field, while its upload runs and after. */
export interface AskPhotoChip {
  key: string;
  url: string;
  status: "uploading" | "ready" | "failed";
  storagePath: string | null;
}

let nextPhoto = 0;

/**
 * The field's photos (#8327). Each app picks a photo its own way and hands
 * its upload here, so both fields keep the same chips and the same rule for
 * Send: it waits while one is still going up, and while one failed, until
 * its X takes it off.
 */
export function useAskPhotos(field: AskFieldStore) {
  const { photos: chips } = useField(field);
  const { jobs, tries } = field;
  const setChips = (
    change: (now: readonly AskPhotoChip[]) => readonly AskPhotoChip[],
  ) => field.set((now) => ({ ...now, photos: change(now.photos) }));
  const full = chips.length >= ASK_PHOTOS_MAX;
  const patch = (key: string, change: Partial<AskPhotoChip>) =>
    setChips((now) =>
      now.map((chip) => (chip.key === key ? { ...chip, ...change } : chip)),
    );
  const run = (key: string) => {
    const upload = jobs.get(key);
    if (!upload) return;
    const attempt = (tries.get(key) ?? 0) + 1;
    tries.set(key, attempt);
    // One that finishes after its chip's X, after the question went, or
    // after a newer try, changes nothing.
    const current = () => jobs.has(key) && tries.get(key) === attempt;
    upload().then(
      (storagePath) => {
        if (current()) patch(key, { status: "ready", storagePath });
      },
      () => {
        if (current()) patch(key, { status: "failed" });
      },
    );
  };
  const failed = chips.filter((chip) => chip.status === "failed");
  const retry = (key: string) => {
    if (!jobs.has(key)) return;
    patch(key, { status: "uploading" });
    run(key);
  };
  return {
    chips,
    full,
    /** A photo that didn't go up, for the error toast; its chip keeps its mark. */
    failure:
      failed.length > 0
        ? { line: ASK_ATTACH_COPY.photoFailed, retry: true }
        : null,
    /** Tries every photo that didn't go up again. */
    retryFailed: () => failed.forEach((chip) => retry(chip.key)),
    /** How many more one question takes. */
    room: Math.max(0, ASK_PHOTOS_MAX - chips.length),
    /**
     * Why Send waits on the photos, or null: one still going up, or one
     * that didn't (its chip says so too).
     */
    unmet:
      failed.length > 0
        ? ASK_ATTACH_COPY.photoNotUp
        : chips.some((chip) => chip.status === "uploading")
          ? ASK_ATTACH_COPY.photoUploading
          : null,
    /**
     * Put a picked photo on the field, drawn from `url` at once, and run its
     * upload, which resolves the path to send it by. Returns the chip's key,
     * or null when the field holds no more.
     */
    add: (url: string, upload: () => Promise<string>): string | null => {
      if (chips.length >= ASK_PHOTOS_MAX) return null;
      const key = `photo-${(nextPhoto += 1)}`;
      jobs.set(key, upload);
      setChips((now) => [
        ...now,
        { key, url, status: "uploading", storagePath: null },
      ]);
      run(key);
      return key;
    },
    /** A photo that didn't go up, tried again (the phone's tap on it). */
    retry,
    remove: (key: string) => {
      jobs.delete(key);
      tries.delete(key);
      setChips((now) => now.filter((chip) => chip.key !== key));
    },
    /** The photos to send with the question: every one, once all are up. */
    ready: (): AskPhotoAttached[] =>
      chips.flatMap((chip) =>
        chip.status === "ready" && chip.storagePath
          ? [{ url: chip.url, storagePath: chip.storagePath }]
          : [],
      ),
    /** The question went, and its photos with it. */
    sent: () => {
      jobs.clear();
      tries.clear();
      setChips(() => []);
    },
  };
}

/**
 * Mints the link a photo for a question is uploaded to (#8327), and the
 * path it is then sent by. Each app PUTs to it its own way.
 */
export function useRequestAskPhotoUpload() {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["ask", "photo-upload-url"],
    mutationFn: async (body: {
      content_type: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
      size_bytes: number;
      filename?: string;
    }) => {
      const { data, error } = await client.POST("/v1/ai/ask/photos", {
        body,
      });
      if (error) throw error;
      return data;
    },
  });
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

/**
 * A question's chips where it is drawn: the channel a turn was asked in says
 * nothing on a card in that channel (`here`).
 */
export const askChipsShown = (
  { attached = [] }: { attached?: readonly AskAttachedShown[] | undefined },
  here?: string,
): readonly AskAttachedShown[] =>
  attached.filter(({ kind, id }) => kind !== "channel" || id !== here);

/** One record's key among the chips. */
function attachedKey(record: AskAttached): string {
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
