"use client";

import { type ReactNode, useState } from "react";
import { MINUTES_BAR_WORDS, useMinutesBar } from "@repo/hooks/meeting-capture";
import type { EventPage } from "@repo/hooks/event-page";
import { errorCopy } from "@repo/hooks/error-copy";
import { MinutesStartError, useStartMinutes } from "@repo/hooks/start-minutes";
import { MINUTES_NOT_YET_COPY } from "@repo/validation";
import { Button } from "../ui/button";
import { Menu, type MenuEntry } from "../ui/menu";
import { toast } from "../ui/toast";
import { openMinutesEditor } from "./minutes-not-yet";
import { useRecordingUpload } from "./recording-upload";

type Ready = Extract<EventPage, { status: "ready" }>;

/**
 * The one way to start a meeting's minutes while it is on, at the head's
 * right beside Take attendance (Paul, 2026-12-15: "one Start that then
 * offers Record or Write by hand"), the phone's Start minutes
 * (`apps/mobile/frapp/events/minutes-bar.tsx`). On the web it asks Write by
 * hand or Upload a recording; the web doesn't record from the browser yet.
 * `useMinutesBar` says when it shows: while the meeting is on, for whoever
 * records minutes, until they are posted. On the officer's own draft it
 * reads Minutes.
 */
export function useMinutesStartButton(page: Ready | null): {
  /** Whether it shows: the start card waits for the meeting to end. */
  shown: boolean;
  node: ReactNode;
} {
  const bar = useMinutesBar(page);
  const minutes = useStartMinutes();
  const [starting, setStarting] = useState(false);

  async function minutesId(): Promise<string | null> {
    if (bar?.draftId) return bar.draftId;
    if (!page) return null;
    setStarting(true);
    try {
      const started = await minutes.start({
        kind: "event",
        event: { id: page.event.id, name: page.event.name },
      });
      return started.id;
    } catch (error) {
      toast({
        line:
          error instanceof MinutesStartError
            ? error.message
            : errorCopy(error),
      });
      return null;
    } finally {
      setStarting(false);
    }
  }

  const upload = useRecordingUpload({
    meetingId: bar?.draftId ?? null,
    start: minutesId,
  });
  if (!page || !bar) return { shown: false, node: null };

  const entries: MenuEntry[] = [
    {
      label: MINUTES_BAR_WORDS.writeByHand,
      icon: "edit",
      onSelect: () =>
        void minutesId().then((id) => {
          if (id) openMinutesEditor(id);
        }),
    },
    ...(upload.offered
      ? [
          {
            label: MINUTES_NOT_YET_COPY.upload,
            icon: "upload" as const,
            onSelect: upload.open,
          },
        ]
      : []),
  ];

  return {
    shown: true,
    node: (
      <>
        <Menu
          label={MINUTES_BAR_WORDS.title}
          entries={entries}
          trigger={
            <Button pending={starting}>
              {bar.draftId ? MINUTES_BAR_WORDS.open : MINUTES_BAR_WORDS.start}
            </Button>
          }
        />
        {upload.line}
        {upload.dialogs}
      </>
    ),
  };
}
