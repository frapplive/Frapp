"use client";

import { useMemo, useState } from "react";
import type { ActionFailure } from "@repo/chat-core/failed-send-notice";
import {
  editMentionPicks,
  mentionPicksIn,
  recordTokensAsLabels,
  type MentionPick,
  type MentionRolePick,
} from "@repo/validation";
import { useComposerMentions } from "./composer-mentions";
import { failureLine } from "./error-copy";
import {
  SCHEDULE_COPY,
  scheduleAtParts,
  scheduleDayRange,
  scheduledLine,
  scheduledSoonestFirst,
  scheduleParts,
  scheduleTimeProblem,
  scheduleTimeWord,
} from "./scheduled-message-times";
import {
  actionFailure,
  useFailureLine,
  type SaysToasts,
} from "./use-failure-line";
import { useRecordMentionLabelFor } from "./record-mentions";
import {
  useDeleteScheduledMessage,
  useScheduledMessages,
  useSendScheduledMessageNow,
  useUpdateScheduledMessage,
  type ScheduledMessage,
} from "./use-scheduled-messages";

/**
 * What the member has scheduled in a conversation, or with `threadRootId` in
 * one thread, and what its list does (R15Messages, #4956, #5005), on web
 * and the phone alike (`apps/{web,mobile}/frapp/chat/scheduled.tsx`), which
 * draw it and say where each press leads.
 */
export function useScheduledLine(
  channelId: string,
  threadRootId: string | null,
  toasts: SaysToasts,
) {
  const { toast, errorToast } = toasts;
  const { data } = useScheduledMessages(channelId, threadRootId);
  const rows = useMemo(() => scheduledSoonestFirst(data ?? []), [data]);
  const [failure, setFailure] = useState<
    (ActionFailure & { id: string }) | null
  >(null);
  const send = useSendScheduledMessageNow();
  const remove = useDeleteScheduledMessage();
  const now = new Date();
  const sendNow = (id: string) => {
    setFailure(null);
    send.mutate(id, {
      onSuccess: () => {
        toast({ line: SCHEDULE_COPY.sent });
      },
      onError: (error) =>
        setFailure({
          ...actionFailure(
            error,
            failureLine(error, SCHEDULE_COPY.couldntSend),
          ),
          id,
        }),
    });
  };
  useFailureLine(toasts, failure, {
    track: "Scheduled messages: send now failed",
    retry: () => {
      if (failure) sendNow(failure.id);
    },
  });
  return {
    /** Soonest first. */
    rows,
    now,
    /** The line above the box; `null` while nothing is scheduled. */
    line: scheduledLine(rows, now),
    sendNow,
    sending: send.isPending,
    /** Deletes it, and runs `settled` whether or not that worked. */
    remove: (id: string, settled: () => void) =>
      remove.mutate(id, {
        onSuccess: settled,
        onError: (error) => {
          settled();
          errorToast({
            line: failureLine(error, SCHEDULE_COPY.couldntDelete),
          });
        },
      }),
    removing: remove.isPending,
  };
}

/** What an edit's `@` list holds, for its save (each app's `useMentionList`). */
export interface EditedMentions {
  bodyFor: (text: string) => string;
  picksFor: (text: string) => MentionPick[];
  rolePicksFor: (text: string) => MentionRolePick[];
}

/**
 * A scheduled message's words and time while they are edited. The picks ride
 * the save (#3835): this edit's own first, then the stored ones, so a typo
 * fix keeps its mentions reaching the members picked; a role picked here
 * goes by its id (#7614). One that didn't send opens with its time empty,
 * and left empty it goes as soon as it is saved.
 *
 * `origins` are the addresses this app's own links are read on, besides
 * production's. Mount it per opening, so each starts from what is saved.
 */
export function useScheduledEdit(
  row: ScheduledMessage,
  origins: readonly string[],
) {
  const update = useUpdateScheduledMessage();
  const failed = row.status === "failed";
  const mentions = useComposerMentions(row.channel_id);
  const { members, roles } = mentions;
  const linkLabelFor = useRecordMentionLabelFor();
  const [opened] = useState(() => {
    const shown = recordTokensAsLabels(
      row.content,
      linkLabelFor,
      undefined,
      origins,
    );
    return {
      text: shown.text,
      /** The records its words already link, drawn as their labels. */
      links: shown.picks,
      parts: failed
        ? { date: "", time: "" }
        : scheduleParts(new Date(row.send_at)),
      days: scheduleDayRange(new Date()),
    };
  });
  const [text, setText] = useState(opened.text);
  const [date, setDate] = useState(opened.parts.date);
  const [time, setTime] = useState(opened.parts.time);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  // Only both empty: a failed message sends as soon as it is saved.
  const sendAtOnce = failed && !date && !time;
  const at = scheduleAtParts(date, time);
  const problem = sendAtOnce ? null : scheduleTimeProblem(at, new Date());
  const timeChanged = date !== opened.parts.date || time !== opened.parts.time;
  const textChanged = text !== opened.text;
  // Files go with or without words; the words are all a text message has.
  const empty = text.trim() === "" && row.attachments.length === 0;
  return {
    /** It didn't send, so an empty time sends it at once. */
    failed,
    opened,
    /** Who its `@` can reach, for each app's `useMentionList`. */
    mentions,
    /** The people, roles and records its words already name, kept as picks. */
    reached: {
      of: row.id,
      rostered: members.length > 0 || roles.length > 0,
      links: opened.links,
      ...editMentionPicks(
        opened.text,
        { people: row.mention_picks },
        { members, roles },
      ),
    },
    text,
    /** Writes the words, which clears what a save said failed. */
    write: (next: string) => {
      setFailure(null);
      setText(next);
    },
    date,
    setDate,
    time,
    setTime,
    /** Why the time can't be used. */
    problem,
    /** Why Save waits, in a few words. */
    unmet: empty
      ? SCHEDULE_COPY.emptyWord
      : problem
        ? scheduleTimeWord(at, new Date())
        : null,
    changed: textChanged || timeChanged,
    saving: update.isPending,
    /** Why the last save failed, for the app's failure toast. */
    failure,
    save: (mentions: EditedMentions, saved: () => void) => {
      if (problem || empty || update.isPending) return;
      setFailure(null);
      update.mutate(
        {
          id: row.id,
          ...(textChanged
            ? {
                content: mentions.bodyFor(text),
                mentionPicks: mentionPicksIn(text, [
                  ...mentions.picksFor(text),
                  ...(row.mention_picks ?? []),
                ]),
                rolePicks: mentions.rolePicksFor(text),
              }
            : {}),
          // One left to send at once opened with no time, so it has none here.
          ...(timeChanged ? { sendAt: at } : {}),
        },
        {
          onSuccess: saved,
          onError: (error) =>
            setFailure(
              actionFailure(
                error,
                failureLine(error, SCHEDULE_COPY.couldntSave),
              ),
            ),
        },
      );
    },
  };
}
