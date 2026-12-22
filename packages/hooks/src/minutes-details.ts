"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  canAll,
  EDIT_EVENT_PERMISSIONS,
  eventIsDated,
  eventTimingFieldsOf,
  MINUTES_READ_COPY,
} from "@repo/validation";
import { failureLine } from "./error-copy";
import { useEvent, useUpdateEvent } from "./use-events";
import { actionFailure, type ActionFailure } from "./use-failure-line";
import { useUpdateMeeting, type MeetingMinutes } from "./use-meetings";
import { usePermissionList } from "./use-user";
import {
  MINUTES_DETAILS_PROBLEM_WORDS,
  minutesDetailsDraftOf,
  minutesDetailsSave,
  moveMinutesStart,
  setMinutesEnd,
  type MinutesDetailsDraft,
  type MinutesDetailsProblem,
  type MinutesTypeValue,
} from "./minutes-menu";

export type MinutesDetailsResult =
  | { ok: true }
  | { ok: false; problem: MinutesDetailsProblem }
  | { ok: false; error: unknown };

/**
 * Edit details from the minutes' ⋯ (#7897 row 11; today's
 * `minutes-details-dialog.tsx`), shared by web
 * (`apps/web/frapp/minutes/minutes-details.tsx`) and the phone
 * (`apps/mobile/frapp/minutes/minutes-details.tsx`).
 *
 * The name and the time belong to the meeting's event, so they save to the
 * event and need `events:update` with `members:view` (the API's gate). The
 * kind is the minutes' own. An all-day or time-TBD event has no times to
 * edit, and a time sent with a rename would make it timed, so until the
 * event reads, or when it is dated, only its name is sent.
 *
 * `saveType` is the open editor's own (`MinutesEditor.saveType`) where one
 * holds the minutes, so its next save doesn't send the old kind back;
 * without one the kind is saved on the version read.
 */
export function useMinutesDetails(
  meeting: MeetingMinutes,
  saveType?: (next: MinutesTypeValue) => Promise<boolean>,
  /**
   * False on the event page, whose own Edit owns the event's name and time
   * (with its "this one or the series" choice): the form keeps to the kind.
   */
  eventFields = true,
) {
  const queryClient = useQueryClient();
  const permissions = usePermissionList();
  const canEditEvent =
    eventFields &&
    !!meeting.event_id &&
    canAll(EDIT_EVENT_PERMISSIONS, permissions);
  const event = useEvent(meeting.event_id ?? "");
  const updateEvent = useUpdateEvent();
  const updateMeeting = useUpdateMeeting();
  const [stored] = useState<MinutesDetailsDraft>(() =>
    minutesDetailsDraftOf(meeting),
  );
  // Times show only once the event's shape is read: a failed read keeps
  // them hidden, so an all-day event is never sent a time.
  const shapeKnown = !meeting.event_id || event.data !== undefined;
  const dated =
    event.data !== undefined &&
    event.data !== null &&
    eventIsDated(eventTimingFieldsOf(event.data as Record<string, unknown>));
  const timesShown = canEditEvent && shapeKnown && !dated;
  const [saving, setSaving] = useState(false);

  const save = async (
    draft: MinutesDetailsDraft,
  ): Promise<MinutesDetailsResult> => {
    const plan = minutesDetailsSave(draft, stored, {
      canEditEvent,
      timesShown,
    });
    if (plan.problem) return { ok: false, problem: plan.problem };
    setSaving(true);
    try {
      if (plan.eventPatch && meeting.event_id) {
        await updateEvent.mutateAsync({
          id: meeting.event_id,
          body: plan.eventPatch,
        });
        // The minutes carry their event's name and time: read them again.
        void queryClient.invalidateQueries({ queryKey: ["meetings"] });
      }
      if (plan.type) {
        const next = plan.type;
        if (saveType) {
          if (!(await saveType(next))) {
            return { ok: false, error: new Error("type not saved") };
          }
        } else {
          const otherLabel = next.other_label.trim();
          await updateMeeting.mutateAsync({
            id: meeting.id,
            body: {
              expected_updated_at: meeting.updated_at,
              meeting_type: next.meeting_type,
              other_label:
                next.meeting_type === "other" && otherLabel ? otherLabel : null,
            },
          });
        }
      }
      return { ok: true };
    } catch (error) {
      return { ok: false, error };
    } finally {
      setSaving(false);
    }
  };

  return { stored, canEditEvent, eventFields, timesShown, saving, save };
}

/**
 * Edit details' form as both apps draw it (web's dialog, the phone's
 * sheet): the fields, each change clearing the last problem, the start
 * moving the end with it, and Save, which says what held it in words, or
 * says it saved and closes.
 */
export function useMinutesDetailsForm(
  meeting: MeetingMinutes,
  {
    saveType,
    eventFields = true,
    tell,
    onSaved,
  }: {
    saveType?: (next: MinutesTypeValue) => Promise<boolean>;
    /** False on the event page: the kind alone (`useMinutesDetails`). */
    eventFields?: boolean;
    /** Says it saved (the app's toast). */
    tell: (line: string) => void;
    onSaved: () => void;
  },
) {
  const details = useMinutesDetails(meeting, saveType, eventFields);
  const [draft, setDraft] = useState<MinutesDetailsDraft>(details.stored);
  const [problem, setProblem] = useState<string | null>(null);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const clear = () => {
    setProblem(null);
    setFailure(null);
  };
  const edit = (next: MinutesDetailsDraft) => {
    clear();
    setDraft(next);
  };
  return {
    ...details,
    draft,
    // The draft is plain words and picks, so equal text is an equal draft.
    changed: JSON.stringify(draft) !== JSON.stringify(details.stored),
    /** What the form itself found wrong, said in it. */
    problem,
    /** A save that failed, for the app's error toast; `submit` retries. */
    failure,
    setName: (name: string) => edit({ ...draft, name }),
    setDay: (day: string) => edit(moveMinutesStart(draft, { day })),
    setStart: (start: string) => edit(moveMinutesStart(draft, { start })),
    setEnd: (end: string) => edit(setMinutesEnd(draft, end)),
    setType: (patch: Partial<MinutesTypeValue>) =>
      edit({ ...draft, type: { ...draft.type, ...patch } }),
    submit: async (): Promise<void> => {
      clear();
      const result = await details.save(draft);
      if (result.ok) {
        tell(
          eventFields
            ? MINUTES_READ_COPY.details.saved
            : MINUTES_READ_COPY.details.typeSaved,
        );
        onSaved();
        return;
      }
      if ("problem" in result) {
        setProblem(MINUTES_DETAILS_PROBLEM_WORDS[result.problem]);
      } else {
        setFailure(
          actionFailure(
            result.error,
            failureLine(result.error, MINUTES_READ_COPY.details.saveFailed),
          ),
        );
      }
    },
  };
}
