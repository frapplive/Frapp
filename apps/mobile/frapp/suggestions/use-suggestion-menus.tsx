import { Linking } from "react-native";
import type { SuggestionAction } from "@repo/hooks/suggestions-board";
import {
  useSuggestionActions,
  type SuggestionMenuRow,
} from "@repo/hooks/use-suggestion-actions";
import type { SuggestionCard, SuggestionComment } from "@repo/validation";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { AskFirst } from "../chat/moderation-sheets";
import { ReportForm } from "../chat/report-sheet";
import type { MenuEntry } from "@repo/ui/phone/menu";
import type { SymbolName } from "@repo/ui/phone/symbol";
import { tellAs } from "@repo/ui/phone/toast";
import { MergeSheet } from "./merge-sheet";
import { copyText } from "@repo/ui/phone/copy";

/** Each row's symbol, web's in `use-suggestion-menus.tsx`. */
const SYMBOLS: Record<SuggestionAction, SymbolName> = {
  edit: "edit",
  copyLink: "link",
  copyText: "copy",
  building: "building",
  built: "done",
  reopen: "undo",
  merge: "merge",
  issue: "opens",
  block: "block",
  report: "report",
  close: "excused",
  remove: "delete",
  delete: "delete",
};

const entries = (rows: SuggestionMenuRow[]): MenuEntry[] =>
  rows.map((row) => {
    if (row === "separator") return row;
    const { action, ...entry } = row;
    return { ...entry, icon: SYMBOLS[action] };
  });

/**
 * The board's menus (`useSuggestionActions`) as the phone draws them, and
 * the sheets they open. Once per screen.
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
    origin: webAppOrigin,
    copy: copyText,
    openUrl: (url) => void Linking.openURL(url).catch(() => undefined),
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
          <MergeSheet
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
