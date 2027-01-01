import type { Metadata } from "next";
import { MeetingRecord } from "@/frapp/events/meeting-record";

export const metadata: Metadata = { title: "Minutes" };

/**
 * Minutes at their own address, `/meetings/<id>`: over the page they were
 * opened from, or over Meetings from a link (`meeting-record.tsx`).
 */
export default function NewFrappMeetingPage() {
  return <MeetingRecord />;
}
