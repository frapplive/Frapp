import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "./cn";
import { EmojiText } from "@repo/ui/web/emoji";
import { FOCUS_CLASS } from "@repo/ui/web/focus";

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
