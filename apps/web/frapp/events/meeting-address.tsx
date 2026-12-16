"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  minutesOpening,
  minutesOpeningWebHref,
  useMeeting,
  type MeetingMinutes,
} from "@repo/hooks";
import {
  MINUTES_PAGE_COPY,
  WEB_ADDRESS_PARAMS,
  eventWebHref,
  minutesWebHref,
  type MinutesPart,
} from "@repo/validation";
import { currentAppAddress } from "../preview.js";
import { Pane, PaneBody } from "../ui/pane";
import { Skeleton, SkeletonLine } from "../ui/states";

/** The transcript's part of a meeting's minutes, on its own page (3B4). */
const TRANSCRIPT: MinutesPart = "transcript";

/** Today's three minutes addresses: `/meetings/<id>`, `/notes`, `/transcript`. */
export type MeetingAddressPart = "minutes" | "notes" | "transcript";

/**
 * Where today's `/meetings/<id>` addresses open in the new look (cutover
 * 3B12, #7290). A link, a notification, a bookmark or Copy link names the
 * minutes there; the new look shows them on their meeting's page in
 * Calendar, so the address goes on:
 *
 * - `/meetings/<id>`: where a press on the minutes goes
 *   (`minutesOpeningWebHref`): posted minutes on their event's page, a
 *   draft in the one-page editor.
 * - `/meetings/<id>/transcript`: the same, opened on the transcript
 *   (`&part=transcript`, 3B4). A draft has no posted transcript yet, so it
 *   opens in the editor.
 * - `/meetings/<id>/notes`: a note-taker's own notes, which the event
 *   page's start card holds (3B5), so the event's page.
 *
 * Posted minutes with no event open on their own page (`?meeting=<id>`,
 * #7809), the transcript there too; a note-taker's notes of them, and a
 * read that failed (gone, the meetings module off, no access), stay on
 * today's page at the same address, marked for it (`currentAppAddress`),
 * as a page the new look can't open does.
 */
export function meetingAddressTarget(
  meetingId: string,
  part: MeetingAddressPart,
  meeting: Pick<MeetingMinutes, "event_id" | "status"> | null,
  search = "",
): string {
  const today = () =>
    currentAppAddress(
      part === "minutes"
        ? minutesWebHref(meetingId)
        : `${minutesWebHref(meetingId)}/${part}`,
      search,
    );
  if (!meeting) return today();
  if (part === "notes") {
    return meeting.event_id ? eventWebHref(meeting.event_id) : today();
  }
  const opening = minutesOpening(meetingId, meeting);
  if (opening.kind === "today") return today();
  const href = minutesOpeningWebHref(opening);
  if (
    part === "transcript" &&
    (opening.kind === "event" || opening.kind === "meeting")
  ) {
    const query = new URLSearchParams();
    query.set(WEB_ADDRESS_PARAMS.events.part, TRANSCRIPT);
    return `${href}&${query.toString()}`;
  }
  return href;
}

/**
 * The page behind today's minutes addresses, for an account previewing the
 * new look (`MEETING_ADDRESSES` in `preview.js`): it reads the
 * minutes and replaces itself with where they open
 * ({@link meetingAddressTarget}), so Back skips it.
 */
export function MeetingAddress({
  meetingId,
  part,
}: {
  meetingId: string;
  part: MeetingAddressPart;
}) {
  const router = useRouter();
  const meeting = useMeeting(meetingId);
  const read = meeting.data;
  const failed = read === undefined && meeting.isError;

  useEffect(() => {
    if (read === undefined && !failed) return;
    router.replace(
      meetingAddressTarget(
        meetingId,
        part,
        read ?? null,
        window.location.search,
      ),
    );
  }, [router, meetingId, part, read, failed]);

  return (
    <Pane>
      <PaneBody>
        <Skeleton label={MINUTES_PAGE_COPY.loading}>
          <SkeletonLine />
          <SkeletonLine />
        </Skeleton>
      </PaneBody>
    </Pane>
  );
}
