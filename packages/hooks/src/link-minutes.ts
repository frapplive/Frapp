"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { codeOf } from "@repo/api-sdk";
import { localDateTimeToIso } from "@repo/chat-core/dispatch";
import {
  EVENT_FORM_LABELS,
  eventFormDraftOfTimes,
  withEventFormDate,
  withEventFormEnd,
  withEventFormStart,
  type EventFormDraft,
} from "@repo/chat-core/event-form";
import { can, emptyAttendanceDraft, MINUTES_LINK_COPY } from "@repo/validation";
import { canTryAgain, failureLine } from "./error-copy";
import { useWhoChoices, type WhoChoice } from "./event-who-choices";
import { useChapterEventsOff, useEventWhoReach } from "./event-who-reach";
import type { MinutesEditor } from "./minutes-editor";
import {
  NEW_MINUTES_FIRST_ROWS,
  useNewMinutes,
  type NewMinutesRow,
} from "./new-minutes";
import {
  useLinkMeetingEvent,
  useUnlinkMeetingEvent,
  type LinkMeetingEventBody,
  type MeetingMinutes,
} from "./use-meetings";
import { usePermissionList } from "./use-user";

/**
 * Link a meeting (#8302; `spec/behavior/meetings.md` § Linking a meeting
 * later): the pill on minutes with no meeting, its list, and its Add it to
 * the calendar step, worked out once for web's popover
 * (`apps/web/frapp/minutes/link-meeting.tsx`) and the phone's sheet
 * (`apps/mobile/frapp/minutes/link-meeting.tsx`).
 *
 * The list is New minutes' own (`useNewMinutes`) less the meetings that
 * already have minutes. A press links at once, and the toast's Undo takes it
 * back, so nothing is confirmed first.
 */

/** What the app says once a link lands or doesn't, as its toast takes it. */
export interface LinkMinutesNotice {
  line: string;
  /** Names the toast in the record: `line` can carry a meeting's name. */
  track: string;
  undo?: () => void;
  /** It didn't happen: the error toast (#8544) says it. */
  failed?: boolean;
  /** Does it again, on a failure trying again can fix (`canTryAgain`). */
  again?: () => void;
}

/** The Add it to the calendar step. */
export interface LinkMinutesForm {
  draft: EventFormDraft;
  /** Role ids invited; none is everyone. */
  roleIds: readonly string[];
  setName: (name: string) => void;
  setDate: (day: string) => void;
  setStart: (time: string) => void;
  setEnd: (time: string) => void;
  /** Who is invited, as the pill says it. */
  invitedLine: string;
  /** The finder: the chapter's roles, with Everyone above them. */
  choices: readonly WhoChoice[];
  choicesLoading: boolean;
  invites: (choice: WhoChoice) => boolean;
  toggleRole: (choice: WhoChoice, on: boolean) => void;
  everyone: { label: string; on: boolean; onToggle: (on: boolean) => void };
  /** Why Add and link waits, or null. */
  unmet: string | null;
  submit: () => void;
}

export interface LinkMinutes {
  open: boolean;
  setOpen: (open: boolean) => void;
  step: "pick" | "add";
  /** Null when this member can't put a meeting on the calendar. */
  toAdd: (() => void) | null;
  toPick: () => void;
  /** The meetings with no minutes, newest first; null until they are read. */
  rows: readonly NewMinutesRow[] | null;
  /** Null once every row shows. */
  showOlder: (() => void) | null;
  failed: { error: unknown; retrying: boolean; retry: () => void } | null;
  pick: (row: NewMinutesRow) => void;
  /** A link is on its way: every row and Add and link wait. */
  linking: boolean;
  form: LinkMinutesForm;
}

/** The body Add and link sends, or null while a time doesn't read. */
function newMeetingBodyOf(
  draft: Pick<
    EventFormDraft,
    "name" | "date" | "endDate" | "startTime" | "endTime"
  >,
  roleIds: readonly string[],
): LinkMeetingEventBody | null {
  const name = draft.name.trim();
  const start = localDateTimeToIso(draft.date, draft.startTime);
  const end = localDateTimeToIso(draft.endDate, draft.endTime);
  if (!name || !start || !end) return null;
  return {
    new_event: {
      name,
      start_time: start,
      end_time: end,
      ...(roleIds.length > 0 ? { role_ids: [...roleIds] } : {}),
    },
  };
}

const HALF_HOUR_MS = 30 * 60_000;

/**
 * What the step opens on. A draft's own start is when it was begun, so the
 * meeting is put on the half hour before; posted minutes whose event was
 * deleted keep its name and start.
 */
function newMeetingDraftOf(
  meeting: Pick<MeetingMinutes, "status" | "event_name" | "event_start_time">,
): EventFormDraft {
  const posted = meeting.status === "posted";
  const at = Date.parse(meeting.event_start_time);
  const start = posted ? at : Math.floor(at / HALF_HOUR_MS) * HALF_HOUR_MS;
  return eventFormDraftOfTimes({
    name: posted ? meeting.event_name : "",
    description: "",
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + 2 * HALF_HOUR_MS).toISOString(),
  });
}

export function useLinkMinutes({
  meeting,
  editor,
  say,
  onUndone,
}: {
  meeting: Pick<
    MeetingMinutes,
    "id" | "status" | "event_name" | "event_start_time"
  >;
  /** The editor that holds these minutes, whose typing a link must keep. */
  editor?: Pick<MinutesEditor, "linkEvent" | "unlinkEvent">;
  say: (notice: LinkMinutesNotice) => void;
  /** Undo landed, for a page the link itself moved on from. */
  onUndone?: () => void;
}): LinkMinutes {
  const link = useLinkMeetingEvent();
  const unlink = useUnlinkMeetingEvent();
  const permissions = usePermissionList();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"pick" | "add">("pick");
  const [older, setOlder] = useState(false);
  const [linking, setLinking] = useState(false);
  // The latch a second press reads before the first one's render lands.
  const busy = useRef(false);
  // Try again sends the form as it stands then, not as it was when it failed.
  const submitAsItStands = useRef(() => {});
  const [draft, setDraft] = useState(() => newMeetingDraftOf(meeting));
  const [roleIds, setRoleIds] = useState<readonly string[]>([]);
  const list = useNewMinutes(open);
  const adding = open && step === "add";
  const who = useWhoChoices({ enabled: adding });
  const off = useChapterEventsOff({ enabled: adding });
  const everyone = useMemo(() => emptyAttendanceDraft(off ?? []), [off]);
  const reach = useEventWhoReach(everyone, { enabled: adding });

  const free = useMemo(
    () => list.rows?.filter((row) => !row.opening && !row.taken) ?? null,
    [list.rows],
  );

  const undo = async () => {
    try {
      await (editor ? editor.unlinkEvent() : unlink.mutateAsync(meeting.id));
      onUndone?.();
    } catch (error) {
      say({
        line: failureLine(error, MINUTES_LINK_COPY.undoFailed),
        track: "link-minutes: undo failed",
        failed: true,
        again: canTryAgain(error) ? () => void undo() : undefined,
      });
    }
  };

  const send = async (
    body: LinkMeetingEventBody,
    name: string,
    eventId: string | null,
  ) => {
    if (busy.current) return;
    busy.current = true;
    setLinking(true);
    try {
      await (editor
        ? editor.linkEvent(body)
        : link.mutateAsync({ id: meeting.id, body }));
      setOpen(false);
      setStep("pick");
      setDraft(newMeetingDraftOf(meeting));
      setRoleIds([]);
      say({
        line: MINUTES_LINK_COPY.linked(name),
        track: "link-minutes: linked",
        undo: () => void undo(),
      });
    } catch (error) {
      if (eventId && codeOf(error) === "meeting.already_started") {
        list.markTaken(eventId);
        say({
          line: MINUTES_LINK_COPY.taken(name),
          track: "link-minutes: taken",
          failed: true,
        });
      } else if (codeOf(error) === "meeting.link_leaves_you_out") {
        say({
          line: MINUTES_LINK_COPY.leavesYouOut,
          track: "link-minutes: leaves you out",
          failed: true,
        });
      } else {
        say({
          line: failureLine(error, MINUTES_LINK_COPY.failed),
          track: "link-minutes: failed",
          failed: true,
          again: canTryAgain(error)
            ? () =>
                eventId
                  ? void send(body, name, eventId)
                  : submitAsItStands.current()
            : undefined,
        });
      }
    } finally {
      busy.current = false;
      setLinking(false);
    }
  };

  const body = newMeetingBodyOf(draft, roleIds);
  const submit = () => {
    if (body) void send(body, draft.name.trim(), null);
  };
  useEffect(() => {
    submitAsItStands.current = submit;
  });
  // Only roles: the server invites by role, not by tier or by person.
  const choices = who.choices.filter(
    (choice) => choice.kind === "role" && !choice.id.startsWith("tier:"),
  );
  const mayAdd =
    can("events:create", permissions) || can("meetings:record", permissions);

  return {
    open,
    setOpen: (next) => {
      setOpen(next);
      // What was typed for a new meeting stays for the next time it opens.
      if (!next) {
        setStep("pick");
        setOlder(false);
      }
    },
    step,
    toAdd: mayAdd ? () => setStep("add") : null,
    toPick: () => setStep("pick"),
    rows: free && !older ? free.slice(0, NEW_MINUTES_FIRST_ROWS) : free,
    showOlder:
      free && !older && free.length > NEW_MINUTES_FIRST_ROWS
        ? () => setOlder(true)
        : null,
    failed: list.failed
      ? { error: list.error, retrying: list.retrying, retry: list.retry }
      : null,
    pick: (row) => void send({ event_id: row.eventId }, row.name, row.eventId),
    linking,
    form: {
      draft,
      roleIds,
      setName: (name) => setDraft((was) => ({ ...was, name })),
      setDate: (day) => setDraft((was) => withEventFormDate(was, day)),
      setStart: (time) => setDraft((was) => withEventFormStart(was, time)),
      setEnd: (time) => setDraft((was) => withEventFormEnd(was, time)),
      invitedLine:
        roleIds.length > 0
          ? roleIds.map((id) => who.nameOf("role", id)).join(", ")
          : EVENT_FORM_LABELS.everyone(null),
      choices,
      choicesLoading: who.loading,
      invites: (choice) => roleIds.includes(choice.id),
      toggleRole: (choice, on) =>
        setRoleIds((was) =>
          on
            ? [...was.filter((id) => id !== choice.id), choice.id]
            : was.filter((id) => id !== choice.id),
        ),
      everyone: {
        label: EVENT_FORM_LABELS.everyone(reach.everyone),
        on: roleIds.length === 0,
        // Picking a role is what narrows it, so Everyone only turns on.
        onToggle: (on) => {
          if (on) setRoleIds([]);
        },
      },
      unmet: body ? null : MINUTES_LINK_COPY.nameNeeded,
      submit,
    },
  };
}
