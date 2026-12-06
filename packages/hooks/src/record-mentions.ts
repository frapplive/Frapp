import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatWeekdayDay } from "@repo/formatting";
import {
  frappLinkKey,
  FRAPP_LINKS_RESOLVE_MAX,
  isModuleEnabled,
  recordMentionSuggestions,
  recordPickLabel,
  RECORD_MENTION_HIDDEN_LABELS,
  RECORD_MENTION_KIND_NAMES,
  RECORD_MENTION_REMOVED_LABELS,
  type FrappLinkResolved,
  type FrappLinkTarget,
  type RecordMentionRow,
  type RecordMentionTarget,
} from "@repo/validation";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { useChapterScope } from "./chapter-scope";
import { useCurrentChapter } from "./use-chapters";
import { useDocuments } from "./use-documents";
import { useEvents } from "./use-events";
import {
  taskMentionKeys,
  taskMentionShown,
  useTaskMentionOptions,
  type TaskMention,
  type TaskMentionOption,
} from "./task-mentions";

/**
 * An event or a document a message mentions (#6843,
 * `spec/behavior/chat/README.md` § Mentioning a task, an event or a
 * document): the pill's read and the `+` list's rows, shared by both apps. A
 * task's pill and its reminders are `./task-mentions`.
 */

/** The kinds whose pill is named by `POST /v1/frapp-links/resolve`. */
export type LinkedMentionKind = "event" | "document";
export interface LinkedMentionTarget {
  kind: LinkedMentionKind;
  id: string;
}

const linkTarget = ({ kind, id }: LinkedMentionTarget): FrappLinkTarget =>
  kind === "event"
    ? { kind: "event", event_id: id }
    : { kind: "document", document_id: id };

/** One pill's cache key, and the chapter's prefix. */
export const recordMentionKeys = {
  chapter: (chapterId: string | null) =>
    ["record-mentions", chapterId] as const,
  one: (chapterId: string | null, target: LinkedMentionTarget) =>
    ["record-mentions", chapterId, frappLinkKey(linkTarget(target))] as const,
};

type Client = ReturnType<typeof useFrappClient>;

interface Waiter {
  resolve: (row: FrappLinkResolved | null) => void;
  reject: (error: unknown) => void;
  signal: AbortSignal | undefined;
}

interface Asked {
  target: FrappLinkTarget;
  waiters: Waiter[];
}

/**
 * Pills that mount together ask together, as task chips do
 * (`task-mentions.ts`): every record asked for in the same tick goes out in
 * one `POST /v1/frapp-links/resolve` per client (chunked at
 * {@link FRAPP_LINKS_RESOLVE_MAX}), so a channel that links fifteen events
 * sends one read, not fifteen. Each pill still caches under its own key.
 */
const pending = new Map<Client, Map<string, Asked>>();

/**
 * One pill's read, joined to the tick's batch. Its `signal` (TanStack's)
 * takes this pill out: its promise rejects at once, and the shared request is
 * aborted only once every pill waiting on it has gone.
 */
function readBatched(
  client: Client,
  target: FrappLinkTarget,
  signal: AbortSignal | undefined,
): Promise<FrappLinkResolved | null> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    let batch = pending.get(client);
    if (!batch) {
      batch = new Map();
      pending.set(client, batch);
      setTimeout(() => void flush(client), 0);
    }
    const key = frappLinkKey(target);
    const asked = batch.get(key) ?? { target, waiters: [] };
    asked.waiters.push({ resolve, reject, signal });
    batch.set(key, asked);
  });
}

async function flush(client: Client): Promise<void> {
  const batch = pending.get(client);
  pending.delete(client);
  if (!batch) return;
  const keys = [...batch.keys()];
  for (let i = 0; i < keys.length; i += FRAPP_LINKS_RESOLVE_MAX) {
    const chunk = keys.slice(i, i + FRAPP_LINKS_RESOLVE_MAX);
    const waiters = chunk.flatMap((key) => batch.get(key)?.waiters ?? []);
    const controller = new AbortController();
    let live = waiters.length;
    for (const waiter of waiters) {
      waiter.signal?.addEventListener(
        "abort",
        () => {
          waiter.reject(waiter.signal?.reason);
          live -= 1;
          if (live === 0) controller.abort();
        },
        { once: true },
      );
    }
    try {
      const { data, error } = await client.POST("/v1/frapp-links/resolve", {
        signal: controller.signal,
        body: { targets: chunk.map((key) => batch.get(key)!.target) },
      });
      if (error) throw error;
      const rows = new Map(
        ((data?.links ?? []) as FrappLinkResolved[]).map((row) => [
          row.key,
          row,
        ]),
      );
      for (const key of chunk) {
        for (const waiter of batch.get(key)?.waiters ?? [])
          waiter.resolve(rows.get(key) ?? null);
      }
    } catch (error) {
      for (const waiter of waiters) waiter.reject(error);
    }
  }
}

/**
 * One mentioned event or document, as the viewer may see it: `ok` with its
 * name, `hidden` with nothing (a reader who can't open it never learns its
 * name), or `removed`. Batched with every other pill mounting at once and
 * cached per record. `undefined` while loading or after a failed read.
 */
export function useRecordMention(target: LinkedMentionTarget) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const scope = useChapterScope();
  return useQuery({
    queryKey: recordMentionKeys.one(chapterId, target),
    queryFn: ({ signal }): Promise<FrappLinkResolved | null> =>
      readBatched(client, linkTarget(target), signal),
    staleTime: 60_000,
    enabled: scope === "chapter" && target.id.length > 0,
  });
}

/** What an event's or a document's pill says for one read, on both apps. */
export interface RecordMentionShown {
  title: string;
  /** The quiet word after the name: the event's day, or "Document". */
  fact: string | null;
  /** Hidden, removed or still loading: muted, with no fact. */
  muted: boolean;
  /** Only a record the reader may open opens. */
  opens: boolean;
}

/**
 * The quiet word a mentioned event or document says after its name, on the
 * pill and on the `+` list's row (R6Composer): an event's day ("Tuesday,
 * December 1", the year added outside this one), and "Document". One helper,
 * so a row and the pill it becomes never disagree.
 */
export function recordMentionFact(
  kind: LinkedMentionKind,
  date: string | null | undefined,
  now: Date,
): string | null {
  if (kind === "document") return RECORD_MENTION_KIND_NAMES.document;
  return date ? formatWeekdayDay(date, now) : null;
}

/** The pill's words for a read: `undefined` while it is out, `null` when the API had no row. */
export function recordMentionShown(
  kind: LinkedMentionKind,
  resolved: FrappLinkResolved | null | undefined,
  now: Date,
): RecordMentionShown {
  const quiet = (title: string): RecordMentionShown => ({
    title,
    fact: null,
    muted: true,
    opens: false,
  });
  if (resolved === undefined) return quiet(RECORD_MENTION_KIND_NAMES[kind]);
  if (resolved === null || resolved.state === "removed") {
    return quiet(RECORD_MENTION_REMOVED_LABELS[kind]);
  }
  if (resolved.state !== "ok" || !resolved.title) {
    return quiet(RECORD_MENTION_HIDDEN_LABELS[kind]);
  }
  return {
    title: resolved.title,
    fact: recordMentionFact(kind, resolved.date, now),
    muted: false,
    opens: true,
  };
}

/**
 * Which kinds the composer's `+` offers: each while the chapter has its
 * module on (Tasks, Events, Chapter Files). All off until the chapter is
 * read, so `+` never opens a list that then vanishes. Both apps.
 */
export function useRecordMentionsOn(): {
  tasks: boolean;
  events: boolean;
  documents: boolean;
  any: boolean;
} {
  const chapter = useCurrentChapter();
  return useMemo(() => {
    const on = (module: "tasks" | "events" | "documents") =>
      chapter.data !== undefined &&
      isModuleEnabled(chapter.data?.enabled_modules, module);
    const tasks = on("tasks");
    const events = on("events");
    const documents = on("documents");
    return { tasks, events, documents, any: tasks || events || documents };
  }, [chapter.data]);
}

/** An event the `+` list offers. */
export interface EventMentionOption {
  id: string;
  name: string;
  start_time: string;
}

/** A document the `+` list offers. */
export interface DocumentMentionOption {
  id: string;
  title: string;
  created_at: string | null;
}

/** One row of the `+` list, on both apps. */
export type RecordMentionOption = RecordMentionRow<
  TaskMentionOption,
  EventMentionOption,
  DocumentMentionOption
>;

/**
 * The `+` list's rows for `query` (`recordMentionSuggestions` owns which and
 * in what order): the member's own reads of the calendar, their task list and
 * Chapter Files, so it never offers a record they can't open. Minutes are
 * left out, as R6Composer lists none. Each kind is read only while the list
 * is open and the chapter has it on.
 */
export function useRecordMentionOptions(
  query: string | null,
  now: Date,
): { options: RecordMentionOption[]; isLoading: boolean } {
  const on = useRecordMentionsOn();
  const open = query !== null;
  const tasks = useTaskMentionOptions(open && on.tasks ? query : null);
  const events = useEvents({ enabled: open && on.events });
  const documents = useDocuments({ enabled: open && on.documents });
  const options = useMemo(() => {
    if (!open) return [];
    return recordMentionSuggestions(
      {
        tasks: tasks.options,
        events: on.events
          ? (events.data ?? []).map((row) => ({
              id: row.id,
              name: row.name,
              start_time: row.start_time,
            }))
          : [],
        documents: on.documents
          ? (documents.data ?? []).map((row) => ({
              id: row.id,
              title: row.title,
              created_at: row.created_at ?? null,
            }))
          : [],
      },
      query ?? "",
      now,
    );
  }, [
    open,
    query,
    now,
    tasks.options,
    events.data,
    documents.data,
    on.events,
    on.documents,
  ]);
  return {
    options,
    isLoading:
      open &&
      (tasks.isLoading ||
        (on.events && events.isLoading) ||
        (on.documents && documents.isLoading)),
  };
}

/**
 * The label an edit shows in place of a record's token (#6509, #6843), both
 * apps: the `+` pick's label of what this reader's pill says, read from the
 * pill's cache, so the box says "+Formal" where the message showed that pill.
 * A record this reader can't open reads "+an event", and one not read yet
 * "+Event"; each still saves as its own token (`recordTokensAsLabels`).
 */
export function useRecordMentionLabelFor(): (
  target: RecordMentionTarget,
) => string {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useCallback(
    (target: RecordMentionTarget) => {
      const now = new Date();
      const title =
        target.kind === "task"
          ? taskMentionShown(
              queryClient.getQueryData<TaskMention | null>(
                taskMentionKeys.one(chapterId, target.id),
              ),
              now,
            ).title
          : recordMentionShown(
              target.kind,
              queryClient.getQueryData<FrappLinkResolved | null>(
                recordMentionKeys.one(chapterId, {
                  kind: target.kind,
                  id: target.id,
                }),
              ),
              now,
            ).title;
      return recordPickLabel(title, target.kind);
    },
    [queryClient, chapterId],
  );
}
