"use client";

import { useRouter } from "next/navigation";
import {
  MINUTES_LIST_WORDS as WORDS,
  minutesOpeningWebHref,
  minutesRowOpening,
  type MinutesListRow,
  type ResourcesIndex,
} from "@repo/hooks";
import { eventWebHref, minutesEditorWebHref } from "@repo/validation";
import { PressedMeeting } from "../ui/day-ticket";
import type { useResourceMenu } from "./resource-menu";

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
  writing?: {
    key: string | null;
    start: (row: Extract<MinutesListRow, { kind: "to-write" }>) => void;
  };
}) {
  const router = useRouter();
  const take =
    row.kind === "draft" && row.mine
      ? {
          word: WORDS.finish,
          label: WORDS.finishLabel(row.named),
          track: "Finish minutes",
          unmet: null,
          pending: false,
          onPress: () => router.push(minutesEditorWebHref(row.meetingId)),
        }
      : row.kind === "to-write" && writing
        ? {
            word: WORDS.write,
            label: WORDS.writeLabel(row.named),
            track: "Write minutes",
            unmet: null,
            pending: writing.key === row.key,
            onPress: () => writing.start(row),
          }
        : null;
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
    />
  );
}
