import type { Metadata } from "next";
import { MeetingAddress } from "@/frapp/events/meeting-address";

export const metadata: Metadata = { title: "Transcript" };

/**
 * Today's `/meetings/<id>/transcript`, for an account previewing the new
 * look (3B12, #7290): the meeting's page opened on its transcript
 * (`&part=transcript`, `meeting-address.tsx`).
 */
export default async function NewFrappMeetingTranscriptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <MeetingAddress key={id} meetingId={id} part="transcript" />;
}
