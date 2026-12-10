import { useState } from "react";
import { useChannels } from "./use-chat";
import {
  chatReportCopy,
  removalFailureMessage,
  resolutionFailureMessage,
} from "./chat-report-copy";
import {
  useRemoveReportedMessage,
  useResolveChatReport,
  type ChatReportResolution,
  type ReportedMessageTimeline,
} from "./use-chat-reports";
import type { ChatReport } from "./use-chat-safety";

/**
 * The report queue's actions (#2257, #2311), one model for every queue that
 * shows them: web's new Settings queue (`apps/web/frapp/settings/
 * chapter-chat-page.tsx`), the phone's (`apps/mobile/frapp/settings/
 * chapter-chat-screen.tsx`) and today's Chat admin card
 * (`apps/web/components/chat-admin/chat-reports-card.tsx`).
 *
 * **Held above the status tabs.** The busy map is per report, so acting on
 * one leaves the others live (the shared mutation's own `isPending` describes
 * only its latest call), and it lives in the queue, not the list: a tab
 * switch remounts the list, and state kept there would drop a write still in
 * flight and bring its row back with live buttons, inviting a second write
 * the first hasn't finished.
 *
 * Each app has its own toast and its own confirm, so the toast comes in as
 * `tell` and Remove is the step after the confirm: the caller asks first,
 * then calls `remove`.
 */

/** What a row is doing: one of the resolutions, or Remove. */
export type ReportQueueAction = ChatReportResolution | "remove";

/** How a write went, for the app's toast (a failure may be styled apart). */
export type ReportQueueTone = "done" | "failed";

/** The closed line for a viewer whose role can't review reports. */
export const REPORT_QUEUE_CANT_REVIEW =
  "Your role can't review reported messages.";

/** The chapter's audit log channel's id, or `null` while unknown or absent. */
export function useAuditLogChannelId(): string | null {
  const { data } = useChannels();
  if (!Array.isArray(data)) return null;
  const auditLog = (
    data as { id: string; is_audit_log?: boolean | null }[]
  ).find((channel) => channel.is_audit_log === true);
  return auditLog?.id ?? null;
}

export function useReportQueueActions({
  timeline,
  tell,
}: {
  /** The chat timeline a removal updates (`@repo/chat-core`'s). */
  timeline: ReportedMessageTimeline;
  /** The app's toast. */
  tell: (line: string, tone: ReportQueueTone) => void;
}) {
  const resolveMutation = useResolveChatReport();
  const removeMutation = useRemoveReportedMessage(timeline);
  // The audit log (#3909) keeps Frapp's entries: a report on one offers no
  // Remove. Until the channel list loads, Remove shows and the API refuses it.
  const auditLogId = useAuditLogChannelId();
  const [busy, setBusy] = useState<Readonly<Record<string, ReportQueueAction>>>(
    {},
  );

  const mark = (id: string, action: ReportQueueAction | null) =>
    setBusy((current) => {
      const next = { ...current };
      if (action) next[id] = action;
      else delete next[id];
      return next;
    });

  return {
    /** Each report's write in flight, by report id. */
    busy,
    auditLogId,
    /** Mark reviewed, Dismiss or Mark actioned. */
    resolve: async (
      report: ChatReport,
      next: ChatReportResolution,
    ): Promise<void> => {
      mark(report.id, next);
      try {
        await resolveMutation.mutateAsync({ id: report.id, status: next });
        tell(chatReportCopy.toast[next], "done");
      } catch (error) {
        tell(resolutionFailureMessage(error, next), "failed");
      } finally {
        mark(report.id, null);
      }
    },
    /**
     * Remove, once the officer has confirmed. An already-removed message is a
     * success said as such, never an error blaming anyone; a failure is told
     * by what the server could have done (`removalFailureMessage`).
     */
    remove: async (report: ChatReport): Promise<void> => {
      mark(report.id, "remove");
      try {
        const result = await removeMutation.mutateAsync(report);
        tell(
          result.message_already_deleted
            ? chatReportCopy.toast.alreadyRemoved
            : chatReportCopy.toast.removed,
          "done",
        );
      } catch (error) {
        tell(removalFailureMessage(error), "failed");
      } finally {
        mark(report.id, null);
      }
    },
  };
}
