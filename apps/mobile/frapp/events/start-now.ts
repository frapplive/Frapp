import { failureLine } from "@repo/hooks/error-copy";
import { ask } from "@/lib/ask";
import {
  EVENT_PAGE_WORDS,
  useStartNow,
  type EventPage,
} from "@repo/hooks/event-page";
import { errorToast } from "@repo/ui/phone/toast";

type Ready = Extract<EventPage, { status: "ready" }>;

/**
 * Start now, the bar's one button in the two hours before a meeting, for
 * whoever may edit it (Paul, 2026-12-15). One question in the app's own
 * dialog, then the page is the live one: check-in opens and Take
 * attendance and Start minutes take the bar. The calendar keeps the
 * meeting's time (`useStartNow`). Web's is at the head's right
 * (`apps/web/frapp/events/start-now.tsx`). `null` when it isn't offered.
 */
export function useStartNowButton(
  page: Ready | null,
): { label: string; pending: boolean; onPress: () => void } | null {
  const save = useStartNow(page ? page.event : null);
  const offer = page?.startNow ?? null;
  if (!offer) return null;
  return {
    label: EVENT_PAGE_WORDS.startNow,
    pending: save.pending,
    onPress: () =>
      void ask({
        title: offer.question,
        body: offer.detail,
        confirmLabel: EVENT_PAGE_WORDS.startNowConfirm,
        cancelLabel: EVENT_PAGE_WORDS.startNowCancel,
      }).then(async (yes) => {
        if (!yes) return;
        try {
          await save.start();
        } catch (error) {
          errorToast({
            line: failureLine(error, EVENT_PAGE_WORDS.startNowFailed),
          });
        }
      }),
  };
}
