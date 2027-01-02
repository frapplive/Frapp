"use client";

import { useState } from "react";
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { codeOf, type components } from "@repo/api-sdk";
import {
  canManageCouncilCalendar,
  COUNCIL_EVENT_REFUSAL,
  type ShellAccess,
} from "@repo/validation";
import { useChatOnly } from "./chapter-gates";
import {
  checkCouncilEvent,
  COUNCIL_EVENT_WORDS as WORDS,
  councilEventDraftOf,
  councilEventPollMs,
  councilEventUnmet,
  newCouncilEventDraft,
  type CouncilEventBody,
  type CouncilEventChapterDetail,
  type CouncilEventDetail,
  type CouncilEventDraft,
  type CouncilEventRow,
  type CouncilEventSheetRow,
} from "./council-events";
import { canTryAgain, failureLine } from "./error-copy";
import { overHeldRow } from "./held-row";
import {
  readKeptDraft,
  useKeptDraftKeys,
  useKeptFormDraft,
} from "./kept-drafts";
import { actionFailure, useSaveFailure, type Tell } from "./use-failure-line";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import { KEPT_WHILE_OPEN } from "./warm-reads";

/**
 * The council's side of its events (#8909): the calendar, one event and one
 * chapter at it, the form, check-in and the names. Every read is keyed by
 * the council, so a switch never shows another council's.
 */
const keys = {
  all: (councilId: string | null) => ["council-events", councilId] as const,
  list: (councilId: string | null) => [...keys.all(councilId), "list"] as const,
  event: (councilId: string | null, id: string) =>
    [...keys.all(councilId), "event", id] as const,
  chapter: (councilId: string | null, id: string, chapterId: string) =>
    [...keys.event(councilId, id), "chapter", chapterId] as const,
  links: (councilId: string | null, id: string) =>
    [...keys.event(councilId, id), "links"] as const,
};

export type CouncilEventLinks = components["schemas"]["CouncilEventLinksDto"];

/**
 * Who reads the names behind an event, and who changes events and opens
 * check-in. A council that isn't paying still reads the names (#8877).
 */
export function useCouncilCalendarAccess(access: ShellAccess) {
  const names = canManageCouncilCalendar(access);
  const readOnly = useChatOnly();
  return { names, manage: names && !readOnly };
}

/** The read `useCouncilEvents` makes, for a row that starts it ahead. */
export function councilEventsQuery(
  client: FrappClient,
  councilId: string | null,
) {
  return queryOptions({
    queryKey: keys.list(councilId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/council/events", {
        signal,
      });
      if (error) throw error;
      return (data ?? []) as CouncilEventRow[];
    },
    staleTime: 30_000,
    gcTime: KEPT_WHILE_OPEN,
  });
}

export function useCouncilEvents({ enabled = true } = {}) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  return useQuery({
    ...councilEventsQuery(client, councilId),
    enabled: enabled && !!councilId,
  });
}

/** One event with each chapter's count, live while check-in is open. */
export function useCouncilEvent(id: string | null) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  const read = useQuery({
    queryKey: keys.event(councilId, id ?? ""),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/council/events/{id}", {
        params: { path: { id: id! } },
        signal,
      });
      if (error) throw error;
      return data as CouncilEventDetail;
    },
    enabled: !!councilId && !!id,
    refetchInterval: (query) =>
      councilEventPollMs(query.state.data, Date.now()),
  });
  return { ...read, data: overHeldRow(read, null).data };
}

/** Whether a read failed because the event is gone, not because it didn't load. */
export function councilEventIsGone(error: unknown): boolean {
  return codeOf(error) === COUNCIL_EVENT_REFUSAL.notFound;
}

/** Who is here from one chapter, and that chapter's semester (officers). */
export function useCouncilEventChapter(
  event: Pick<
    CouncilEventDetail,
    "id" | "starts_at" | "ends_at" | "check_in_open"
  >,
  chapterId: string | null,
) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  return useQuery({
    queryKey: keys.chapter(councilId, event.id, chapterId ?? ""),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET(
        "/v1/council/events/{id}/chapters/{chapterId}",
        {
          params: { path: { id: event.id, chapterId: chapterId! } },
          signal,
        },
      );
      if (error) throw error;
      return data as CouncilEventChapterDetail;
    },
    enabled: !!councilId && !!chapterId,
    refetchInterval: () => councilEventPollMs(event, Date.now()),
  });
}

/** The slide's link and the picture's code, read once their menu opens. */
export function useCouncilEventLinks(id: string, enabled: boolean) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  return useQuery({
    queryKey: keys.links(councilId, id),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET(
        "/v1/council/events/{id}/links",
        { params: { path: { id } }, signal },
      );
      if (error) throw error;
      return data as CouncilEventLinks;
    },
    enabled: enabled && !!councilId,
    staleTime: Infinity,
  });
}

// The form -----------------------------------------------------------------------

/**
 * New event, and Edit on one. What was typed is kept when the page goes, and
 * dropped by closing the form.
 */
export function useCouncilEventForm({
  editing,
  day,
  onClose,
  onSaved,
  settle,
}: {
  editing: CouncilEventRow | null;
  /** The day picked on the calendar a new one was opened from. */
  day?: string;
  /** For a form that draws a way out of its own (`close`). */
  onClose?: () => void;
  /** Where the window goes once it is saved. */
  onSaved: (event: CouncilEventDetail) => void;
  /** Says it was saved, wherever the member is by then. */
  settle: (event: CouncilEventDetail) => void;
}) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  const queryClient = useQueryClient();
  const drafts = useKeptDraftKeys();
  const form = editing
    ? `council-event-edit:${editing.id}`
    : // One for each day, so a form never opens on what was typed for another.
      ["council-event", day].filter(Boolean).join(":");
  const [start] = useState<CouncilEventDraft>(() =>
    editing
      ? councilEventDraftOf(editing)
      : newCouncilEventDraft(new Date(), day),
  );
  const [opening] = useState(() =>
    readKeptDraft<CouncilEventDraft>(drafts.draft(form)),
  );
  const [draft, setDraft] = useState(opening ?? start);
  const [problem, setProblem] = useState<string | null>(null);
  const { failure, movePage, clear, say } = useSaveFailure(
    "council event: failed",
    drafts.draft(form),
  );
  const kept = useKeptFormDraft(form, true, draft, {
    restoredAtMount: opening !== undefined,
  });
  const changed = JSON.stringify(draft) !== JSON.stringify(start);
  const unmet = councilEventUnmet(draft);

  const save = useMutation({
    mutationKey: ["council-events", editing ? "change" : "create"],
    // A create whose answer was lost would make the event twice.
    retry: false,
    mutationFn: async (body: CouncilEventBody) => {
      const { data, error } = editing
        ? await client.PUT("/v1/council/events/{id}", {
            params: { path: { id: editing.id } },
            body,
          })
        : await client.POST("/v1/council/events", { body });
      if (error) throw error;
      return data as CouncilEventDetail;
    },
  });

  const submit = () => {
    if (unmet || save.isPending) return;
    const check = checkCouncilEvent(draft, editing ? null : new Date());
    if (!check.ok) return setProblem(check.problem);
    clear();
    kept.hold();
    // A promise, not `mutate`'s callbacks, which are dropped if the form has
    // gone by the time it answers.
    save.mutateAsync(check.body).then(
      (saved) => {
        kept.drop();
        queryClient.setQueryData(keys.event(councilId, saved.id), saved);
        void queryClient.invalidateQueries({ queryKey: keys.all(councilId) });
        movePage(() => onSaved(saved));
        settle(saved);
      },
      (error: unknown) => {
        kept.release();
        say(
          actionFailure(
            error,
            failureLine(error, editing ? WORDS.saveFailed : WORDS.createFailed),
          ),
          submit,
        );
      },
    );
  };

  return {
    draft,
    set: (
      change:
        | Partial<CouncilEventDraft>
        | ((held: CouncilEventDraft) => CouncilEventDraft),
    ) => {
      setProblem(null);
      clear();
      setDraft((held) =>
        typeof change === "function" ? change(held) : { ...held, ...change },
      );
    },
    changed,
    unmet,
    /** What is wrong with the times, beside them. */
    problem,
    failure,
    pending: save.isPending,
    submit,
    /** Closing it, once any question about what was typed is answered. */
    close: () => {
      // What is being saved is let go once it lands, and kept if it doesn't.
      if (!save.isPending) kept.drop();
      onClose?.();
    },
    restored: kept.restored,
    /** Back to what it opened as. */
    discard: () => {
      kept.discard();
      setDraft(start);
      setProblem(null);
      clear();
    },
  };
}

// What an officer does to one -----------------------------------------------------

export function useCouncilEventActions(id: string, tell: Tell) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  const queryClient = useQueryClient();
  const path = { id };

  const refused = (error: unknown, line: string, again: () => void) =>
    tell(
      failureLine(error, line),
      "failed",
      canTryAgain(error) ? again : undefined,
    );

  const checkIn = useMutation({
    mutationKey: ["council-events", "check-in"],
    mutationFn: async (open: boolean) => {
      const { data, error } = await client.PUT(
        "/v1/council/events/{id}/check-in",
        { params: { path }, body: { open } },
      );
      if (error) throw error;
      return data as CouncilEventDetail;
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(keys.event(councilId, id), saved);
      void queryClient.invalidateQueries({ queryKey: keys.list(councilId) });
    },
    onError: (error, open) =>
      refused(error, WORDS.checkInFailed, () => checkIn.mutate(open)),
  });

  const remove = useMutation({
    mutationKey: ["council-events", "delete"],
    mutationFn: async () => {
      const { error } = await client.DELETE("/v1/council/events/{id}", {
        params: { path },
      });
      // Already gone is what was asked for.
      if (error && !councilEventIsGone(error)) throw error;
    },
    onSuccess: () => {
      queryClient.setQueryData<CouncilEventRow[]>(
        keys.list(councilId),
        (events) => events?.filter((event) => event.id !== id),
      );
      queryClient.removeQueries({ queryKey: keys.event(councilId, id) });
      void queryClient.invalidateQueries({ queryKey: keys.list(councilId) });
    },
  });

  const removeName = useMutation({
    mutationKey: ["council-events", "remove-name"],
    mutationFn: async (personId: string) => {
      const { error } = await client.DELETE(
        "/v1/council/events/{id}/people/{personId}",
        { params: { path: { id, personId } } },
      );
      if (error) throw error;
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: keys.event(councilId, id) }),
  });

  const sheet = useMutation({
    mutationKey: ["council-events", "sheet"],
    mutationFn: async () => {
      const { data, error } = await client.GET(
        "/v1/council/events/{id}/people",
        {
          params: { path },
        },
      );
      if (error) throw error;
      return (data ?? []) as CouncilEventSheetRow[];
    },
  });

  return {
    /** Opens or closes check-in, shown as asked while it is on its way. */
    setCheckIn: (open: boolean) => checkIn.mutate(open),
    checkInAsked: checkIn.isPending ? checkIn.variables : null,
    /** Rejects with what refused it, for the question that asked. */
    remove: () => remove.mutateAsync(),
    removeName: (personId: string) => removeName.mutateAsync(personId),
    /** Reads the whole sheet and hands it to `save`, which writes the file. */
    download: (
      save: (people: CouncilEventSheetRow[]) => void | Promise<void>,
    ) => {
      const run = () => {
        if (sheet.isPending) return;
        sheet
          .mutateAsync()
          .then(save)
          .catch((error: unknown) => refused(error, WORDS.downloadFailed, run));
      };
      run();
    },
    downloading: sheet.isPending,
  };
}
