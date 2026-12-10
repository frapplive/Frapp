"use client";

import {
  CALENDAR_LINK_COPY,
  calendarAppLinks,
  useCalendarFeedLink,
  useResetCalendarFeedLink,
} from "@repo/hooks";
import { useConfirmDialog } from "@/components/shared/confirm-dialog";
import { useToast } from "@/lib/hooks/use-toast";

/**
 * The private calendar link's Copy and Reset (`spec/behavior/events.md`
 * § Calendar subscription), for the two web screens that offer it: the Events
 * Subscribe menu and Settings → Linked apps' Calendar apps row
 * (`components/linked-apps/calendar-apps-row.tsx`; #5407, #6032). One copy,
 * so the two say the same thing.
 *
 * `enabled` is whether the link is wanted yet: it is made the first time a
 * member asks for it, so pass true only once they open the menu or press
 * Copy (`useCalendarFeedLink`).
 */
export function useCalendarLinkActions({ enabled }: { enabled: boolean }) {
  const link = useCalendarFeedLink({ enabled });
  const reset = useResetCalendarFeedLink();
  const { confirm, confirmDialog } = useConfirmDialog();
  const { toast } = useToast();
  const apps = link.data ? calendarAppLinks(link.data) : null;

  async function copyLink(url = link.data?.url) {
    if (!url) return;
    try {
      // Inside the try: without a secure context `navigator.clipboard` is
      // undefined and the call throws before any promise exists.
      await navigator.clipboard.writeText(url);
      toast({
        description: CALENDAR_LINK_COPY.copied,
      });
    } catch {
      toast({
        variant: "destructive",
        title: CALENDAR_LINK_COPY.copyFailedTitle,
        description: CALENDAR_LINK_COPY.copyFailedLine,
      });
    }
  }

  async function resetLink() {
    const ok = await confirm({
      title: CALENDAR_LINK_COPY.resetTitle,
      description: CALENDAR_LINK_COPY.resetLine,
      confirmLabel: CALENDAR_LINK_COPY.resetConfirm,
      tone: "destructive",
    });
    if (!ok) return;
    try {
      await reset.mutateAsync();
      toast({
        description: CALENDAR_LINK_COPY.resetDone,
      });
    } catch {
      toast({
        variant: "destructive",
        description: CALENDAR_LINK_COPY.resetFailed,
      });
    }
  }

  return {
    link,
    apps,
    copyLink,
    resetLink,
    resetting: reset.isPending,
    confirmDialog,
  };
}
