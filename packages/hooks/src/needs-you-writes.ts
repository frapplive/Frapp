"use client";

import { useCallback } from "react";
import { CHANNELS_HOME_WORDS, TOAST_UNDO_WORD } from "@repo/validation";
import { useHideFromNeedsYou, type NeedsYouAskRow } from "./needs-you";
import { useClearMessageReminder, useRemindMe } from "./use-message-reminders";

/** What a write says: the shape of both apps' `toast`. */
export type NeedsYouNotice = {
  line: string;
  track?: string;
  action?: { label: string; onAction: () => void };
};

/**
 * What a row in Needs you does in place, one set for both apps (#8301):
 * hides a card, with one Undo; clears a reminder (its tick, its X, or Done
 * in its menu); moves a reminder to a later time. `notify` is the app's
 * `toast`.
 */
export function useNeedsYouWrites(notify: (notice: NeedsYouNotice) => void): {
  hide: (row: Pick<NeedsYouAskRow, "kind" | "messageId">) => void;
  clear: (messageId: string) => void;
  remind: (messageId: string, at: Date) => void;
} {
  // `mutateAsync`: hiding a second row drops the callbacks given to `mutate`
  // for the first, and with them its Undo.
  const setHidden = useHideFromNeedsYou().mutateAsync;
  const clearReminder = useClearMessageReminder().mutateAsync;
  const remind = useRemindMe(notify);
  const hide = useCallback(
    (row: Pick<NeedsYouAskRow, "kind" | "messageId">) => {
      const failed = () => notify({ line: CHANNELS_HOME_WORDS.failed });
      void setHidden({ row, hidden: true }).then(() => {
        let undone = false;
        notify({
          line: CHANNELS_HOME_WORDS.hidden,
          action: {
            label: TOAST_UNDO_WORD,
            onAction: () => {
              if (undone) return;
              undone = true;
              void setHidden({ row, hidden: false }).catch(failed);
            },
          },
        });
      }, failed);
    },
    [setHidden, notify],
  );
  const clear = useCallback(
    (messageId: string) =>
      void clearReminder(messageId).catch(() =>
        notify({ line: CHANNELS_HOME_WORDS.failed }),
      ),
    [clearReminder, notify],
  );
  return { hide, clear, remind };
}
