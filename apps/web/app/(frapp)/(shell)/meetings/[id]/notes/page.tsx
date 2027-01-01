import type { Metadata } from "next";
import { MeetingRecord } from "@/frapp/events/meeting-record";

export const metadata: Metadata = { title: "Your notes" };

/**
 * `/meetings/<id>/notes`, a note-taker's own notes: the meeting's page, whose
 * start card holds them (`meeting-record.tsx`).
 */
export default function NewFrappMeetingNotesPage() {
  return <MeetingRecord />;
}
