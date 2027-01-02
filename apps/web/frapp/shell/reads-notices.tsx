"use client";

import { useContext } from "react";
import {
  useMarkNotificationScreensSeen,
  useViewerUserId,
  useWithItsMinutes,
} from "@repo/hooks";
import { PanesCoveredContext } from "../ui/pane-frame";
import { noticesShownAt } from "./seen-screens";
import { usePageVisible } from "./use-page-visible";

/**
 * The page at an address reads the notifications about what it shows while it
 * is on screen, with nothing over it, and the tab is showing
 * (`seen-screens.ts`; `spec/behavior/notifications.md` § The in-app list).
 */
export function ReadsNotices({ address }: { address: string }) {
  const visible = usePageVisible();
  const covered = useContext(PanesCoveredContext);
  const signedIn = Boolean(useViewerUserId());
  const shown = useWithItsMinutes(noticesShownAt(address));
  useMarkNotificationScreensSeen(shown, {
    enabled: signedIn && visible && !covered,
  });
  return null;
}
