"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  canAll,
  EDIT_EVENT_PERMISSIONS,
  eventIsDated,
  eventTimingFieldsOf,
} from "@repo/validation";
import { useEvent, useUpdateEvent } from "./use-events";
import { useUpdateMeeting, type MeetingMinutes } from "./use-meetings";
import { usePermissionList } from "./use-user";
import {
  minutesDetailsDraftOf,
  minutesDetailsSave,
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
) {
  const queryClient = useQueryClient();
  const permissions = usePermissionList();
  const canEditEvent =
    !!meeting.event_id && canAll(EDIT_EVENT_PERMISSIONS, permissions);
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

  return { stored, canEditEvent, timesShown, saving, save };
}
