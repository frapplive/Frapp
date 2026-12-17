"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useDirectory } from "@repo/hooks";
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
      className={FLOAT_ROOM_CLASS}
      // Focus goes back to the name or row it came from.
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (target.anchor.isConnected) target.anchor.focus();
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
  const ready = modules.status === "ready";
  const dir = useDirectory({
    list: "actives",
    sort: null,
    pointsOn: ready && modules.isEnabled("points"),
    serviceOn: ready && modules.isEnabled("hours"),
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
