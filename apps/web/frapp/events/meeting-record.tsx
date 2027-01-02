"use client";

import { useEffect } from "react";
import { useChatOnly, useMeeting } from "@repo/hooks";
import {
  isMinutesPart,
  minutesEditorWebHref,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import {
  usePathname,
  useRouter,
  useSearchParams,
} from "@repo/ui/web/page-move";
import { meetingAt, type MeetingAddress } from "../shell/opens-as";
import { EventPage } from "./event-page";
import { MeetingMinutesPage } from "./meeting-minutes-page";
import { MinutesPartPage } from "./minutes-part";

/**
 * Minutes at their own address, over whatever page they were opened from: a
 * row in Resources, a link, a notification, Copy link (cutover 3B12, #7290).
 *
 * - `/meetings/<id>`: on their meeting's page, or on one of their own when
 *   they have no event (#7809). A draft goes on to where it is written.
 * - `/meetings/<id>/transcript`: the transcript on its own, so the minutes
 *   can be read beside it.
 * - `/meetings/<id>/notes`: a note-taker's own notes, which the meeting's
 *   page holds (3B5).
 *
 * `&part=` is one part of them, in the same pane.
 */
export function MeetingRecord() {
  const meeting = meetingAt(usePathname() ?? "");
  return meeting && <Minutes key={meeting.meetingId} {...meeting} />;
}

function Minutes({ meetingId, part: page }: MeetingAddress) {
  const router = useRouter();
  const meeting = useMeeting(meetingId).data;
  const own = useSearchParams()?.get(WEB_ADDRESS_PARAMS.meetings.part) ?? null;
  const part = page === "transcript" ? page : own;
  const eventId = meeting?.event_id;
  // A chat only chapter's draft reads here, as nothing writes it (#8877).
  const chatOnly = useChatOnly();
  const draft = meeting?.status === "draft" && !chatOnly;
  const writes = draft && !(eventId && (page === "notes" || part));
  useEffect(() => {
    if (writes) router.replace(minutesEditorWebHref(meetingId));
  }, [router, writes, meetingId]);
  if (isMinutesPart(part)) {
    return eventId ? (
      <MinutesPartPage key={part} eventId={eventId} part={part} />
    ) : (
      <MinutesPartPage key={part} meetingId={meetingId} part={part} />
    );
  }
  return eventId && !writes ? (
    <EventPage key={eventId} eventId={eventId} />
  ) : (
    <MeetingMinutesPage meetingId={meetingId} />
  );
}
