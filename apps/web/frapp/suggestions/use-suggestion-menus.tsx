"use client";

import type { ReactNode } from "react";
import type { SuggestionAction } from "@repo/hooks/suggestions-board";
import {
  useSuggestionActions,
  type SuggestionMenuRow,
} from "@repo/hooks/use-suggestion-actions";
import type { SuggestionCard, SuggestionComment } from "@repo/validation";
import { AskFirst } from "../chat/moderation-dialogs";
import { ReportForm } from "../chat/report-dialog";
import { copyText } from "../ui/copy";
import type { MenuEntry } from "../ui/menu";
import { Symbol } from "@repo/ui/web/symbol";
import { tellAs } from "../ui/toast";
import { MergeDialog } from "./merge-dialog";

/** Each row's symbol, and whether what it opens takes the focus. */
const LOOKS: Record<
  SuggestionAction,
  { icon: ReactNode; movesFocus?: boolean }
> = {
  edit: { icon: <Symbol name="edit" />, movesFocus: true },
  copyLink: { icon: <Symbol name="link" /> },
  copyText: { icon: <Symbol name="copy" /> },
  building: { icon: <Symbol name="building" /> },
  built: { icon: <Symbol name="done" /> },
  reopen: { icon: <Symbol name="undo" /> },
  merge: { icon: <Symbol name="merge" />, movesFocus: true },
  issue: { icon: <Symbol name="opens" /> },
  block: { icon: <Symbol name="block" />, movesFocus: true },
  report: { icon: <Symbol name="report" />, movesFocus: true },
  close: { icon: <Symbol name="excused" /> },
  remove: { icon: <Symbol name="delete" />, movesFocus: true },
  delete: { icon: <Symbol name="delete" />, movesFocus: true },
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
