"use client";

import { useRouter } from "next/navigation";
import { MinutesStartError, useStartMinutes } from "@repo/hooks/start-minutes";
import { MEETING_ENTRY_COPY } from "@repo/validation";
import { meetingHref } from "@/components/meetings/meeting-copy";
import { useToast } from "@/lib/hooks/use-toast";
import { getErrorMessage } from "@/lib/utils";

/**
 * Write minutes on an event that has none: start them with the type the
 * event's name suggests and open them. One flow for every web door to it,
 * the event's Minutes row and Activity's Minutes run (#5949). The start
 * itself is `useStartMinutes` in `@repo/hooks`, the phone's too; this adds
 * web's own way of opening them and saying what went wrong.
 *
 * Minutes someone else started meanwhile, which this member may not open,
 * answer "already started": `onStale` takes the caller's read again, which
 * leaves the stale offer out, and a toast says why nothing opened.
 */
export function useStartMinutesFor(onStale: () => unknown) {
  const router = useRouter();
  const { toast } = useToast();
  const { start, isPending } = useStartMinutes();

  async function startFor(event: { id: string; name: string }) {
    try {
      const started = await start({ kind: "event", event });
      router.push(meetingHref(started.id));
      return true;
    } catch (error) {
      if (error instanceof MinutesStartError && error.alreadyStarted) {
        void onStale();
        toast({
          title: MEETING_ENTRY_COPY.alreadyStartedTitle,
          description: MEETING_ENTRY_COPY.alreadyStartedBody,
        });
        return false;
      }
      toast({
        title: MEETING_ENTRY_COPY.startFailed,
        description: getErrorMessage(
          error instanceof MinutesStartError ? error.cause : error,
          "Try again in a moment.",
        ),
        variant: "destructive",
      });
      return false;
    }
  }

  return { startFor, isPending };
}
