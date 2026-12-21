"use client";

import { useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatActedLabel } from "@repo/formatting";
import { REMINDER_WORDS } from "@repo/validation";
import { errorCopy } from "./error-copy";
import { pickedTimeWord } from "./scheduled-message-times";
import { needsYouKeys, type NeedsYouRead } from "./needs-you";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/**
 * "Remind me about this" on a chat message (#4957). The presets are Slack's
 * own ("Remind me about this": in 20 minutes, 1 hour, 3 hours, tomorrow,
 * next week), so a member who knows that menu knows this one; "Custom…" is
 * each client's date and time picker.
 */
export type MessageReminderPresetId =
  "20m" | "1h" | "3h" | "tomorrow" | "next-week";

export interface MessageReminderPreset {
  id: MessageReminderPresetId;
  label: string;
}

export const MESSAGE_REMINDER_PRESETS: readonly MessageReminderPreset[] = [
  { id: "20m", label: "In 20 minutes" },
  { id: "1h", label: "In 1 hour" },
  { id: "3h", label: "In 3 hours" },
  { id: "tomorrow", label: "Tomorrow" },
  { id: "next-week", label: "Next week" },
];

/** How far ahead a reminder may be set; the API refuses anything later. */
export const MESSAGE_REMINDER_MAX_AHEAD_DAYS = 365;

/** What the message menu's row says, on both clients. */
export const MESSAGE_REMINDER_LABEL = "Remind me about this";

/** The hour of day "Tomorrow" and "Next week" land on, as Slack's do. */
const REMINDER_MORNING_HOUR = 9;

/**
 * When a preset reminds, in the member's own time zone: "Tomorrow" is 9:00
 * AM tomorrow, "Next week" 9:00 AM next Monday.
 */
export function messageReminderPresetTime(
  id: MessageReminderPresetId,
  now: Date = new Date(),
): Date {
  const minutes = (count: number) => new Date(now.getTime() + count * 60_000);
  switch (id) {
    case "20m":
      return minutes(20);
    case "1h":
      return minutes(60);
    case "3h":
      return minutes(180);
    case "tomorrow":
      return new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        REMINDER_MORNING_HOUR,
      );
    case "next-week": {
      // Days to next Monday: 1 on a Sunday, 7 on a Monday.
      const ahead = (8 - now.getDay()) % 7 || 7;
      return new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + ahead,
        REMINDER_MORNING_HOUR,
      );
    }
  }
}

/**
 * What a client says once a reminder is set or snoozed (#4957): "I'll remind
 * you tomorrow at 9:00 AM." Slack confirms its "Remind me about this" the
 * same way, naming when rather than just "Reminder set".
 */
export function reminderSetDescription(
  remindAt: Date,
  now: Date = new Date(),
): string {
  const said = formatActedLabel("I'll remind you", remindAt, now);
  return said ? `${said}.` : "I'll remind you about this message.";
}

/**
 * A picked day and time, `YYYY-MM-DDTHH:MM`, as an instant in the member's
 * own time zone, or null while either half is missing or unreadable.
 */
export function reminderEntryToDate(entry: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(entry);
  if (!match) return null;
  const [, y, mo, d, h, mi] = match.map(Number) as number[];
  const at = new Date(y!, mo! - 1, d!, h!, mi!);
  return Number.isNaN(at.getTime()) ? null : at;
}

/**
 * Why a time the member picked themselves can't be set, or null when it
 * can: the API takes from now to a year ahead
 * (`MESSAGE_REMINDER_MAX_AHEAD_DAYS`).
 */
export function customReminderProblem(at: Date, now: Date): string | null {
  if (at.getTime() <= now.getTime()) {
    return "That time has already passed. Pick a later time.";
  }
  if (
    at.getTime() >
    now.getTime() + MESSAGE_REMINDER_MAX_AHEAD_DAYS * 24 * 60 * 60 * 1000
  ) {
    return "Pick a time within the next year.";
  }
  return null;
}

/**
 * The same, as a held Set's hover word: what is wrong, named in a few
 * words, while the field keeps the sentence.
 */
export function customReminderWord(at: Date, now: Date): string | null {
  return pickedTimeWord(at, now, {
    needs: REMINDER_WORDS.needsBoth,
    aheadMs: MESSAGE_REMINDER_MAX_AHEAD_DAYS * 24 * 60 * 60 * 1000,
    over: "Over a year away",
  });
}

type Reminders = NeedsYouRead["reminders"];

/**
 * A write to the member's reminders. `change` is what it does to the ones
 * Needs you holds, drawn at once and put back if the write fails.
 */
function useReminderWrite<TVariables>(
  name: string,
  write: (variables: TVariables) => Promise<void>,
  change: (reminders: Reminders, variables: TVariables) => Reminders,
) {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["message-reminder-write", name],
    mutationFn: write,
    onMutate: async (variables: TVariables) => {
      if (!chapterId) return null;
      const queryKey = needsYouKeys.chapter(chapterId);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<NeedsYouRead>(queryKey);
      if (!previous) return null;
      queryClient.setQueryData<NeedsYouRead>(queryKey, {
        ...previous,
        reminders: change(previous.reminders, variables),
      });
      return { queryKey, previous };
    },
    onError: (_error, _variables, context) => {
      if (context) queryClient.setQueryData(context.queryKey, context.previous);
    },
    onSettled: () => {
      if (!chapterId) return;
      if (
        queryClient.isMutating({ mutationKey: ["message-reminder-write"] }) > 1
      ) {
        return;
      }
      void queryClient.invalidateQueries({
        queryKey: needsYouKeys.chapter(chapterId),
      });
    },
  });
}

/**
 * Sets the member's reminder on a message, or moves it ("Remind me later" is
 * the same call): `PUT /v1/reminders/messages/{messageId}`.
 */
export function useSetMessageReminder() {
  const client = useFrappClient();
  return useReminderWrite<{ messageId: string; remindAt: Date }>(
    "set",
    async ({ messageId, remindAt }) => {
      const { error } = await client.PUT("/v1/reminders/messages/{messageId}", {
        params: { path: { messageId } },
        body: { remind_at: remindAt.toISOString() },
      });
      if (error) throw error;
    },
    (reminders, { messageId, remindAt }) =>
      reminders.map((row) =>
        row.message_id === messageId
          ? { ...row, remind_at: remindAt.toISOString(), due: false }
          : row,
      ),
  );
}

/**
 * Remind me as every menu offers it: sets the time and says when it will
 * be, or why it couldn't. `notify` is the app's `toast`.
 */
export function useRemindMe(
  notify: (notice: { line: string; track?: string }) => void,
): (messageId: string, at: Date) => void {
  const set = useSetMessageReminder().mutate;
  return useCallback(
    (messageId, at) =>
      set(
        { messageId, remindAt: at },
        {
          onSuccess: () =>
            notify({
              line: reminderSetDescription(at),
              track: "Reminder set",
            }),
          onError: (error) => notify({ line: errorCopy(error) }),
        },
      ),
    [set, notify],
  );
}

/** Clears the member's reminder: Done on a due one, or the X on one to come. */
export function useClearMessageReminder() {
  const client = useFrappClient();
  return useReminderWrite<string>(
    "clear",
    async (messageId) => {
      const { error } = await client.DELETE(
        "/v1/reminders/messages/{messageId}",
        { params: { path: { messageId } } },
      );
      if (error) throw error;
    },
    (reminders, messageId) =>
      reminders.filter((row) => row.message_id !== messageId),
  );
}
