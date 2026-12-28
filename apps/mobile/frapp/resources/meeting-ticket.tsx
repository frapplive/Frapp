import { router } from "expo-router";
import {
  meetingTake,
  minutesRowOpening,
  type MeetingWriting,
  type MinutesListRow,
  type ResourcesIndex,
} from "@repo/hooks";
import { asRoute } from "@/lib/href";
import { eventPath, minutesPath } from "../shell/places";
import { minutesOpeningRoute } from "./open-file";
import type { useResourceMenu } from "./resource-menu";
import { PressedMeeting } from "@repo/ui/phone/day-ticket";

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
  const open = () =>
    router.push(
      asRoute(
        row.kind === "to-write"
          ? eventPath(row.event.id)
          : minutesOpeningRoute(minutesRowOpening(row)),
      ),
    );
  const take = meetingTake(row, {
    finish: (meetingId) => router.push(asRoute(minutesPath(meetingId))),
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
      onOpen={open}
    />
  );
}
