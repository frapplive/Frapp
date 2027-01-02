"use client";

import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { ASK_CARDS_COPY } from "@repo/validation";
import {
  useAcceptAiSuggestion,
  useDismissAiSuggestion,
  type AiSuggestion,
} from "./use-ai-suggestions";
import { useAskCards } from "./use-ask-cards";
import { askCardResolutionLine, settleAskForm } from "./use-ask-proposal-card";

/**
 * What Frapp Intelligence drafted, opened in a form of its own beside the
 * card that holds it (`frapp/ask/ask-drafted-form.tsx` on web). The form and
 * the card are two pages, and either can be gone while the other is open.
 */

type Done = (eventId: string | null) => void;

/** The waiting cards on screen, by suggestion: each hears what its form did. */
const onScreen = new Map<string, Done>();
/** What a form did while its card was off screen, for when it is drawn again. */
const missed = new Map<string, string | null>();

/** Told from a card: what to do once the form its Edit opened has saved. */
export function useAskFormDone(suggestionId: string, done: Done): void {
  const onDone = useEffectEvent(done);
  useEffect(() => {
    const hear = (eventId: string | null) => onDone(eventId);
    onScreen.set(suggestionId, hear);
    if (missed.has(suggestionId)) {
      const eventId = missed.get(suggestionId)!;
      missed.delete(suggestionId);
      hear(eventId);
    }
    return () => {
      if (onScreen.get(suggestionId) === hear) onScreen.delete(suggestionId);
    };
  }, [suggestionId]);
}

/**
 * The draft a form opens on, read by its address. `cant` is why it can't
 * open: the card stopped waiting, or couldn't be read. `done` ends the card
 * as the form's own save does.
 */
export function useAskDrafted(suggestionId: string): {
  suggestion: AiSuggestion | null;
  cant: string | null;
  done: Done;
} {
  const ids = useMemo(() => [suggestionId], [suggestionId]);
  const { byId, ends, failed } = useAskCards(ids);
  const accept = useAcceptAiSuggestion();
  const dismiss = useDismissAiSuggestion();
  // Its own save ends the card too, which is no reason to say it is gone.
  const [saved, setSaved] = useState(false);
  const suggestion = byId.get(suggestionId) ?? null;
  const why = ends.get(suggestionId);
  const cant = why
    ? askCardResolutionLine({ kind: "gone", why })
    : failed
      ? ASK_CARDS_COPY.unread
      : null;
  return {
    suggestion,
    cant: saved || suggestion ? null : cant,
    done: (eventId) => {
      setSaved(true);
      const tell = onScreen.get(suggestionId);
      if (tell) return tell(eventId);
      missed.set(suggestionId, eventId);
      if (suggestion) {
        void settleAskForm({ accept, dismiss }, suggestion, eventId);
      }
    },
  };
}
