"use client";

import {
  meetingTake,
  minutesOpeningWebHref,
  minutesRowOpening,
  type MeetingWriting,
  type MinutesListRow,
  type ResourcesIndex,
} from "@repo/hooks";
import { eventWebHref, minutesEditorWebHref } from "@repo/validation";
import { useMeetingOpen } from "../events/open-meeting";
import type { useResourceMenu } from "./resource-menu";
import { PressedMeeting } from "@repo/ui/web/day-ticket";
import { useRouter } from "@repo/ui/web/page-move";

/**
 * A meeting in Resources as its ticket. Posted minutes open on their
 * meeting's page and hold Resources' menu; a draft opens to be written, and
 * its writer is offered Finish; a meeting with none opens itself, with Write.
 */
export function MeetingTicket({
  row,
  index,
  menu,
  writing,
}: {
  row: MinutesListRow;
  index: ResourcesIndex;
  menu: ReturnType<typeof useResourceMenu>;
  /** Starts a meeting's minutes, on the page that lists those with none. */
  writing?: MeetingWriting;
}) {
  const router = useRouter();
  const current = useMeetingOpen(
    row.kind === "to-write" ? row.event.id : row.eventId,
    row.kind === "to-write" ? null : row.meetingId,
  );
  const take = meetingTake(row, {
    finish: (meetingId) => router.push(minutesEditorWebHref(meetingId)),
    writing,
  });
  return (
    <PressedMeeting
      track="Meeting in Resources"
      title={row.title}
      named={row.named}
      label={row.label}
      day={row.day}
      line={row.line ?? undefined}
      points={row.points}
      color={row.color}
      take={take}
      menu={
        row.kind === "posted" ? menu.fileEntries(index, row.doc) : undefined
      }
      href={
        row.kind === "to-write"
          ? eventWebHref(row.event.id)
          : minutesOpeningWebHref(minutesRowOpening(row))
      }
      current={current}
    />
  );
}
