import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  EVENT_FORM_LABELS,
  eventFormDraftOf,
  eventFormSave,
  eventFormSeriesLine,
  type EventFormDraft,
} from "@repo/chat-core/event-form";
import {
  leavesAfterSave,
  saveRequestFor,
  type EventEditPatch,
  type EventEditScope,
  type EventEditTarget,
} from "@repo/validation";
import { errorCopy } from "./error-copy";
import { useEventEditTarget, type EditableEvent } from "./event-edit-target";
import { useUpdateEvent } from "./use-events";
import { useActiveChapterId } from "./use-frapp-client";

/**
 * What an event's page lets whoever may edit it change where it is drawn
 * (Paul, 2026-12-16: "edits should happen in place for events. I don't want
 * to watch my app redraw the whole screen just to edit the title"): the
 * name, when, where and the details. The rest (who, Required, points,
 * Repeats, More options) stays in Edit's form.
 */
export type EventHeadField = "name" | "when" | "where" | "details";

/**
 * The words the page's in-place editing says. Web only for now: the phone
 * keeps Edit's form (`spec/behavior/events.md` § the event's head).
 */
export const EVENT_HEAD_EDIT_WORDS = {
  /** Each part's hover word and its screen reader name while it reads. */
  editName: "Rename",
  editWhen: "Change when",
  editWhere: "Change where",
  editDetails: "Edit details",
  /** What an empty part offers, for whoever may fill it. */
  addWhere: "Add where",
  addDetails: "Add details",
  /** The when editor's one button. */
  save: "Save",
  saving: "Saving…",
  /** The when editor, for a screen reader. */
  whenEditor: "When",
  /**
   * A name, where or details the server wouldn't take. The form's own
   * fallback names the times, which this change may not have touched.
   */
  cantSave: "That change wasn't saved. Try again.",
  /** A problem with a part the head doesn't show: who, Repeats, points. */
  elsewhere: (problem: string) => `${problem} Fix it in Edit event.`,
} as const;

const HEAD_FIELDS: readonly string[] = ["name", "when", "where", "details"];

/** The patch's keys the page draws, laid on the event it holds at once. */
const SHOWN_KEYS = [
  "name",
  "location",
  "description",
  "start_time",
  "end_time",
  "timing",
  "start_date",
  "end_date",
] as const satisfies readonly (keyof EventEditPatch)[];

/**
 * The event as the page should draw it the moment a change is sent: the
 * stored read with the changed name, place, details and times laid over it,
 * so nothing waits on the server to show what was typed. The server's answer
 * then replaces it (`useUpdateEvent` refetches the event).
 */
export function eventWithSaved<T extends object>(
  event: T,
  body: EventEditPatch,
): T {
  const next = { ...event } as Record<string, unknown>;
  for (const key of SHOWN_KEYS) {
    if (body[key] !== undefined) next[key] = body[key];
  }
  return next as T;
}

/**
 * What saving one part decides, before anything is sent: the stored event
 * as Edit's form opens on it, with the part's change made, through the
 * form's own save (`eventFormSave`), so a change here is checked and scoped
 * exactly as the form's would be.
 */
export function eventHeadSave(
  target: EventEditTarget<EditableEvent>,
  change: (draft: EventFormDraft) => EventFormDraft,
  now: Date,
) {
  const draft = change(eventFormDraftOf(target.event, target.seriesRule));
  return {
    draft,
    outcome: eventFormSave(target, draft, { now, setsRequirements: true }),
  };
}

type Pending = {
  field: EventHeadField;
  patch: EventEditPatch;
  draft: EventFormDraft;
};

/**
 * Saving the event page's head in place (web's `EventHead`). `save` takes
 * one part's change and sends it as Edit's form would; a change to a
 * repeating meeting first asks "Change which events?" (`asking`, answered
 * with `answer` or `cancel`), and `save` waits on that answer, so the part
 * stays open on what was typed until the change lands or is given up. The
 * page shows the change at once and puts it back if the server refuses it,
 * saying why under the part (`problem`). A series save that rebuilds the
 * meeting on screen calls `onLeave`, as Edit's form does.
 *
 * `enabled` is whether this viewer may edit at all: without it the series'
 * reads (the parent meeting, the list of its days) are never made.
 */
export function useEventHeadEdit(
  eventId: string,
  {
    onLeave,
    enabled = true,
  }: {
    /** The meeting on screen may be gone after a series save. */
    onLeave: () => void;
    enabled?: boolean;
  },
) {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const edit = useEventEditTarget(eventId, { enabled });
  const update = useUpdateEvent();
  const [problem, setProblem] = useState<{
    field: EventHeadField;
    text: string;
  } | null>(null);
  const [asking, setAsking] = useState<Pending | null>(null);
  const [pending, setPending] = useState<EventHeadField | null>(null);
  // The answer to a series question goes with the change it was asked for,
  // and settles the `save` that asked it.
  const asked = useRef<{
    next: Pending;
    settle: (saved: boolean) => void;
  } | null>(null);
  const target = edit.ready ? edit.target : null;
  const draft = useMemo(
    () =>
      target ? eventFormDraftOf(target.event, target.seriesRule) : null,
    [target],
  );

  const send = async (
    { field, patch }: Pending,
    scope: EventEditScope,
    askedFirst: boolean,
  ): Promise<boolean> => {
    if (!target) return false;
    const request = saveRequestFor(target, patch, scope);
    const key = ["events", chapterId, eventId];
    // Drawn at once on the page's own event; a series save sent to its head
    // shows when the refetch lands.
    const shown = request.id === eventId;
    const before = queryClient.getQueryData(key);
    if (shown && before && typeof before === "object") {
      await queryClient.cancelQueries({ queryKey: key, exact: true });
      queryClient.setQueryData(key, eventWithSaved(before, request.body));
    }
    setPending(field);
    try {
      const saved = (await update.mutateAsync({
        id: request.id,
        body: { ...request.body, scope: request.scope } as Parameters<
          typeof update.mutateAsync
        >[0]["body"],
      })) as { id?: unknown } | undefined;
      setProblem(null);
      if (
        leavesAfterSave(
          request,
          target,
          typeof saved?.id === "string" ? saved.id : null,
        )
      ) {
        onLeave();
      }
      return true;
    } catch (error) {
      if (shown && before !== undefined) {
        queryClient.setQueryData(key, before);
        // Another part's save may have been sent meanwhile and laid its own
        // change over `before`: the server's copy settles both.
        void queryClient.invalidateQueries({ queryKey: key, exact: true });
      }
      setProblem({
        field,
        text: errorCopy(
          error,
          askedFirst && scope === "series"
            ? EVENT_FORM_LABELS.seriesRefused
            : field === "when"
              ? EVENT_FORM_LABELS.cantSave
              : EVENT_HEAD_EDIT_WORDS.cantSave,
        ),
      });
      return false;
    } finally {
      setPending(null);
    }
  };

  return {
    /** Whether a part can be changed now: the event and its series are read. */
    ready: target !== null,
    /** The stored event as Edit's form opens on it: the when editor's start. */
    draft,
    problem,
    /** The part whose save is on its way. */
    pending,
    /** "Change which events?", with its line and the meeting's day. */
    asking: asking
      ? {
          line: eventFormSeriesLine(asking.draft),
          thisDay: target?.event.start_time ?? "",
        }
      : null,
    /**
     * Saves one part's change. `false` when it was refused (the reason is
     * `problem`), the server said no, or "Change which events?" was
     * cancelled; `true` once it landed or there was nothing to send.
     */
    save: async (
      field: EventHeadField,
      change: (draft: EventFormDraft) => EventFormDraft,
    ): Promise<boolean> => {
      if (!target) return false;
      const { draft: changed, outcome } = eventHeadSave(
        target,
        change,
        new Date(),
      );
      if (outcome.kind === "conflict") {
        setProblem({ field, text: outcome.problem });
        return false;
      }
      if (outcome.kind === "refused") {
        // A problem in a part the head doesn't draw (who, Repeats) can't be
        // fixed here, so it says where it can be.
        setProblem({
          field,
          text: HEAD_FIELDS.includes(outcome.field)
            ? outcome.problem
            : EVENT_HEAD_EDIT_WORDS.elsewhere(outcome.problem),
        });
        return false;
      }
      setProblem(null);
      if (outcome.kind === "unchanged") return true;
      const next = { field, patch: outcome.patch, draft: changed };
      if (outcome.scope === "ask") {
        asked.current?.settle(false);
        setAsking(next);
        return new Promise<boolean>((settle) => {
          asked.current = { next, settle };
        });
      }
      return send(next, outcome.scope, false);
    },
    answer: (scope: EventEditScope) => {
      const waiting = asked.current;
      asked.current = null;
      setAsking(null);
      if (waiting) {
        void send(waiting.next, scope, true).then(waiting.settle);
      }
    },
    cancel: () => {
      const waiting = asked.current;
      asked.current = null;
      setAsking(null);
      waiting?.settle(false);
    },
    /** Takes a part's problem away, as it is opened again or left. */
    clearProblem: () => setProblem(null),
  };
}
