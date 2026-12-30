"use client";

import { type ComponentProps, useCallback, useRef, useState } from "react";
import {
  useDirectory,
  useMemberDisplayNames,
  type Directory,
} from "@repo/hooks";
import { directoryModulesOn } from "@repo/hooks/directory-views";
import { float, size } from "@repo/theme/tokens";
import { MemberCard, type MemberCardStepBack } from "../directory/member-card";
import { FLOAT_ROOM_CLASS } from "@repo/ui/web/float";
import { Popover } from "@repo/ui/web/popover";
import { useChapterModules } from "./chapter-modules";
import { OutsideCard } from "./outside-card";

/** Who a member's card is for, what it floats from, and on which side. */
export type MemberPopoutTarget = {
  userId: string;
  /** The chapter they speak for, where that isn't this one. */
  chapterId?: string;
  anchor: HTMLElement;
  /**
   * The member list opens it to its left, over the conversation; a name in
   * the conversation opens it to its right (Paul, 2026-12-17); someone in the
   * Directory under themselves, a row that spans its pane at its end and an
   * officer's face from its start; a conversation's title under itself.
   */
  side: "left" | "right" | "bottom";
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
 * A member's card, floating beside the name, face, `@` chip or row that
 * opened it (#3726; Paul, 2026-12-17: "pop out as a popup ... NOT ITS OWN
 * SCREEN ... a giant version of the popup menus"). It is the one place
 * another member is read on web (`directory/member-card.tsx`): chat's names
 * and member list open it, and so does the Directory, with its own list
 * (`dir`) so an alumnus it lists reads as one. The conversation or list and
 * its side pane stay where they were, as Discord's member card leaves its
 * list. It stays inside the window while what opened it scrolls
 * (`@repo/ui`). Someone at another chapter has a card of their own in it
 * (`outside-card.tsx`).
 */
export function MemberPopout({
  target,
  onClose,
  onLeave = onClose,
  dir,
  within,
  request,
}: {
  target: MemberPopoutTarget | null;
  /** Its X, Escape, or a pick that is done with it. */
  onClose: () => void;
  /**
   * The member went on to something outside it (a sidebar row, the page
   * behind), which must go where it goes; `onClose` when absent.
   */
  onLeave?: () => void;
  /** The list it was opened from; chat's actives when absent. */
  dir?: Directory;
  /**
   * A list whose rows each open a member: a press on a row leaves the card
   * for that row to replace, rather than closing it under the press.
   */
  within?: HTMLElement | null;
  /** The request from them that it was opened from (`OutsideCard`). */
  request?: ComponentProps<typeof OutsideCard>["request"];
}) {
  const { nameFor } = useMemberDisplayNames();
  // Whether a press outside closed it, which leaves focus where it landed.
  const pressedOutside = useRef(false);
  /** Whether a press or a focus outside is what is closing it. */
  const left = useRef(false);
  const stepBackRef: MemberCardStepBack = useRef(null);
  if (!target) return null;
  const { userId, chapterId } = target;
  return (
    <Popover
      track={chapterId ? "member-popout: outside" : "member-popout: name for"}
      open
      onOpenChange={(open) => {
        if (open) return;
        const leaving = left.current;
        left.current = false;
        if (leaving) onLeave();
        else onClose();
      }}
      anchorElement={target.anchor}
      {...placeOf(target)}
      width="wide"
      padded={false}
      label={nameFor(userId) || undefined}
      className={FLOAT_ROOM_CLASS}
      onInteractOutside={(event) => {
        // A press on the name that opened it is that name's own toggle
        // (`useMemberPopout`): left to close it here, the click after
        // would open it again.
        // A press on another row of the list it came from opens that
        // member in its place.
        const onRow =
          event.target instanceof Element &&
          within?.contains(event.target) &&
          event.target.closest('[role="listitem"]') !== null;
        if (
          (event.target instanceof Node &&
            target.anchor.contains(event.target)) ||
          onRow
        ) {
          event.preventDefault();
          return;
        }
        left.current = true;
        pressedOutside.current =
          event.type === "dismissableLayer.pointerDownOutside";
      }}
      // In a step inside the card, Escape goes back a step first.
      onEscapeKeyDown={(event) => {
        if (!stepBackRef.current) return;
        event.preventDefault();
        stepBackRef.current();
      }}
      // Escape, Close and a pick give focus back to the name or row it came
      // from; a press elsewhere leaves it where the press put it.
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        const outside = pressedOutside.current;
        pressedOutside.current = false;
        if (!outside && target.anchor.isConnected)
          focusable(target.anchor)?.focus({ preventScroll: true });
      }}
    >
      {chapterId ? (
        <OutsideCard
          key={userId}
          of={{ userId, chapterId }}
          onClose={onClose}
          request={request}
        />
      ) : dir ? (
        <MemberCard
          key={userId}
          userId={userId}
          dir={dir}
          onClose={onClose}
          stepBackRef={stepBackRef}
        />
      ) : (
        <ChatMemberCard
          key={userId}
          userId={userId}
          onClose={onClose}
          stepBackRef={stepBackRef}
        />
      )}
    </Popover>
  );
}

/**
 * Where the card opens. Under someone in the Directory it is held as if
 * beside them, since a card beside its anchor slides up to fit the window
 * where one below it is cut to the room left: a whole card, wherever in the
 * list it opened.
 */
function placeOf({ side, anchor }: MemberPopoutTarget) {
  if (side !== "bottom") return { side, align: "start" as const };
  return {
    side: "right" as const,
    align: "start" as const,
    sideOffset: -Math.min(anchor.offsetWidth, size.memberCard),
    alignOffset: anchor.offsetHeight + float.offset,
  };
}

/** A card opened from chat, read against the chapter's actives. */
function ChatMemberCard({
  userId,
  onClose,
  stepBackRef,
}: {
  userId: string;
  onClose: () => void;
  stepBackRef: MemberCardStepBack;
}) {
  const modules = useChapterModules();
  const dir = useDirectory({
    list: "actives",
    sort: null,
    ...directoryModulesOn(modules),
  });
  return (
    <MemberCard
      userId={userId}
      dir={dir}
      onClose={onClose}
      stepBackRef={stepBackRef}
    />
  );
}

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * What takes focus back when the card closes: the anchor itself when it can
 * (a name, a face, a chip), else the first control inside it (a Directory
 * row's own button, or the search over the list).
 */
function focusable(anchor: HTMLElement): HTMLElement | null {
  return anchor.matches(FOCUSABLE)
    ? anchor
    : anchor.querySelector<HTMLElement>(FOCUSABLE);
}
