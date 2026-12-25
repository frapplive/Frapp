"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { codeOf } from "@repo/api-sdk";
import {
  MEETING_DRAFT_FAILURE_COPY,
  MEETING_NOTES_COPY,
  MEETING_NOTES_MAX_LENGTH,
  STANDARDS_MEETING_NOTE,
  meetingLocalDay,
  notesWithTranscript,
} from "@repo/validation";
import { errorCopy, failureLine } from "./error-copy";
import { useFrappClient } from "./use-frapp-client";
import {
  readBetweenNoteSaves,
  useRequestMeetingDraft,
  useSaveMeetingNotes,
} from "./use-meetings";

/**
 * Why a draft was refused, in the words the start card and the Start
 * minutes menus show (`POST /v1/meetings/:id/draft`'s codes).
 */
export function meetingDraftRefusal(error: unknown): string {
  const code = codeOf(error);
  return code === "meeting.standards_refused"
    ? STANDARDS_MEETING_NOTE
    : code === "ai.consent.required"
      ? MEETING_DRAFT_FAILURE_COPY.consent_required
      : code === "ai.chapter_off"
        ? MEETING_DRAFT_FAILURE_COPY.chapter_off
        : failureLine(error, MEETING_NOTES_COPY.startFailed);
}

export type TranscriptSent = { ok: true } | { ok: false; problem: string };

/**
 * Upload a transcript from a Start minutes menu (#8045 step 5): the
 * transcript goes under the officer's own notes, after a blank line, and the
 * minutes are drafted from them. No endpoint of its own: the drafter reads
 * the officer's notes, and a long transcript reads as one there.
 *
 * The notes are saved before the draft is asked for, so a refused draft (AI
 * off, no consent yet, the minutes moved) still leaves the transcript in
 * them for the next try; the draft endpoint checks consent before it saves.
 * The start card, which holds the notes in its box, uses its own
 * `addTranscript` instead (`useMinutesStartCard`).
 */
export function useSendMeetingTranscript(): {
  pending: boolean;
  send: (input: {
    meetingId: string;
    eventStart: string;
    transcript: string;
  }) => Promise<TranscriptSent>;
} {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const save = useSaveMeetingNotes();
  const requestDraft = useRequestMeetingDraft();
  const [pending, setPending] = useState(false);

  return {
    pending,
    send: async ({ meetingId, eventStart, transcript }) => {
      setPending(true);
      try {
        // The start card may be saving the same notes (#8475).
        const read = await readBetweenNoteSaves(queryClient, () =>
          client.GET("/v1/meetings/{id}/notes", {
            params: { path: { id: meetingId } },
          }),
        );
        if (read.error) return { ok: false, problem: errorCopy(read.error) };
        const notes = notesWithTranscript(
          read.data?.mine.notes ?? "",
          transcript,
        );
        if (notes.length > MEETING_NOTES_MAX_LENGTH) {
          return {
            ok: false,
            problem: MEETING_NOTES_COPY.tooLong(
              MEETING_NOTES_MAX_LENGTH,
              notes.length,
            ),
          };
        }
        await save.mutateAsync({
          id: meetingId,
          notes,
          builtOn: [read.data?.mine.notes ?? ""],
        });
        // The version the draft is asked against, read after the save.
        const meeting = await client.GET("/v1/meetings/{id}", {
          params: { path: { id: meetingId } },
        });
        if (meeting.error || !meeting.data) {
          return { ok: false, problem: errorCopy(meeting.error) };
        }
        await requestDraft.mutateAsync({
          id: meetingId,
          body: {
            expected_updated_at: meeting.data.updated_at,
            meeting_date: meetingLocalDay(eventStart),
          },
        });
        return { ok: true };
      } catch (error) {
        return { ok: false, problem: meetingDraftRefusal(error) };
      } finally {
        setPending(false);
      }
    },
  };
}
