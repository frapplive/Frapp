"use client";

import { createContext, type ComponentProps } from "react";
import type { AskTaskPane } from "../tasks/task-form";

/** A suggested task's form, as its card fills it in. */
export type SuggestedTaskForm = Pick<
  ComponentProps<typeof AskTaskPane>,
  "seed" | "openWho" | "onCreate"
> & { suggestionId: string };

/**
 * Opens that form beside the page, for a card the page draws in a list of its
 * own: a conversation's messages stay as they are under it. `null` where the
 * form opens in the card's place, as in the Frapp Intelligence panel.
 */
export const TaskBesideContext = createContext<
  ((form: SuggestedTaskForm) => void) | null
>(null);
