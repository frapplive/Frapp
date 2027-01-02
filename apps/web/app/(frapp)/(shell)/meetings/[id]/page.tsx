import type { Metadata } from "next";
import { MeetingRecord } from "@/frapp/events/meeting-record";
import { MEETING_PAGE_TITLES } from "@/frapp/shell/pages";

export const metadata: Metadata = { title: MEETING_PAGE_TITLES.minutes };

/**
 * Minutes at their own address, `/meetings/<id>`: over the page they were
 * opened from, or over Meetings from a link (`meeting-record.tsx`).
 */
export default function NewFrappMeetingPage() {
  return <MeetingRecord />;
}
