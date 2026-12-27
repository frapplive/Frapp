"use client";

import Link from "next/link";
import { Children, type ReactNode, useId } from "react";
import { useMemberDisplayNames } from "@repo/hooks";
import type { PaperBox } from "@repo/hooks/paper-box";
import { TaskCard } from "@repo/ui/web/task-card";
import { moreLabel } from "@repo/validation";
import { cn } from "./cn";
import { EmojiText } from "@repo/ui/web/emoji";
import { Face } from "@repo/ui/web/face";
import {
  FOCUS_CLASS,
  FOCUS_INSIDE_CLASS,
  FOCUS_ON_PAPER_CLASS,
} from "@repo/ui/web/focus";
import { HoverWord } from "@repo/ui/web/hover-word";
import { ContextMenu, type MenuEntries, MoreMenu } from "@repo/ui/web/menu";
import { PAPER_CLASS, PAPER_CURRENT_CLASS } from "./paper";
import { pressAttributes } from "@repo/ui/web/press-name";
import { Symbol, type SymbolName } from "@repo/ui/web/symbol";
import { useGreyedReason } from "@repo/ui/web/greyed-reason";

/** A card's gold button. */
export type CardTake = {
  /** On it: "Claim". */
  word: string;
  /** All it does, for a screen reader: "Claim Set up tables". */
  label: string;
  /** What its press is recorded under. */
  track: string;
  /** Why it can't be pressed now: greyed, and a press says it. */
  unmet: string | null;
  pending: boolean;
  onPress: () => void;
};

/**
 * What waits on somebody, under the pointer (`@repo/ui`'s `TaskCard`), the
 * phone's `ui/task-card.tsx` on web: it goes to `href`, or a press is
 * `onOpen`'s, or with neither and no menu it is only read, and a right click is its menu. Its box and its gold button are
 * presses of their own beside the card's and not inside it, so a keyboard
 * finds each.
 */
export function PressedTask({
  track,
  title,
  line,
  label = [title, line].filter(Boolean).join(", "),
  late,
  box,
  icon,
  small = false,
  lead = icon ? (
    <Symbol name={icon} size={small ? "small" : "regular"} />
  ) : undefined,
  take,
  end,
  menu,
  menuLabel = moreLabel(title),
  more = false,
  current = false,
  href,
  warm,
  onOpen,
}: {
  track: string;
  title: string;
  line?: string;
  /** All it says, in one line. */
  label?: string;
  late?: boolean;
  /** Its box, with the press that ticks it, or only drawn. */
  box?: PaperBox | "open" | "done" | "free" | null;
  /** What it is, or whose (`lead`), where there is no box. */
  icon?: SymbolName;
  lead?: ReactNode;
  take?: CardTake | null;
  end?: ReactNode;
  /** Its right click. */
  menu?: MenuEntries;
  menuLabel?: string;
  /** Its menu has a ⋯ on it too. */
  more?: boolean;
  /** What it goes to is open beside it, or it is the one a link named. */
  current?: boolean;
  /** One in the sidebar. */
  small?: boolean;
  href?: string;
  /** `warmsAddress` of where `onOpen` goes. */
  warm?: { "data-warm": string };
  onOpen?: () => void;
}) {
  const press = box && typeof box !== "string" ? box : null;
  const cornersClass = small ? "fr:rounded-control" : "fr:rounded-group";
  const pressed = {
    ...pressAttributes(track),
    "aria-label": label,
    className: cn(
      PAPER_CLASS,
      cornersClass,
      current && PAPER_CURRENT_CLASS,
      FOCUS_CLASS,
    ),
  };
  const drawn = (
    <TaskCard
      title={<EmojiText text={title} />}
      line={line}
      late={late}
      box={press ? (press.done ? "done" : "open") : (box as "open" | null)}
      lead={lead}
      take={take?.word}
      held={take ? take.unmet !== null || take.pending : undefined}
      end={end}
      corner={more ? "menu" : undefined}
      small={small}
    />
  );
  const card = (
    <div className="fr:relative fr:min-w-0">
      {href ? (
        <Link href={href} aria-current={current || undefined} {...pressed}>
          {drawn}
        </Link>
      ) : onOpen || menu ? (
        <button
          type="button"
          // Its menu's, where it opens nothing: a keyboard finds it here.
          aria-disabled={onOpen ? undefined : true}
          {...warm}
          onClick={onOpen}
          {...pressed}
        >
          {drawn}
        </button>
      ) : (
        // Nothing to open and no menu, so nothing to press.
        <div
          role="group"
          aria-label={label}
          className={cn(cornersClass, current && PAPER_CURRENT_CLASS)}
        >
          {drawn}
        </div>
      )}
      {press ? <BoxPress box={press} over={small ? "small" : "side"} /> : null}
      {take ? <TakePress take={take} /> : null}
      {more && menu ? (
        <span className="fr:absolute fr:inset-y-0 fr:right-2 fr:flex fr:items-center">
          <MoreMenu size="small" label={menuLabel} entries={menu} />
        </span>
      ) : null}
    </div>
  );
  if (!menu || (typeof menu !== "function" && menu.length === 0)) return card;
  return (
    <ContextMenu entries={menu} label={menuLabel}>
      {card}
    </ContextMenu>
  );
}

/** Whose a task is, on its card's cream end. */
export function TaskFace({ userId, name }: { userId: string; name?: string }) {
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  return (
    <Face
      size="medium"
      name={name ?? nameFor(userId) ?? null}
      src={avatarFor(userId)}
      tint={avatarTintFor(userId)}
    />
  );
}

/** Where a second press lies over the card: on its box, or its button. */
const OVER_CLASS =
  "fr:absolute fr:cursor-pointer fr:border-0 fr:bg-transparent fr:p-0 fr:disabled:cursor-default";

/** How far a box's press reaches, and the ring that shows there. */
const BOX_CLASSES = {
  side: cn(
    "fr:inset-y-0 fr:w-task-stub fr:rounded-l-group",
    FOCUS_ON_PAPER_CLASS,
  ),
  small: cn(
    "fr:inset-y-0 fr:w-task-stub-small fr:rounded-l-control",
    FOCUS_ON_PAPER_CLASS,
  ),
  corner: cn(
    "fr:top-0 fr:size-task-stub fr:rounded-pane",
    FOCUS_ON_PAPER_CLASS,
  ),
  row: cn("fr:inset-0 fr:rounded-control", FOCUS_INSIDE_CLASS),
} as const;

/**
 * The press over a card's box: all of its cream end, or the corner of an
 * opened one's; or the whole of a step.
 */
export function BoxPress({
  box,
  over = "side",
}: {
  box: PaperBox;
  over?: keyof typeof BOX_CLASSES;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={box.done}
      disabled={box.held}
      aria-label={box.label}
      {...pressAttributes(box.track)}
      onClick={box.onPress}
      className={cn(OVER_CLASS, "fr:left-0", BOX_CLASSES[over])}
    />
  );
}

/** The press over a card's gold button (`@repo/ui`'s `Take`), and the reason a greyed one gives. */
export function TakePress({
  take: { track, label, unmet, pending, onPress },
}: {
  take: CardTake;
}) {
  const reasonId = useId();
  const saying = useGreyedReason(unmet);
  return (
    <>
      <HoverWord
        word={unmet}
        open={saying.open}
        onOpenChange={saying.onOpenChange}
        steady
      >
        <button
          type="button"
          {...pressAttributes(track, unmet ? "greyed" : undefined)}
          aria-label={label}
          aria-disabled={unmet || pending ? true : undefined}
          aria-busy={pending || undefined}
          aria-describedby={unmet && !saying.open ? reasonId : undefined}
          onPointerDown={saying.pressed}
          onClick={() => {
            if (unmet) saying.say();
            else if (!pending) onPress();
          }}
          className={cn(
            OVER_CLASS,
            // From the button to the card's own edges, above and below.
            "fr:inset-y-0 fr:right-3.5 fr:w-task-take fr:rounded-control fr:aria-disabled:cursor-default",
            FOCUS_CLASS,
          )}
        />
      </HoverWord>
      {unmet ? (
        <span id={reasonId} className="fr:sr-only">
          {unmet}
        </span>
      ) : null}
    </>
  );
}

/** Cards, one under another. */
export function TaskStack({ children }: { children: ReactNode }) {
  return (
    <div role="list" className="fr:flex fr:flex-col fr:gap-2.5">
      {Children.map(children, (child) =>
        child ? (
          <div role="listitem" className="fr:min-w-0">
            {child}
          </div>
        ) : null,
      )}
    </div>
  );
}
