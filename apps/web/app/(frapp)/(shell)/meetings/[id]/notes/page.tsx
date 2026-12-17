import type { Metadata } from "next";
import { MeetingAddress } from "@/frapp/events/meeting-address";

export const metadata: Metadata = { title: "Your notes" };

/**
 * Today's `/meetings/<id>/notes`, a note-taker's own notes, for an account
 * previewing the new look (3B12, #7290): the meeting's page, whose start
 * card holds the notes (`meeting-address.tsx`).
 */
export default async function NewFrappMeetingNotesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <MeetingAddress key={id} meetingId={id} part="notes" />;
}
