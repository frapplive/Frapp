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
  COMPOSER_CARD_WORDS,
  FRAPP_LINK_COPY,
  type FrappLinkResolved,
  type FrappLinkTarget,
  type RecordMentionRow,
  type RecordMentionTarget,
} from "@repo/validation";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { useChapterScope } from "./chapter-scope";
import { useConversationPeople } from "./conversation-people";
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
import { createTickBatcher } from "./tick-batch";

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

/** One pill's cache key. */
export const recordMentionKeys = {
  one: (chapterId: string | null, target: LinkedMentionTarget) =>
    ["record-mentions", chapterId, frappLinkKey(linkTarget(target))] as const,
};

type Client = ReturnType<typeof useFrappClient>;

/**
 * Pills that mount together ask together, as task chips do
 * (`createTickBatcher`): one `POST /v1/frapp-links/resolve` per client for
 * every record asked for in the same tick, chunked at
 * {@link FRAPP_LINKS_RESOLVE_MAX}.
 */
const readBatched = createTickBatcher<
  Client,
  FrappLinkTarget,
  FrappLinkResolved
>({
  max: FRAPP_LINKS_RESOLVE_MAX,
  keyOf: frappLinkKey,
  read: async (client, targets, signal) => {
    const { data, error } = await client.POST("/v1/frapp-links/resolve", {
      signal,
      body: { targets },
    });
    if (error) throw error;
    return new Map(
      ((data?.links ?? []) as FrappLinkResolved[]).map((row) => [row.key, row]),
    );
  },
});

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
  /** After the name: the event's day, or "Document". */
  facts: { says: string }[];
  /** Hidden, removed or still loading, with no facts. */
  quiet: boolean;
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
    facts: [],
    quiet: true,
    opens: false,
  });
  if (resolved === undefined) return quiet(RECORD_MENTION_KIND_NAMES[kind]);
  if (resolved === null || resolved.state === "removed") {
    return quiet(RECORD_MENTION_REMOVED_LABELS[kind]);
  }
  if (resolved.state !== "ok" || !resolved.title) {
    return quiet(RECORD_MENTION_HIDDEN_LABELS[kind]);
  }
  const says = recordMentionFact(kind, resolved.date, now);
  return {
    title: resolved.title,
    facts: says ? [{ says }] : [],
    quiet: false,
    opens: true,
  };
}

/** How a sent document's or event's card reads for one reader, on both apps. */
export interface SharedRecordShown {
  /**
   * `ok`: its name (a document adds its folder and Open; an event draws its
   * whole card). `hidden`: a lock and "Private document" or "Private
   * event", never the name. `removed`: deleted since. `loading`: its kind's
   * word, quiet.
   */
  state: "loading" | "ok" | "hidden" | "removed";
  title: string;
  /**
   * The line under the title: a document's folder ("Chapter Files" at the
   * top) when `ok`; "You aren't invited to this one" on a hidden event.
   */
  line: string | null;
}

/** What each kind's shared card says when it can't say the record's name. */
const SHARED_RECORD_WORDS = {
  document: {
    loading: COMPOSER_CARD_WORDS.document,
    hidden: COMPOSER_CARD_WORDS.privateDocument,
    hiddenLine: null,
  },
  event: {
    loading: RECORD_MENTION_KIND_NAMES.event,
    hidden: COMPOSER_CARD_WORDS.privateEvent,
    hiddenLine: COMPOSER_CARD_WORDS.notInvited,
  },
} as const;

/**
 * A document (#8187, board "The document card") or an event that leaves
 * people out (#8279) sent to a conversation, as its card there: a reader who
 * may open it reads its name; one who can't reads "Private document" or
 * "Private event" with a lock, and the name never reaches them, since the
 * resolve answers it only to a reader who may open it.
 */
export function sharedRecordShown(
  kind: "document" | "event",
  resolved: FrappLinkResolved | null | undefined,
): SharedRecordShown {
  const words = SHARED_RECORD_WORDS[kind];
  if (resolved === undefined) {
    return { state: "loading", title: words.loading, line: null };
  }
  if (resolved === null || resolved.state === "removed") {
    return {
      state: "removed",
      title: RECORD_MENTION_REMOVED_LABELS[kind],
      line: null,
    };
  }
  if (resolved.state !== "ok" || !resolved.title) {
    return { state: "hidden", title: words.hidden, line: words.hiddenLine };
  }
  return {
    state: "ok",
    title: resolved.title,
    line:
      kind === "document"
        ? resolved.folder?.trim() || FRAPP_LINK_COPY.chapterFiles
        : null,
  };
}

/**
 * Which kinds the composer's `+` offers: each while the chapter has its
 * module on (Tasks, Events, Chapter Files). All off until the chapter is
 * read, so `+` never opens a list that then vanishes, and all off between
 * chapters, where nobody else could open the record. Both apps.
 */
export function useRecordMentionsOn(): {
  tasks: boolean;
  events: boolean;
  documents: boolean;
  any: boolean;
} {
  const chapter = useCurrentChapter();
  const between = useConversationPeople() !== null;
  return useMemo(() => {
    const on = (module: "tasks" | "events" | "documents") =>
      !between &&
      chapter.data !== undefined &&
      isModuleEnabled(chapter.data?.enabled_modules, module);
    const tasks = on("tasks");
    const events = on("events");
    const documents = on("documents");
    return { tasks, events, documents, any: tasks || events || documents };
  }, [between, chapter.data]);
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
