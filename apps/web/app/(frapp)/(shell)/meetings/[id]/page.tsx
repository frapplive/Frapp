import type { Metadata } from "next";
import { MeetingAddress } from "@/frapp/events/meeting-address";

export const metadata: Metadata = { title: "Minutes" };

/**
 * Today's minutes address, `/meetings/<id>`, for an account previewing the
 * new look (3B12, #7290): it opens the minutes on their meeting's page in
 * Calendar, or a draft in the editor (`meeting-address.tsx`).
 */
export default async function NewFrappMeetingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <MeetingAddress key={id} meetingId={id} part="minutes" />;
}
