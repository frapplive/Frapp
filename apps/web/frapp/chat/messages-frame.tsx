"use client";

import { useContext } from "react";
import { MESSAGES_PAGE_WORDS } from "@repo/validation";
import { PanelBesideContext } from "../shell/use-window-form";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";

const WIDTHS = ["medium", "long", "short", "medium", "long", "medium"] as const;

/** The conversations in Messages' list, or the requests, while they load. */
export function MessagesListSkeleton({
  label = MESSAGES_PAGE_WORDS.loading,
}: {
  label?: string;
}) {
  return (
    <Skeleton label={label}>
      {WIDTHS.map((width, index) => (
        <SkeletonRow key={index} lead="person" width={width} />
      ))}
    </Skeleton>
  );
}

/**
 * Messages before its code or its list is in: the list beside an empty
 * pane, or the list alone in a narrow window, as the page draws them.
 * Drawn by the server too (`AppFrame`), so the fold is a breakpoint.
 */
export function MessagesFrame() {
  // With Frapp Intelligence docked the list has the room to itself.
  const beside = useContext(PanelBesideContext);
  return (
    <>
      <Pane
        width={beside ? "fill" : "list"}
        className="fr:max-narrow:w-auto fr:max-narrow:flex-1"
      >
        <PaneHeader title={MESSAGES_PAGE_WORDS.title} />
        <div aria-hidden="true" className="fr:px-3.5 fr:pb-2">
          <div className="fr:h-control fr:rounded-control fr:bg-fill-field" />
        </div>
        <PaneBody>
          <MessagesListSkeleton />
        </PaneBody>
      </Pane>
      {beside ? null : <Pane className="fr:max-narrow:hidden" />}
    </>
  );
}
