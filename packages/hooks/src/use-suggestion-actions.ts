import { useState } from "react";
import { REPORT_FAILED_TITLE } from "@repo/chat-core/report-copy";
import {
  SUGGESTION_WORDS as WORDS,
  suggestionIssueUrl,
  suggestionPath,
  type SuggestionCard,
  type SuggestionComment,
} from "@repo/validation";
import { failureLine } from "./error-copy";
import {
  SUGGESTION_ACTIONS,
  SUGGESTION_ACTION_STATE,
  suggestionCommentMenu,
  suggestionMenu,
  type SuggestionAction,
  type SuggestionMenu,
} from "./suggestions-board";
import type { Tell } from "./use-failure-line";
import {
  suggestionAskFor,
  useReportSuggestion,
  useSetSuggestionState,
  useSuggestionAsk,
  type SuggestionAsk,
  type SuggestionReportReason,
  type SuggestionTarget,
} from "./use-suggestions";

/** A menu row before an app gives it a symbol. */
export type SuggestionMenuRow =
  | "separator"
  | {
      action: SuggestionAction;
      label: string;
      danger?: boolean;
      track: string;
      onSelect: () => void;
    };

/**
 * The menus of the suggestions board (#8869) and what they open, once for
 * web and the phone: a suggestion's, from its row or its own page, and a
 * comment's. Each app draws the rows, the question, the merge pick and the
 * report form.
 */
export function useSuggestionActions({
  team,
  origin,
  copy,
  openUrl,
  tell,
  onEdit,
  onGone,
  onMerged,
}: {
  team: boolean;
  /** The web app's address, which a copied link starts with. */
  origin: () => string;
  /** The app's `copyText`. */
  copy: (text: string, done: string, target: string, failed: string) => void;
  openUrl: (url: string) => void;
  tell: Tell;
  onEdit: (id: string) => void;
  /** The suggestion a menu was on isn't there any more. */
  onGone: (id: string) => void;
  onMerged: (id: string, into: string) => void;
}) {
  const setState = useSetSuggestionState(tell);
  const report = useReportSuggestion();
  const [ask, setAsk] = useState<SuggestionAsk | null>(null);
  const [merging, setMerging] = useState<SuggestionCard | null>(null);
  const [reporting, setReporting] = useState<SuggestionTarget | null>(null);
  const aboutId = ask ? ("target" in ask ? ask.target.id : ask.id) : "";
  const words = useSuggestionAsk(ask, {
    onGone: () => onGone(aboutId),
    onMerged: (into) => onMerged(aboutId, into),
  });

  const act = (
    action: SuggestionAction,
    card: SuggestionCard,
    comment?: SuggestionComment,
  ) => {
    // Built tells people, and telling them can't be taken back.
    if (action === "built") return setAsk({ of: "built", id: card.id });
    const state = SUGGESTION_ACTION_STATE[action];
    if (state) return setState({ id: card.id, state });
    switch (action) {
      case "edit":
        return onEdit(card.id);
      case "copyLink":
        return copy(
          `${origin()}${suggestionPath(card.id)}`,
          WORDS.linkCopied,
          "Suggestion link",
          WORDS.copyFailed,
        );
      case "copyText":
        return copy(
          comment?.body ?? card.title,
          WORDS.textCopied,
          "Suggestion comment",
          WORDS.copyFailed,
        );
      case "issue":
        return openUrl(suggestionIssueUrl(origin(), card.id));
      case "merge":
        return setMerging(card);
      case "report":
        return setReporting({ id: card.id, commentId: comment?.id ?? null });
      case "block":
      case "remove":
      case "delete":
        return setAsk(suggestionAskFor(action, card, comment));
    }
  };

  const rows = (
    menu: SuggestionMenu,
    card: SuggestionCard,
    comment?: SuggestionComment,
  ): SuggestionMenuRow[] =>
    menu.map((action) =>
      action === "separator"
        ? action
        : {
            ...SUGGESTION_ACTIONS[action],
            action,
            track: `Suggestion ${action}`,
            onSelect: () => act(action, card, comment),
          },
    );

  return {
    cardRows: (card: SuggestionCard) => rows(suggestionMenu(card, team), card),
    commentRows: (card: SuggestionCard, comment: SuggestionComment) =>
      rows(suggestionCommentMenu(comment, team), card, comment),
    /** What is being asked first, for the app's `AskFirst`. */
    ask: { ...words, open: ask !== null, onClose: () => setAsk(null) },
    /** Which one a suggestion goes into: Frapp's team only. */
    merge: {
      from: merging,
      onClose: () => setMerging(null),
      onPick: (into: Pick<SuggestionCard, "id" | "title">) => {
        if (!merging) return;
        setMerging(null);
        setAsk({ of: "merge", id: merging.id, into });
      },
    },
    /** A report goes to Frapp, never to the chapter's officers. */
    report: {
      open: reporting !== null,
      title: reporting?.commentId
        ? WORDS.reportComment
        : WORDS.reportSuggestion,
      track: "Report suggestion",
      pending: report.isPending,
      onClose: () => setReporting(null),
      onSend: (
        reason: SuggestionReportReason,
        details: string,
        settle: (went: boolean) => void,
      ) => {
        if (!reporting) return settle(false);
        report.mutate(
          { target: reporting, reason, details },
          {
            onSuccess: () => {
              tell(WORDS.reportSent);
              settle(true);
            },
            onError: (error) => {
              tell(failureLine(error, REPORT_FAILED_TITLE), "failed");
              settle(false);
            },
          },
        );
      },
    },
  };
}
