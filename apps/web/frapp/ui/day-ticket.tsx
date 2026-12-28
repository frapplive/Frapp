"use client";

import Link from "next/link";
import { Children, type ComponentProps, type ReactNode } from "react";
import { DayTicket } from "@repo/ui/web/day-ticket";
import { moreLabel } from "@repo/validation";
import { cn } from "./cn";
import { EmojiText } from "@repo/ui/web/emoji";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { ContextMenu, type MenuEntry, MoreMenu } from "@repo/ui/web/menu";
import { PAPER_CLASS } from "./paper";
import { pressAttributes } from "@repo/ui/web/press-name";
import { movedToRadio } from "@repo/ui/web/roving";
import { type CardTake, TakePress } from "./task-card";

/** Round the one picked, out of a few. */
const PICKED_CLASS =
  "fr:ring-2 fr:ring-event-amber fr:ring-offset-2 fr:ring-offset-pane";

/**
 * A meeting's ticket under the pointer (`@repo/ui`'s `DayTicket`), the
 * phone's `ui/day-ticket.tsx` on web: it goes to `href`, a right click is its
 * menu, and its button and its ⋯ are presses of their own beside it. One of a
 * few to pick from (`pick`, in a `MeetingPicks`) is a radio, ringed while it
 * is the one. With neither it is only read.
 */
export function PressedMeeting({
  track,
  title,
  named,
  label,
  take,
  menu = [],
  href,
  replace,
  pick,
  ...drawn
}: {
  track: string;
  title: string;
  /** What its ⋯ is said to be for: a name alone is every week's meeting. */
  named: string;
  /** All it says, in one line. */
  label: string;
  take?: CardTake | null;
  /** Its right click, and its ⋯. */
  menu?: readonly MenuEntry[];
  href?: string;
  /** It takes this page's place, which Back then never comes to again. */
  replace?: boolean;
  pick?: {
    value: string;
    picked: boolean;
    /** Tab stops on it: the one picked, or each while none is. */
    stop: boolean;
    onPick: () => void;
  };
} & Pick<
  ComponentProps<typeof DayTicket>,
  "day" | "line" | "points" | "color" | "quiet"
>) {
  const has = menu.length > 0;
  const ticket = (
    <DayTicket
      {...drawn}
      title={<EmojiText text={title} />}
      take={take?.word}
      held={take ? take.unmet !== null || take.pending : undefined}
      picked={pick?.picked}
      corner={has ? "menu" : undefined}
    />
  );
  const pressed = {
    ...pressAttributes(track),
    "aria-label": label,
    className: cn(
      PAPER_CLASS,
      "fr:rounded-group",
      FOCUS_CLASS,
      pick?.picked && PICKED_CLASS,
    ),
  };
  const card = (
    <div className="fr:relative fr:min-w-0">
      {pick ? (
        <button
          type="button"
          role="radio"
          aria-checked={pick.picked}
          data-value={pick.value}
          tabIndex={pick.stop ? 0 : -1}
          onClick={pick.onPick}
          {...pressed}
        >
          {ticket}
        </button>
      ) : href ? (
        <Link href={href} replace={replace} {...pressed}>
          {ticket}
        </Link>
      ) : (
        <div role="group" aria-label={label}>
          {ticket}
        </div>
      )}
      {take ? <TakePress take={take} /> : null}
      {has ? (
        <span className="fr:absolute fr:top-1.5 fr:right-2">
          <MoreMenu size="small" label={moreLabel(named)} entries={menu} />
        </span>
      ) : null}
    </div>
  );
  return has ? (
    <ContextMenu entries={menu} label={moreLabel(named)}>
      {card}
    </ContextMenu>
  ) : (
    card
  );
}

const STACK_CLASS = "fr:flex fr:max-w-ticket-column fr:flex-col fr:gap-2.5";

/** Tickets, one under another, no wider than their words need. */
export function MeetingStack({ children }: { children: ReactNode }) {
  return (
    <div role="list" className={STACK_CLASS}>
      {Children.map(children, (child) => (
        <div role="listitem" className="fr:min-w-0">
          {child}
        </div>
      ))}
    </div>
  );
}

/** Tickets to pick one from: the arrow keys move the pick, as in any radio group. */
export function MeetingPicks({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string | null;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={(event) => {
        const picked = movedToRadio(event);
        if (picked !== undefined && picked !== value) onChange(picked);
      }}
      className={STACK_CLASS}
    >
      {children}
    </div>
  );
}
