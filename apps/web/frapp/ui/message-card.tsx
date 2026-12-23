import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "./cn";
import { EVENT_COLOR_CLASSES, type EventColor } from "./chip";
import { EmojiText } from "./emoji";
import { FOCUS_CLASS } from "./focus";

/**
 * The frame of a card in a message (R6Cards): a raised surface with a
 * hairline edge, no wider than a dialog (the board's 430 is off the scale;
 * the size family is full, #6810), under the sender's name.
 * Shared by the event, poll and task cards (`frapp-ui.md` § MessageCard). A
 * card in chat is the board's own design, not a list row, so "Rows, not
 * cards" doesn't apply to it.
 */
const CARD_CLASS =
  "fr:relative fr:mt-1.5 fr:w-full fr:max-w-dialog fr:rounded-group fr:border fr:border-line fr:bg-raised";
/** Room on the left for an event's stripe. */
const STRIPED_PAD_CLASS = "fr:py-3 fr:pr-3.5 fr:pl-6";
const PLAIN_PAD_CLASS = "fr:py-3 fr:px-3.5";
/** Rows run edge to edge, clipped to the corners as a `Group`'s are. */
const FLUSH_CLASS = "fr:overflow-hidden";
/** The stripe of an event whose type has no colour this client knows. */
const PLAIN_STRIPE_CLASS = "fr:bg-line-strong";

export function CardShell({
  stripe,
  flush = false,
  children,
}: {
  /**
   * An event's stripe down the left, in its type's colour, or `"plain"`
   * where it has none. Polls and tasks have no stripe.
   */
  stripe?: EventColor | "plain";
  /** No padding of its own, for a card that is a list of `Row`s. */
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      data-lifted
      className={cn(
        CARD_CLASS,
        flush ? FLUSH_CLASS : stripe ? STRIPED_PAD_CLASS : PLAIN_PAD_CLASS,
      )}
    >
      {stripe ? (
        <span
          aria-hidden="true"
          className={cn(
            "fr:absolute fr:inset-y-3 fr:left-2 fr:w-1 fr:rounded-bar",
            stripe === "plain"
              ? PLAIN_STRIPE_CLASS
              : EVENT_COLOR_CLASSES[stripe],
          )}
        />
      ) : null}
      {children}
    </div>
  );
}

/** The type line a card leads with: "Event · Brotherhood", "Poll", "Task". */
export function CardType({ children }: { children: ReactNode }) {
  return (
    <p className="fr:m-0 fr:text-small fr:font-semibold fr:text-text-muted">
      {children}
    </p>
  );
}

/**
 * The card's title, in the member's own words. `id` lets what the card holds
 * be named by it (a poll's options are a group named by its question).
 */
export function CardTitle({ text, id }: { text: string; id?: string }) {
  return (
    <p
      id={id}
      className="fr:m-0 fr:text-body fr:font-semibold fr:break-words fr:text-text"
    >
      <EmojiText text={text} />
    </p>
  );
}

/** A line of facts or a state, quiet. */
export function CardLine({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p className={cn("fr:m-0 fr:text-meta fr:text-text-muted", className)}>
      {children}
    </p>
  );
}

/** Where a card goes for what it doesn't do itself: Open event, Open task. */
export function CardLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "fr:shrink-0 fr:rounded-chip fr:text-label fr:font-semibold fr:text-accent-text fr:no-underline fr:hover:underline",
        FOCUS_CLASS,
      )}
    >
      {children}
    </Link>
  );
}
