"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useDirectory, useMemberDisplayNames } from "@repo/hooks";
import { directoryModulesOn } from "@repo/hooks/directory-views";
import { MemberPane } from "../directory/member-pane";
import { memberAddress } from "../shell/pages";
import { FLOAT_ROOM_CLASS, Popover } from "../ui/popover";
import { useChapterModules } from "./chapter-modules";

/** Who a member's card is for, what it floats from, and on which side. */
export type MemberPopoutTarget = {
  userId: string;
  anchor: HTMLElement;
  /**
   * The member list opens it to its left, over the conversation; a name in
   * the conversation opens it to its right (Paul, 2026-12-17).
   */
  side: "left" | "right";
};

/**
 * Opens a member's card from what was pressed. Pressing the same name again
 * closes it, as a menu's button does.
 */
export function useMemberPopout() {
  const [target, setTarget] = useState<MemberPopoutTarget | null>(null);
  const open = useCallback((next: MemberPopoutTarget) => {
    setTarget((shown) =>
      shown && shown.userId === next.userId && shown.anchor === next.anchor
        ? null
        : next,
    );
  }, []);
  const close = useCallback(() => setTarget(null), []);
  return { target, open, close };
}

/**
 * A member's card, floating beside the name, face, `@` chip or member-list
 * row that opened it (#3726; Paul, 2026-12-17: "pop out as a popup ... NOT
 * ITS OWN SCREEN ... a giant version of the popup menus"). It is the
 * Directory's member pane drawn as a card (`MemberPane`'s `card` layout), so
 * it reads and offers what the Directory does; "Open full profile" opens
 * that page. The conversation and its side pane stay where they were, as
 * Discord's member card leaves its list.
 */
export function MemberPopout({
  target,
  onClose,
}: {
  target: MemberPopoutTarget | null;
  onClose: () => void;
}) {
  const { nameFor } = useMemberDisplayNames();
  // Whether a press outside closed it, which leaves focus where it landed.
  const pressedOutside = useRef(false);
  if (!target) return null;
  return (
    <Popover
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      anchorElement={target.anchor}
      side={target.side}
      align="start"
      width="memberCard"
      padded={false}
      label={nameFor(target.userId) || undefined}
      className={FLOAT_ROOM_CLASS}
      onInteractOutside={(event) => {
        // A press on the name that opened it is that name's own toggle
        // (`useMemberPopout`): left to close it here, the click after
        // would open it again.
        if (
          event.target instanceof Node &&
          target.anchor.contains(event.target)
        ) {
          event.preventDefault();
          return;
        }
        pressedOutside.current =
          event.type === "dismissableLayer.pointerDownOutside";
      }}
      // Escape, Close and a pick give focus back to the name or row it came
      // from; a press elsewhere leaves it where the press put it.
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        const outside = pressedOutside.current;
        pressedOutside.current = false;
        if (!outside && target.anchor.isConnected)
          target.anchor.focus({ preventScroll: true });
      }}
    >
      <MemberCardBody
        key={target.userId}
        userId={target.userId}
        onClose={onClose}
      />
    </Popover>
  );
}

function MemberCardBody({
  userId,
  onClose,
}: {
  userId: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const modules = useChapterModules();
  const dir = useDirectory({
    list: "actives",
    sort: null,
    ...directoryModulesOn(modules),
  });
  return (
    <MemberPane
      layout="card"
      userId={userId}
      dir={dir}
      gone={false}
      onClose={onClose}
      onOpenFull={() => {
        onClose();
        router.push(memberAddress(userId));
      }}
    />
  );
}
