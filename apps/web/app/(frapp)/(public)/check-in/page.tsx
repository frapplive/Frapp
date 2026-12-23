import { redirect } from "next/navigation";
import {
  CHECK_IN_LINK_TOKEN_PARAM,
  COUNCIL_CHECK_IN_PARAM,
  councilCheckInTarget,
} from "@repo/validation";
import { CheckInPage } from "@/frapp/council/check-in/check-in-page";

/**
 * What a council event's code opens (#8909), with an account or without one.
 * A chapter's own events have no member check-in, so an old code's
 * `/check-in?event=` goes to the event (`flip-map.js`), and any other visit to
 * Calendar.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const target = councilCheckInTarget(
    query[COUNCIL_CHECK_IN_PARAM],
    query[CHECK_IN_LINK_TOKEN_PARAM],
  );
  if (!target) redirect("/events");
  return <CheckInPage eventId={target.eventId} token={target.token} />;
}
