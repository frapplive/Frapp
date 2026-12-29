"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { QueryClient } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { formatClockShort, formatDayWords } from "@repo/formatting";
import { chatHintFact, chatHintGate, chatHintTodoFact } from "@repo/validation";
import { isSharedChannel } from "./shared-conversations-cache";
import { useFrappClient } from "./use-frapp-client";

/**
 * Chat hints (#6296, `spec/behavior/ai.md` § Hints on your own message): the
 * quiet line under a message its sender just sent, offering to put the event
 * it names on the calendar, or to make the to-do it asks a task (#6301).
 *
 * The hint lives on this device, for this session: it is asked for once a
 * send is confirmed live, and kept here by message id so the timeline can
 * draw it under the right row. Nobody else ever sees it, and a reload shows
 * none (the card it opens waits a day among the member's own requests).
 */

type AiSuggestion = components["schemas"]["AiSuggestionDto"];
type ChatHintEvent = components["schemas"]["ChatHintEventDto"];

export type ChatHint =
  | {
      status: "proposed";
      suggestion: AiSuggestion;
      /**
       * The same meeting repeating weekly, offered beside it when the chapter
       * has met weekly under its name with no series (#6300).
       */
      weekly?: AiSuggestion | null;
    }
  | { status: "on_calendar"; event: ChatHintEvent };

export interface ChatHintState {
  hint: ChatHint;
  /** The member pressed the action: the card is drawn in the hint's place. */
  open: boolean;
  /**
   * How its card ended, once it did, kept here so a timeline row drawn again
   * (scrolled back into view) shows the card decided, not waiting.
   */
  end?: unknown;
}

type Client = ReturnType<typeof useFrappClient>;

const hints = new Map<string, ChatHintState>();
const asked = new Set<string>();
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The clients a send already holds. */
type SentWith = { apiClient: Client; queryClient: QueryClient };

/** A sent message, as the send answered it. */
interface SentChatMessage {
  id: string;
  content?: string | null;
}

/**
 * Asks once whether Frapp has a hint for a message this member just sent.
 * Only a message the shared gate passes is asked about, and any refusal
 * (AI off, no consent, a rate limit, a network error) is no hint: the member
 * sent a chat message and is owed nothing about AI.
 *
 * Nothing said between chapters is asked about: Frapp Intelligence never reads
 * it (`spec/behavior/chat/between-chapters.md`).
 */
export async function askChatHint(
  { apiClient, queryClient }: SentWith,
  channelId: string,
  message: SentChatMessage,
): Promise<void> {
  if (isSharedChannel(queryClient, channelId)) return;
  if (asked.has(message.id)) return;
  if (!chatHintGate(message.content ?? "")) return;
  asked.add(message.id);
  try {
    const result = await apiClient.POST("/v1/ai/chat-hints", {
      body: { message_id: message.id },
    });
    const data = result.data;
    if (!data) return;
    if (data.status === "proposed" && data.suggestion) {
      hints.set(message.id, {
        hint: {
          status: "proposed",
          suggestion: data.suggestion,
          weekly: data.weekly_suggestion ?? null,
        },
        open: false,
      });
      emit();
    } else if (data.status === "on_calendar" && data.event) {
      hints.set(message.id, {
        hint: { status: "on_calendar", event: data.event },
        open: false,
      });
      emit();
    }
  } catch {
    // No hint.
  }
}

/** The hint under one message, or null. */
export function useChatHint(messageId: string): ChatHintState | null {
  return useSyncExternalStore(
    subscribe,
    () => hints.get(messageId) ?? null,
    () => null,
  );
}

/** Takes back a hint's card that will not be opened. */
function dismissCard(client: Client, card: AiSuggestion): void {
  void client
    .POST("/v1/ai/suggestions/{id}/dismiss", {
      params: { path: { id: card.id } },
      body: {},
    })
    .catch(() => undefined);
}

/**
 * The hint's action: draw its card in place. With two on offer, the one
 * picked becomes the hint's card and the other is dismissed, so a member
 * can't make the meeting twice from its requests.
 */
export function useOpenChatHint(): (
  messageId: string,
  which?: "event" | "weekly",
) => void {
  const client = useFrappClient();
  return useCallback(
    (messageId: string, which: "event" | "weekly" = "event") => {
      const state = hints.get(messageId);
      if (!state || state.open || state.hint.status !== "proposed") return;
      const { suggestion, weekly } = state.hint;
      const picked = which === "weekly" && weekly ? weekly : suggestion;
      const other = picked === suggestion ? weekly : suggestion;
      hints.set(messageId, {
        hint: { status: "proposed", suggestion: picked, weekly: null },
        open: true,
      });
      emit();
      if (other) dismissCard(client, other);
    },
    [client],
  );
}

/** Keeps how the hint's card ended. */
export function endChatHint(messageId: string, end: unknown): void {
  const state = hints.get(messageId);
  if (!state) return;
  hints.set(messageId, { ...state, end });
  emit();
}

/**
 * Takes the hint away. A card still waiting is dismissed with it, so it does
 * not wait a day among the member's requests for nothing.
 */
export function useDismissChatHint(): (messageId: string) => void {
  const client = useFrappClient();
  return useCallback(
    (messageId: string) => {
      const state = hints.get(messageId);
      if (!state) return;
      hints.delete(messageId);
      emit();
      if (state.hint.status === "proposed" && !state.open) {
        dismissCard(client, state.hint.suggestion);
        if (state.hint.weekly) dismissCard(client, state.hint.weekly);
      }
    },
    [client],
  );
}

/** Whether a hint offers a task (#6301) rather than an event. */
export function isTaskHint(hint: ChatHint): boolean {
  return hint.status === "proposed" && hint.suggestion.kind === "task";
}

/** "tomorrow at 9 PM", "Friday", "on Dec 12": how a hint says a moment. */
function spokenWhen(at: string, now: Date, withClock: boolean): string | null {
  const day = formatDayWords(at, now);
  if (!day) return null;
  if (!withClock) return day;
  const clock = formatClockShort(at);
  return clock ? `${day} at ${clock}` : null;
}

/** The hint's line: its fact, in words both apps share. */
export function chatHintLine(
  hint: ChatHint,
  now: Date = new Date(),
): string | null {
  if (hint.status === "proposed" && hint.suggestion.kind === "task") {
    const task = hint.suggestion.task;
    if (!task?.title) return null;
    // A due day alone is read at noon, so no zone moves it to another day.
    const due = task.due_at
      ? spokenWhen(task.due_at, now, true)
      : task.due_date
        ? spokenWhen(`${task.due_date}T12:00:00`, now, false)
        : null;
    return chatHintTodoFact(task.title, due);
  }
  const name =
    hint.status === "proposed"
      ? hint.suggestion.new_event?.name
      : hint.event.name;
  const start =
    hint.status === "proposed"
      ? hint.suggestion.new_event?.start_time
      : hint.event.start_time;
  if (!name || !start) return null;
  const day = formatDayWords(start, now);
  const clock = formatClockShort(start);
  if (!day || !clock) return null;
  const spoken = day === "today" || day === "tomorrow" ? day : `on ${day}`;
  return chatHintFact(hint.status, name, `${spoken} at ${clock}`);
}

/** For specs: put a hint under a message. */
export function seedChatHintForTest(messageId: string, hint: ChatHint): void {
  hints.set(messageId, { hint, open: false });
  asked.add(messageId);
  emit();
}

/** For specs: the hint kept under a message. */
export function chatHintStateForTest(
  messageId: string,
): ChatHintState | undefined {
  return hints.get(messageId);
}

/** For specs: forget every hint. */
export function resetChatHintsForTest(): void {
  hints.clear();
  asked.clear();
  emit();
}
