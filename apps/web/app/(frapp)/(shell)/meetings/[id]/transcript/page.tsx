import type { Metadata } from "next";
import { MeetingRecord } from "@/frapp/events/meeting-record";
import { MEETING_PAGE_TITLES } from "@/frapp/shell/pages";

export const metadata: Metadata = { title: MEETING_PAGE_TITLES.transcript };

/**
 * `/meetings/<id>/transcript`: what was said, with the minutes beside it when
 * they opened it (`meeting-record.tsx`).
 */
export default function NewFrappMeetingTranscriptPage() {
  return <MeetingRecord />;
}
