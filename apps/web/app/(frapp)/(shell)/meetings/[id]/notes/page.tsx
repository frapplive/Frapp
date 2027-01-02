import type { Metadata } from "next";
import { MeetingRecord } from "@/frapp/events/meeting-record";
import { MEETING_PAGE_TITLES } from "@/frapp/shell/pages";

export const metadata: Metadata = { title: MEETING_PAGE_TITLES.notes };

/**
 * `/meetings/<id>/notes`, a note-taker's own notes: the meeting's page, whose
 * start card holds them (`meeting-record.tsx`).
 */
export default function NewFrappMeetingNotesPage() {
  return <MeetingRecord />;
}
