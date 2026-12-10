"use client";

import {
  errorCopy,
  GOOGLE_CALENDAR_CONNECT_COPY,
  GOOGLE_CALENDAR_RETURN_COPY,
  googleCalendarDisconnectCopy,
  useDisconnectGoogleCalendar,
  useGoogleCalendarStatus,
  useStartGoogleCalendarConnect,
  type GoogleCalendarWebReturn,
} from "@repo/hooks";
import { useConfirmDialog } from "@/components/shared/confirm-dialog";
import { useToast } from "@/lib/hooks/use-toast";
import { useGoogleCalendarReturn as useSharedGoogleCalendarReturn } from "@/lib/linked-apps/returns";

export { GOOGLE_CALENDAR_WEB } from "@repo/hooks";

/**
 * Google Calendar's connect and disconnect for one web screen: the Events
 * Subscribe menu or Settings → Linked apps (#5407; Settings → Calendar until
 * #6032 folded it into Linked apps).
 * `webReturn` is that screen, so Google's sign-in comes back to it and the
 * member sees the row they pressed now reading Connected.
 */
export function useGoogleCalendarConnection(
  webReturn: GoogleCalendarWebReturn,
) {
  const status = useGoogleCalendarStatus();
  const start = useStartGoogleCalendarConnect();
  const disconnectMutation = useDisconnectGoogleCalendar();
  const { confirm, confirmDialog } = useConfirmDialog();
  const { toast } = useToast();

  async function connect() {
    try {
      const url = await start.mutateAsync({ client: "web", webReturn });
      window.location.assign(url);
    } catch (error) {
      toast({
        variant: "destructive",
        description: errorCopy(error, GOOGLE_CALENDAR_CONNECT_COPY.openFailed),
      });
    }
  }

  async function disconnect() {
    const ok = await confirm({
      ...googleCalendarDisconnectCopy(status.data?.google_email),
      confirmLabel: "Disconnect",
      tone: "destructive",
    });
    if (!ok) return;
    try {
      await disconnectMutation.mutateAsync();
      toast({ description: GOOGLE_CALENDAR_CONNECT_COPY.disconnected });
    } catch (error) {
      toast({
        variant: "destructive",
        description: errorCopy(
          error,
          GOOGLE_CALENDAR_CONNECT_COPY.disconnectFailed,
        ),
      });
    }
  }

  return {
    status,
    connect,
    disconnect,
    connecting: start.isPending,
    disconnecting: disconnectMutation.isPending,
    confirmDialog,
  };
}

/**
 * Finishes a Google sign-in when Google sends the member back to the screen
 * that started it. Mount it once per screen. The reading, stripping and
 * spend-once are shared with the new Settings (`lib/linked-apps/returns.ts`).
 */
export function useGoogleCalendarReturn() {
  const { toast } = useToast();
  useSharedGoogleCalendarReturn({
    returned: (kind) =>
      toast({
        variant: kind === "denied" ? undefined : "destructive",
        description: GOOGLE_CALENDAR_RETURN_COPY[kind],
      }),
    // The toast a finished sign-in shows, wherever it lands.
    connected: () =>
      toast({
        title: GOOGLE_CALENDAR_CONNECT_COPY.connectedTitle,
        description: GOOGLE_CALENDAR_CONNECT_COPY.connectedLine,
      }),
    confirmFailed: (error) =>
      toast({
        variant: "destructive",
        description: errorCopy(error, GOOGLE_CALENDAR_RETURN_COPY.failed, {
          serverWritesForMembers: true,
        }),
      }),
  });
}
