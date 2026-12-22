"use client";

import { useCallback, useState } from "react";
import {
  ASK_COPY,
  askAnswerEntities,
  askFeedbackReportReason,
  askLeftOutLines,
  askOffersThinkHarder,
  type AiReportReason,
  type AskAnswer,
} from "@repo/validation";
import { useAskThumbs } from "./use-ask-feedback";
import type { AskExchange } from "./use-ask";
import { useChannels } from "./use-chat";

/**
 * What an Ask answer's words and quiet row hold, for web's and the phone's
 * `frapp/ask/ask-answer.tsx`, which only draw it.
 */

/** What the member should know before relying on the answer, each only when true. */
export function askAnswerNotes(answer: AskAnswer): string[] {
  return [
    ...(answer.unverified_citations > 0 ? [ASK_COPY.unverified] : []),
    ...(answer.truncated ? [ASK_COPY.truncated] : []),
    ...askLeftOutLines(answer.left_out_messages, answer.unlinked_messages),
  ];
}

/**
 * Whether a turn's answer offers Think harder. A kept answer is the one that
 * was shown; its Think harder belonged to the live turn.
 */
export function askTurnOffersThinkHarder(
  turn: Pick<AskExchange, "kept" | "effort">,
  answer: AskAnswer,
): boolean {
  return !turn.kept && askOffersThinkHarder(answer, turn.effort);
}

/**
 * The records an answer's words name, and which channels among them this
 * member may open. The channels are read only when the answer names one.
 */
export function useAskAnswerNames(answer: AskAnswer) {
  const entities = askAnswerEntities(answer);
  const names = entities.some((entity) => entity.type === "channel");
  const channels: unknown = useChannels({ enabled: names }).data;
  const canOpenChannel = useCallback(
    (channelId: string) =>
      Array.isArray(channels) &&
      channels.some(
        (channel: { id?: unknown } | null) => channel?.id === channelId,
      ),
    [channels],
  );
  return { entities, canOpenChannel };
}

/**
 * The row under an answer: its thumbs, Report this, and what a thumbs down
 * opens. `under` is what stands below the row: thanks, or why it missed in
 * one press, with the offer to send the answer to the Frapp team while a
 * report would keep it (it came with its receipt) and it isn't reported.
 */
export function useAskAnswerActions(answer: AskAnswer) {
  const thumbs = useAskThumbs(answer.ask_id);
  const { rating, reason } = thumbs.state;
  // Report this is open, on the reason a thumbs down already gave, if any.
  const [reporting, setReporting] = useState<{
    reason: AiReportReason | null;
  } | null>(null);
  // Reported by either way in; the offer under a thumbs down only folds the
  // reasons away when the report was sent from it, or on "Not now".
  const [reported, setReported] = useState(false);
  const [offerDone, setOfferDone] = useState(false);
  const [fromOffer, setFromOffer] = useState(false);
  const under: "thanks" | "reasons" | null =
    rating === "up" || (rating === "down" && offerDone)
      ? "thanks"
      : rating === "down"
        ? "reasons"
        : null;
  return {
    /** Why a tap was refused, for the app's toast, and its retry. */
    failure: thumbs.failure,
    retry: thumbs.retry,
    rating,
    rateUp: () => thumbs.rate("up"),
    rateDown: () => {
      setOfferDone(false);
      thumbs.rate("down");
    },
    reason,
    giveReason: thumbs.giveReason,
    under,
    offersReport: !!answer.report_receipt && !reported,
    reportFromOffer: () => {
      setFromOffer(true);
      setReporting({ reason: reason ? askFeedbackReportReason(reason) : null });
    },
    dismissOffer: () => setOfferDone(true),
    /** Report this, in the row's ⋯. */
    report: () => {
      setFromOffer(false);
      setReporting({ reason: null });
    },
    reported,
    reporting,
    closeReport: () => setReporting(null),
    onReported: () => {
      setReported(true);
      if (fromOffer) setOfferDone(true);
    },
  };
}
