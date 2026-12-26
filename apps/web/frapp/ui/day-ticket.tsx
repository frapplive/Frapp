"use client";

import Link from "next/link";
import { Children, type ComponentProps, type ReactNode } from "react";
import { DayTicket } from "@repo/ui/web/day-ticket";
import { moreLabel } from "@repo/validation";
import { cn } from "./cn";
import { EmojiText } from "./emoji";
import { FOCUS_CLASS } from "./focus";
import { ContextMenu, type MenuEntry, MoreMenu } from "./menu";
import { PAPER_CLASS } from "./paper";
import { pressAttributes } from "./press-name";
import { type CardTake, TakePress } from "./task-card";

/**
 * A meeting's ticket under the pointer (`@repo/ui`'s `DayTicket`), the
 * phone's `ui/day-ticket.tsx` on web: it goes to `href`, a right click is its
 * menu, and its gold button and its ⋯ are presses of their own beside it.
 */
export function PressedMeeting({
  track,
  title,
  named,
  label,
  take,
  menu = [],
  href,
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
  href: string;
} & Pick<
  ComponentProps<typeof DayTicket>,
  "day" | "line" | "points" | "color"
>) {
  const has = menu.length > 0;
  const card = (
    <div className="fr:relative fr:min-w-0">
      <Link
        {...pressAttributes(track)}
        href={href}
        aria-label={label}
        className={cn(PAPER_CLASS, "fr:rounded-group", FOCUS_CLASS)}
      >
        <DayTicket
          {...drawn}
          title={<EmojiText text={title} />}
          take={take?.word}
          held={take ? take.unmet !== null || take.pending : undefined}
          corner={has ? "menu" : undefined}
        />
      </Link>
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

/** Tickets, one under another, no wider than their words need. */
export function MeetingStack({ children }: { children: ReactNode }) {
  return (
    <div
      role="list"
      className="fr:flex fr:max-w-ticket-column fr:flex-col fr:gap-2.5"
    >
      {Children.map(children, (child) => (
        <div role="listitem" className="fr:min-w-0">
          {child}
        </div>
      ))}
    </div>
  );
}
