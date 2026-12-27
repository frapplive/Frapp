"use client";

import type { ReactNode } from "react";
import {
  useChatOnly,
  type SettingsPageId,
  type SettingsPageView,
} from "@repo/hooks";
import { settingsPageLocks } from "@repo/hooks/settings-pages";
import { CHAT_ONLY_HOLD_WORD } from "@repo/validation";
import { ReadOnlyRow } from "../shell/read-only-row";
import { LockedHere } from "@repo/ui/web/locked";

/**
 * A chapter page, or one list under it, that a chat only chapter reads and
 * doesn't change (#8877; `settingsPageLocks`): the "Read only" row on top and
 * each control locked. Any other page draws as it is.
 */
export function PageLock({
  page,
  view,
  children,
}: {
  page: SettingsPageId;
  view?: SettingsPageView;
  children: ReactNode;
}) {
  const locked = useChatOnly() && settingsPageLocks(page, view);
  return (
    <LockedHere value={locked ? CHAT_ONLY_HOLD_WORD : null}>
      {locked ? (
        <div className="fr:mb-4">
          <ReadOnlyRow />
        </div>
      ) : null}
      {children}
    </LockedHere>
  );
}
