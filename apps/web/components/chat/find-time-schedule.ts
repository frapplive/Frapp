"use client";

import { createContext, useContext } from "react";
import type { ChatMessage } from "@repo/chat-core/types";

/**
 * How a Find a time card's **Schedule** opens New event (#6335): the chat
 * shell's opener, which fills the full event editor in with that time and,
 * once the event is made, links it to the card (`scheduleFindTime`).
 *
 * A context rather than a prop through the row, as the form card's opener is
 * (`useOpenForm`): the shell owns the editor and the channel's writes, and a
 * surface that draws a card without the shell (a pin, a search result) has no
 * editor, so `null` there and the card offers no Schedule.
 */
export type ScheduleFindTime = (message: ChatMessage, optionId: string) => void;

export const FindTimeScheduleContext = createContext<ScheduleFindTime | null>(
  null,
);

export function useScheduleFindTime(): ScheduleFindTime | null {
  return useContext(FindTimeScheduleContext);
}
