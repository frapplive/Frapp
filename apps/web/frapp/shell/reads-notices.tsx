"use client";

import { useContext } from "react";
import { useMarkNotificationScreensSeen, useViewerUserId } from "@repo/hooks";
import { usePathname, useSearchParams } from "@repo/ui/web/page-move";
import { PanesCoveredContext } from "../ui/pane-frame";
import { notificationScreensAt } from "./seen-screens";
import { usePageVisible } from "./use-page-visible";

/**
 * A page that shows what a notification is about reads that notification
 * while it is on screen, with nothing over it, and the tab is showing (`seen-screens.ts`;
 * `spec/behavior/notifications.md` § The in-app list).
 */
export function ReadsNotices() {
  const visible = usePageVisible();
  const covered = useContext(PanesCoveredContext);
  const signedIn = Boolean(useViewerUserId());
  useMarkNotificationScreensSeen(
    notificationScreensAt(usePathname() ?? "", useSearchParams()),
    { enabled: signedIn && visible && !covered },
  );
  return null;
}
