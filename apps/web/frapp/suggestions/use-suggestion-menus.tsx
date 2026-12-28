"use client";

import type { SuggestionAction } from "@repo/hooks/suggestions-board";
import {
  useSuggestionActions,
  type SuggestionMenuRow,
} from "@repo/hooks/use-suggestion-actions";
import type { SuggestionCard, SuggestionComment } from "@repo/validation";
import { AskFirst } from "../chat/moderation-dialogs";
import { ReportForm } from "../chat/report-dialog";
import type { MenuEntry } from "@repo/ui/web/menu";
import type { SymbolName } from "@repo/ui/web/symbol";
import { tellAs } from "@repo/ui/web/toast";
import { MergeDialog } from "./merge-dialog";
import { copyText } from "@repo/ui/web/copy";

/** Each row's symbol, and whether what it opens takes the focus. */
const LOOKS: Record<
  SuggestionAction,
  { icon: SymbolName; movesFocus?: boolean }
> = {
  edit: { icon: "edit", movesFocus: true },
  copyLink: { icon: "link" },
  copyText: { icon: "copy" },
  building: { icon: "building" },
  built: { icon: "done" },
  reopen: { icon: "undo" },
  merge: { icon: "merge", movesFocus: true },
  issue: { icon: "opens" },
  block: { icon: "block", movesFocus: true },
  report: { icon: "report", movesFocus: true },
  close: { icon: "excused" },
  remove: { icon: "delete", movesFocus: true },
  delete: { icon: "delete", movesFocus: true },
};

const entries = (rows: SuggestionMenuRow[]): MenuEntry[] =>
  rows.map((row) => {
    if (row === "separator") return row;
    const { action, ...entry } = row;
    return { ...entry, ...LOOKS[action] };
  });

/**
 * The board's menus (`useSuggestionActions`) as web draws them, and the
 * dialogs they open. Once per page.
 */
export function useSuggestionMenus(on: {
  team: boolean;
  onEdit: (id: string) => void;
  /** The suggestion a menu was on isn't there any more. */
  onGone: (id: string) => void;
  onMerged: (id: string, into: string) => void;
}) {
  const actions = useSuggestionActions({
    ...on,
    origin: () => window.location.origin,
    copy: copyText,
    openUrl: (url) => window.open(url, "_blank", "noopener,noreferrer"),
    tell: tellAs("suggestions: menu"),
  });
  const { merge } = actions;
  return {
    cardMenu: (card: SuggestionCard) => entries(actions.cardRows(card)),
    commentMenu: (card: SuggestionCard, comment: SuggestionComment) =>
      entries(actions.commentRows(card, comment)),
    dialogs: (
      <>
        <AskFirst {...actions.ask} />
        {merge.from ? (
          <MergeDialog
            from={merge.from}
            onClose={merge.onClose}
            onPick={merge.onPick}
          />
        ) : null}
        <ReportForm {...actions.report} />
      </>
    ),
  };
}
