import type { Metadata } from "next";
import { MeetingRecord } from "@/frapp/events/meeting-record";

export const metadata: Metadata = { title: "Transcript" };

/**
 * `/meetings/<id>/transcript`: what was said, with the minutes beside it when
 * they opened it (`meeting-record.tsx`).
 */
export default function NewFrappMeetingTranscriptPage() {
  return <MeetingRecord />;
}
