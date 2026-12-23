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
import { S } from "../ui/symbol";
import { tellAs } from "../ui/toast";
import { MergeDialog } from "./merge-dialog";

/** Each row's symbol, and whether what it opens takes the focus. */
const LOOKS: Record<
  SuggestionAction,
  { icon: ReactNode; movesFocus?: boolean }
> = {
  edit: { icon: <S.edit />, movesFocus: true },
  copyLink: { icon: <S.link /> },
  copyText: { icon: <S.copy /> },
  building: { icon: <S.building /> },
  built: { icon: <S.done /> },
  reopen: { icon: <S.undo /> },
  merge: { icon: <S.merge />, movesFocus: true },
  issue: { icon: <S.opens /> },
  block: { icon: <S.block />, movesFocus: true },
  report: { icon: <S.report />, movesFocus: true },
  close: { icon: <S.excused /> },
  remove: { icon: <S.delete />, movesFocus: true },
  delete: { icon: <S.delete />, movesFocus: true },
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
