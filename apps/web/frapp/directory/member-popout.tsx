"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useMemberDisplayNames, useViewerUserId } from "@repo/hooks";
import { float, size } from "@repo/theme/tokens";
import { FLOAT_ROOM_CLASS } from "@repo/ui/web/float";
import { useRouter } from "@repo/ui/web/page-move";
import { Popover } from "@repo/ui/web/popover";
import { OutsideCard } from "../chat/outside-card";
import { closeBox, type PersonBox } from "../shell/box";
import { PAGE_PATHS } from "../shell/pages";
import { giveFocusTo, openedFrom } from "../ui/use-focus-back";
import { MemberCard } from "./member-card";
import { useChapterDirectory } from "./use-chapter-directory";

/**
 * Someone's card, hung from the name, face, `@` chip or row that opened it
 * (#3726, 2026-12-17: "pop out as a popup ... NOT ITS OWN SCREEN ... a
 * giant version of the popup menus"). It is the one place another member is
 * read on web (`member-card.tsx`), whatever page or menu opened it
 * (`shell/box.ts`), and what it was opened over stays where it was. Someone
 * at another chapter has a card of their own in it (`chat/outside-card.tsx`).
 *
 * An address that names you opens your Profile, which is more than a card.
 */
export function MemberPopout({ box }: { box: PersonBox }) {
  const viewerId = useViewerUserId();
  const isOwn = Boolean(box.addressed) && box.userId === viewerId;
  const router = useRouter();
  const openProfile = useEffectEvent(() => {
    closeBox();
    router.push(PAGE_PATHS.profile);
  });
  useEffect(() => {
    if (isOwn) openProfile();
  }, [isOwn]);
  return isOwn || !box.anchor ? null : <Card {...box} anchor={box.anchor} />;
}

function Card({
  userId,
  chapterId,
  request,
  known,
  anchor,
  side,
}: PersonBox & { anchor: NonNullable<PersonBox["anchor"]> }) {
  const { nameFor } = useMemberDisplayNames();
  // Whether a press outside closed it, which leaves focus where it landed.
  const pressedOutside = useRef(false);
  // What the focus goes back to where the row it opened from has gone: a row
  // of a menu, of Search or of the bell's list goes with it.
  const [opener] = useState(openedFrom);
  return (
    <Popover
      track={chapterId ? "member-popout: outside" : "member-popout: name for"}
      open
      onOpenChange={(open) => {
        if (!open) closeBox();
      }}
      anchorElement={anchor}
      {...placeOf(side, anchor)}
      width="wide"
      padded={false}
      label={nameFor(userId) || undefined}
      className={FLOAT_ROOM_CLASS}
      onInteractOutside={(event) => {
        // A menu, Find or the bell's list gives the focus back to its button
        // as it closes, after it has opened this. And a press on the name that
        // opened it is that name's own toggle: closed here, the click after
        // would open it again.
        if (
          event.type === "dismissableLayer.focusOutside" ||
          (event.target instanceof Node &&
            anchor.element.contains(event.target))
        ) {
          event.preventDefault();
          return;
        }
        pressedOutside.current = true;
      }}
      // Escape, Close and a pick give focus back to the name or row it came
      // from; a press elsewhere leaves it where the press put it.
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (pressedOutside.current) return;
        if (anchor.element.isConnected) {
          focusable(anchor.element)?.focus({ preventScroll: true });
        } else if (opener) giveFocusTo(opener);
      }}
    >
      {chapterId ? (
        <OutsideCard
          key={userId}
          of={{ userId, chapterId }}
          onClose={closeBox}
          request={request}
          known={known}
        />
      ) : (
        <ChapterCard key={userId} userId={userId} />
      )}
    </Popover>
  );
}

function ChapterCard({ userId }: { userId: string }) {
  const dir = useChapterDirectory();
  return <MemberCard userId={userId} dir={dir} onClose={closeBox} />;
}

/**
 * Where the card opens. Under what was pressed it is held as if beside it,
 * since a card beside its anchor slides up to fit the window where one below
 * it is cut to the room left: a whole card, wherever in the list it opened.
 */
function placeOf(
  side: PersonBox["side"],
  anchor: NonNullable<PersonBox["anchor"]>,
) {
  if (side !== "bottom") return { side, align: "start" as const };
  const { width, height } = anchor.getBoundingClientRect();
  return {
    side: "right" as const,
    align: "start" as const,
    sideOffset: -Math.min(width, size.memberCard),
    alignOffset: height + float.offset,
  };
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
