import { router } from "expo-router";
import {
  MINUTES_LIST_WORDS as WORDS,
  minutesRowOpening,
  type MinutesListRow,
  type ResourcesIndex,
} from "@repo/hooks";
import { asRoute } from "@/lib/href";
import { eventPath, minutesPath } from "../shell/places";
import { PressedMeeting } from "../ui/day-ticket";
import { minutesOpeningRoute } from "./open-file";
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
  const open = () =>
    router.push(
      asRoute(
        row.kind === "to-write"
          ? eventPath(row.event.id)
          : minutesOpeningRoute(minutesRowOpening(row)),
      ),
    );
  const take =
    row.kind === "draft" && row.mine
      ? {
          word: WORDS.finish,
          label: WORDS.finishLabel(row.named),
          track: "Finish minutes",
          unmet: null,
          pending: false,
          onPress: () => router.push(asRoute(minutesPath(row.meetingId))),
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
      onOpen={open}
    />
  );
}
