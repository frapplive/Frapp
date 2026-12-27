"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { type ReactNode, useState } from "react";
import { MINUTES_BAR_WORDS, useMinutesBar } from "@repo/hooks/meeting-capture";
import type { EventPage } from "@repo/hooks/event-page";
import { MinutesStartError, useStartMinutes } from "@repo/hooks/start-minutes";
import { useSendMeetingTranscript } from "@repo/hooks/meeting-transcript";
import { useAiSurfaces } from "@repo/hooks/use-ai-surfaces";
import { MEETING_TRANSCRIPT_COPY, MEETING_NOTES_COPY } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Menu, type MenuEntry } from "../ui/menu";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast, toast } from "../ui/toast";
import { openMinutesEditor } from "./minutes-not-yet";
import { useShellAccess } from "../shell/use-shell-access";
import { useTranscriptPicker } from "./transcript-upload";

type Ready = Extract<EventPage, { status: "ready" }>;

/**
 * The one way to start a meeting's minutes while it is on, at the head's
 * right beside Take attendance, the phone's Start minutes
 * (`apps/mobile/frapp/events/minutes-bar.tsx`), with Paul's ways
 * (2026-12-15, #8045): Record, with "Add your own notes" under it, Own notes
 * only and Upload a transcript. Record is handed the minutes while they
 * start, so its notice opens at the press, and is left out where this window
 * can't record the meeting (`onRecord`).
 * `useMinutesBar` says when it shows: while the meeting is on, for whoever
 * records minutes, until they are posted. On the officer's own draft it
 * reads Minutes.
 */
export function useMinutesStartButton(
  page: Ready | null,
  { onRecord }: { onRecord?: (minutes: Promise<string | null>) => void } = {},
): {
  /** Whether it shows: the start card waits for the meeting to end. */
  shown: boolean;
  /** Whose minutes these are is on its way: no button yet, its place held. */
  reading: boolean;
  /** The viewer's own minutes on this meeting, once there are any. */
  draftId: string | null;
  node: ReactNode;
} {
  const bar = useMinutesBar(page);
  const minutes = useStartMinutes();
  const [starting, setStarting] = useState(false);
  const transcript = useSendMeetingTranscript();
  // A transcript is drafted from, so it is offered where drafting is on: the
  // server has AI and the president has meeting notes on.
  const drafts = useAiSurfaces({
    council: useShellAccess().access.kind === "council",
  }).meetingNotes;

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
      errorToast({
        line:
          error instanceof MinutesStartError
            ? error.message
            : failureLine(error, MEETING_NOTES_COPY.startFailed),
        track: "minutes-start: message",
      });
      return null;
    } finally {
      setStarting(false);
    }
  }

  async function sendTranscript(text: string) {
    if (!page) return;
    const id = await minutesId();
    if (!id) return;
    const sent = await transcript.send({
      meetingId: id,
      eventStart: page.event.start_time,
      transcript: text,
    });
    // The page's minutes slot shows Drafting minutes once the draft is in.
    if (sent.ok) toast({ line: MEETING_TRANSCRIPT_COPY.sent });
    else errorToast({ line: sent.problem, track: "minutes-start: not sent" });
  }
  const picker = useTranscriptPicker((text) => void sendTranscript(text));

  if (!page || !bar) {
    return { shown: false, reading: false, draftId: null, node: null };
  }
  const { draftId } = bar;
  if (bar.reading) return { shown: true, reading: true, draftId, node: null };

  const entries: MenuEntry[] = [
    ...(onRecord
      ? [
          {
            label: MINUTES_BAR_WORDS.record,
            detail: MINUTES_BAR_WORDS.recordDetail,
            icon: <Symbol name="mic" />,
            // It opens the notice.
            movesFocus: true,
            onSelect: () => onRecord(minutesId()),
          },
        ]
      : []),
    {
      label: MINUTES_BAR_WORDS.ownNotes,
      icon: <Symbol name="edit" />,
      onSelect: () =>
        void minutesId().then((id) => {
          if (id) openMinutesEditor(id);
        }),
    },
    ...(drafts
      ? [
          {
            label: MINUTES_BAR_WORDS.uploadTranscript,
            icon: <Symbol name="upload" />,
            onSelect: picker.open,
          },
        ]
      : []),
  ];

  return {
    shown: true,
    reading: false,
    draftId,
    node: (
      <>
        <Menu
          label={MINUTES_BAR_WORDS.title}
          entries={entries}
          trigger={
            <Button
              label={
                bar.draftId ? MINUTES_BAR_WORDS.open : MINUTES_BAR_WORDS.start
              }
              pending={starting || transcript.pending}
            />
          }
        />
        {picker.input}
      </>
    ),
  };
}
