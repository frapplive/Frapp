"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  readAgendaRevision,
  readEventAgenda,
  readFrappLinks,
  withEventLinkTitles,
  hiddenEventAttachmentCount,
  withKeptAgendaFields,
  withKeptEventAttachments,
  type EventAgendaItem,
  type EventAttachment,
  type FrappTitledLink,
} from "@repo/validation";
import { codeOf } from "@repo/api-sdk";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/**
 * One meeting's own lists (#4934), as an editor holds them. A save sends
 * either or both, each whole, always to the occurrence itself, never with
 * `scope: "series"`: each meeting keeps its own
 * (`spec/behavior/events.md` § Agenda and attachments).
 */
export interface EventLists {
  agenda: EventAgendaItem[];
  attachments: EventAttachment[];
}

export type EventListField = keyof EventLists;

/**
 * The lists as the server read them, with the agenda's revision (#6483):
 * the event's `agenda_revision`, sent back with an agenda save so one made
 * from a stale copy is refused instead of dropping another officer's change.
 * Absent where the read has none, and then the agenda saves as before.
 */
export type EventListsRead = EventLists & {
  agendaRevision?: number;
  /**
   * The event row the lists were read from, as the server sent it. A save
   * puts back what this build's readers skipped from the event's own read
   * (`useEvent`), or from this row while that read hasn't arrived (web's
   * sheet draws a calendar row's copy first), so nothing a later release
   * stored is deleted (#5186).
   */
  stored?: { agenda?: unknown; attachments?: unknown } | null;
  /**
   * The lists are a Calendar row's, drawn while the event's own read is on
   * its way (#7607). A change made on them shows at once and is replayed on
   * the event as the server holds it before it is saved, since the row may
   * be older than what another officer just saved.
   */
  held?: boolean;
};

/** The lists as `row` stores them, as an editor holds them. */
function listsOf(row: { agenda?: unknown; attachments?: unknown }): EventLists {
  return {
    agenda: readEventAgenda(row.agenda),
    attachments: readFrappLinks(row.attachments),
  };
}

/**
 * The event as the server last sent it: its own read when the cache holds
 * one, else the row the screen's lists came from.
 */
function storedLists(
  cached: unknown,
  fallback: EventListsRead["stored"],
): { agenda?: unknown; attachments?: unknown } | null | undefined {
  return cached && typeof cached === "object"
    ? (cached as { agenda?: unknown; attachments?: unknown })
    : fallback;
}

/**
 * How many times a save refused as stale (`event.agenda_stale`) is made
 * again on the agenda as it now stands before the editor gives up, as for
 * any refused save. Each try is one write against the route's ten a minute.
 */
export const EVENT_AGENDA_STALE_RETRIES = 2;

/** An event read's `agenda_revision`; the event routes declare no response schema. */
function agendaRevisionOf(row: unknown): number | undefined {
  return readAgendaRevision(
    (row as { agenda_revision?: unknown } | null | undefined)?.agenda_revision,
  );
}

/**
 * How long an editor waits after a change before saving, so a run of quick
 * check-offs or moves goes out as one write. `PATCH /v1/events/:id` allows
 * ten writes a minute per member (`@ThrottleFanOutWrite`), which a meeting's
 * check-offs one write each would reach.
 */
export const EVENT_LISTS_SAVE_DELAY_MS = 700;

/**
 * Edit an event's agenda and attachments, both apps' one write for them.
 *
 * A change shows at once (the lists returned are the edit, not the server's
 * read), the way Notion's and Fellow's agenda checkboxes do. Saves are
 * coalesced and never overlap: changes made in the delay, or while a save is
 * out, go in the next one, and every save carries the latest whole list, so
 * no save can undo another. A refused save drops every unsaved change, goes
 * back to the server's lists, and calls `onFailed`. Only a stale refusal is
 * tried again (below), on the agenda as it now stands: any other is not,
 * since the same list sent later would overwrite what was saved since.
 * Changes still waiting when the editor unmounts are sent then.
 *
 * Another officer may save the same agenda meanwhile (#6483). Each agenda
 * save names the revision its list was edited from, and the API refuses one
 * that has moved (409 `event.agenda_stale`, nothing written). The editor
 * then reads the event again, replays its own changes (the updates passed
 * to `change`, which work by item id) on the agenda as it now stands, and
 * saves that, so neither officer's add, removal, check-off or Tabled mark is
 * lost. Only when that keeps being refused does it give up as above.
 *
 * A change made on a Calendar row (`held`) is replayed the same way, on
 * either list, before its first save.
 */
export function useEventListsEditor(
  eventId: string,
  server: EventListsRead,
  options: {
    /** `lost` is the lists whose unsaved changes went with the refusal. */
    onFailed?: (error: unknown, lost: ReadonlySet<EventListField>) => void;
  } = {},
) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const [edited, setEdited] = useState<Partial<EventLists>>({});
  const [saving, setSaving] = useState(false);
  const editedRef = useRef<Partial<EventLists>>({});
  const serverRef = useRef(server);
  const dirty = useRef(new Set<EventListField>());
  const inFlight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onFailed = useRef(options.onFailed);
  const mounted = useRef(true);
  const keys = useRef({ chapterId, eventId });
  // The agenda's revision the edited agenda was built from, and the updates
  // made to it since that the server doesn't hold yet (#6483): replayed on
  // a newer agenda when a save is refused as stale.
  const agendaBase = useRef<number | undefined>(undefined);
  const agendaUpdates = useRef<
    ((current: EventAgendaItem[]) => EventAgendaItem[])[]
  >([]);
  // The same for attachments, which have no revision: replayed when they
  // were first changed on a held row.
  const attachmentUpdates = useRef<
    ((current: EventAttachment[]) => EventAttachment[])[]
  >([]);
  // The lists whose unsaved changes were made on a held row.
  const onHeld = useRef(new Set<EventListField>());
  const staleRetries = useRef(0);
  // The latest render's values, for the handlers and timers that read them
  // later. Written after the commit, not during render; nothing reads them
  // before then, since every reader is a handler, a timer or a save.
  useEffect(() => {
    serverRef.current = server;
    onFailed.current = options.onFailed;
    keys.current = { chapterId, eventId };
  });
  // `flush` sends the next save itself when changes came in during one;
  // through a ref, since a callback can't name itself in its own body.
  const flushRef = useRef<() => Promise<void>>(async () => {});

  const flush = useCallback(async () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (inFlight.current || dirty.current.size === 0) return;
    const { chapterId: chapter, eventId: id } = keys.current;
    const detailKey = ["events", chapter, id];
    const body: {
      agenda?: EventAgendaItem[];
      attachments?: FrappTitledLink[];
      attachments_all_kinds?: boolean;
      agenda_outline?: boolean;
      agenda_revision?: number;
    } = {};
    let sentFields = new Set(dirty.current);
    inFlight.current = true;
    if (mounted.current) setSaving(true);
    try {
      let stored = storedLists(
        queryClient.getQueryData(detailKey),
        serverRef.current.stored,
      );
      if (onHeld.current.size > 0) stored = await replayOnServer();
      sentFields = new Set(dirty.current);
      // The agenda updates this save carries: on success the server holds
      // them, and only the ones made while it was out are left to replay.
      const sentUpdates = agendaUpdates.current.length;
      // What this build's readers skipped is put back from the event as the
      // server last sent it, so a save never deletes an attachment kind or an
      // agenda field added by a later release (#5186).
      for (const field of dirty.current) {
        const value = editedRef.current[field];
        if (field === "agenda" && value) {
          body.agenda = withKeptAgendaFields(
            value as EventAgendaItem[],
            stored?.agenda,
          );
          // This build sends each item's outline (#6478), so a sub-item
          // brought back out or a Tabled mark taken off is saved as sent.
          body.agenda_outline = true;
          if (agendaBase.current !== undefined) {
            body.agenda_revision = agendaBase.current;
          }
        }
        if (field === "attachments" && value) {
          // A kept entry is of a kind newer than this build's API types, which
          // the API that stored it accepts back.
          body.attachments = withKeptEventAttachments(
            withEventLinkTitles(value as EventAttachment[]),
            stored?.attachments,
          ) as FrappTitledLink[];
          // This build sends every kind, so the list replaces what's stored.
          body.attachments_all_kinds = true;
        }
      }
      dirty.current.clear();
      const { data, error } = await client.PATCH("/v1/events/{id}", {
        params: { path: { id } },
        body,
      });
      if (error) throw error;
      // The read now holds what was saved, so nothing flashes back while
      // the refetches below are out.
      // The flags are the request's, not the event's: keep them out of the
      // cache. The revision is the one the save left.
      const saved: Record<string, unknown> = { ...body };
      delete saved.attachments_all_kinds;
      delete saved.agenda_outline;
      delete saved.agenda_revision;
      const revision = agendaRevisionOf(data);
      if (body.agenda && revision !== undefined) {
        saved.agenda_revision = revision;
        agendaBase.current = revision;
      }
      if (body.agenda) {
        agendaUpdates.current = agendaUpdates.current.slice(sentUpdates);
      }
      staleRetries.current = 0;
      queryClient.setQueryData(detailKey, (row: unknown) =>
        row && typeof row === "object" ? { ...row, ...saved } : row,
      );
    } catch (failure) {
      const rebased =
        codeOf(failure) === "event.agenda_stale" &&
        staleRetries.current < EVENT_AGENDA_STALE_RETRIES &&
        (await rebaseAgenda(sentFields).catch(() => false));
      if (!rebased) {
        const lost = new Set([...sentFields, ...dirty.current]);
        dirty.current.clear();
        editedRef.current = {};
        agendaBase.current = undefined;
        agendaUpdates.current = [];
        attachmentUpdates.current = [];
        onHeld.current.clear();
        staleRetries.current = 0;
        if (mounted.current) setEdited({});
        onFailed.current?.(failure, lost);
      }
    } finally {
      inFlight.current = false;
    }
    if (dirty.current.size > 0) {
      void flushRef.current();
      return;
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: detailKey, exact: true }),
      queryClient.invalidateQueries({
        queryKey: ["events", chapter],
        exact: true,
      }),
    ]);
    // Only once the reads hold the save, and nothing newer is waiting, does
    // the editor hand back to them.
    if (!inFlight.current && dirty.current.size === 0) {
      editedRef.current = {};
      agendaBase.current = undefined;
      agendaUpdates.current = [];
      attachmentUpdates.current = [];
      if (mounted.current) {
        setEdited({});
        setSaving(false);
      }
    }

    /**
     * Changes made on a held row: read the event, and replay each list's
     * changes on what it holds now. A failed read refuses the save, as a
     * failed save does. Returns the event read.
     */
    async function replayOnServer() {
      const { data, error } = await client.GET("/v1/events/{id}", {
        params: { path: { id } },
      });
      if (error || !data) throw error ?? new Error("The event didn't load");
      const row = data as { agenda?: unknown; attachments?: unknown };
      const fresh = listsOf(row);
      const next = { ...editedRef.current };
      if (onHeld.current.has("agenda")) {
        agendaBase.current = agendaRevisionOf(row);
        next.agenda = agendaUpdates.current.reduce(
          (list, update) => update(list),
          fresh.agenda,
        );
      }
      if (onHeld.current.has("attachments")) {
        next.attachments = attachmentUpdates.current.reduce(
          (list, update) => update(list),
          fresh.attachments,
        );
      }
      onHeld.current.clear();
      editedRef.current = next;
      if (mounted.current) setEdited(next);
      return row;
    }

    /**
     * After a stale refusal: read the event again, replay every agenda
     * update not yet saved on the agenda it now holds, and queue the
     * refused save's fields again. False when the read gives no revision to
     * save against, and then the refusal stands.
     */
    async function rebaseAgenda(fields: Set<EventListField>) {
      const { data, error } = await client.GET("/v1/events/{id}", {
        params: { path: { id } },
      });
      const revision = agendaRevisionOf(data);
      const fresh = (data as { agenda?: unknown } | undefined)?.agenda;
      if (error || revision === undefined || !Array.isArray(fresh)) {
        return false;
      }
      staleRetries.current += 1;
      agendaBase.current = revision;
      const replayed = agendaUpdates.current.reduce<EventAgendaItem[]>(
        (list, update) => update(list),
        readEventAgenda(fresh),
      );
      editedRef.current = { ...editedRef.current, agenda: replayed };
      if (mounted.current) setEdited(editedRef.current);
      // The read is newer than what the screen had: it holds the other
      // officer's save, which the edited agenda now carries too.
      queryClient.setQueryData(detailKey, (row: unknown) =>
        row && typeof row === "object"
          ? { ...row, agenda: fresh, agenda_revision: revision }
          : row,
      );
      for (const field of fields) dirty.current.add(field);
      return true;
    }
  }, [client, queryClient]);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  useEffect(() => {
    mounted.current = true;
    // The same set for the editor's life: `dirty` is never reassigned.
    const waiting = dirty.current;
    return () => {
      mounted.current = false;
      if (waiting.size > 0) void flush();
    };
  }, [flush]);

  const change = useCallback(
    <F extends EventListField>(
      field: F,
      update: (current: EventLists[F]) => EventLists[F],
    ) => {
      const current = (editedRef.current[field] ??
        serverRef.current[field]) as EventLists[F];
      const next = update(current);
      if (editedRef.current[field] === undefined) {
        if (serverRef.current.held) onHeld.current.add(field);
        if (field === "attachments") attachmentUpdates.current = [];
      }
      if (field === "attachments") {
        attachmentUpdates.current = [
          ...attachmentUpdates.current,
          update as unknown as (
            current: EventAttachment[],
          ) => EventAttachment[],
        ];
      }
      if (field === "agenda") {
        // The first unsaved change: the revision it is built on.
        if (editedRef.current.agenda === undefined) {
          agendaBase.current = serverRef.current.agendaRevision;
          agendaUpdates.current = [];
        }
        agendaUpdates.current = [
          ...agendaUpdates.current,
          update as unknown as (
            current: EventAgendaItem[],
          ) => EventAgendaItem[],
        ];
      }
      editedRef.current = { ...editedRef.current, [field]: next };
      setEdited(editedRef.current);
      dirty.current.add(field);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), EVENT_LISTS_SAVE_DELAY_MS);
    },
    [flush],
  );

  /**
   * Send what's waiting and wait until nothing is out or queued: a save in
   * flight, and anything changed meanwhile, has landed. For a second writer
   * of the same list (adding a suggested agenda item, #5534), which must
   * not race a save that carries the editor's older copy.
   */
  const settle = useCallback(async () => {
    await flush();
    while (inFlight.current || dirty.current.size > 0) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      if (!inFlight.current) await flush();
    }
  }, [flush]);

  return {
    agenda: edited.agenda ?? server.agenda,
    attachments: edited.attachments ?? server.attachments,
    /**
     * Stored attachments this build can't show, which every save keeps and
     * which count toward the list's limit: the Attach picker adds them in.
     */
    attachmentsHidden: hiddenEventAttachmentCount(
      storedLists(
        queryClient.getQueryData(["events", chapterId, eventId]),
        server.stored,
      )?.attachments,
    ),
    /** A save is out or waiting. */
    saving: saving || Object.keys(edited).length > 0,
    change,
    /** Send what's waiting now, without the delay. */
    flush,
    settle,
  };
}
