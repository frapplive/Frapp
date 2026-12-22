import type { ComponentPropsWithRef } from "react";
import { foldSectionLabel } from "@repo/hooks";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { FOCUS_CLASS } from "../ui/focus";
import { S } from "../ui/symbol";

/** A heading's line in the sidebar's list, whether or not it folds. */
export const LIST_HEADING_CLASS =
  "fr:mt-1.5 fr:flex fr:h-chip fr:w-full fr:shrink-0 fr:items-center fr:gap-1.5 fr:pr-3 fr:pl-2.5 fr:text-left fr:text-small fr:font-semibold fr:text-text-muted";

/**
 * A heading in the sidebar's list that folds what is under it: a channel
 * category's, and Needs you's with its count (#8301). A context menu may
 * wrap it, so it hands its props and ref on.
 */
export function ListHeading({
  title,
  count,
  collapsed,
  className,
  ...props
}: Omit<ComponentPropsWithRef<"button">, "title" | "children"> & {
  title: string;
  count?: number;
  collapsed: boolean;
}) {
  const Chevron = collapsed ? S.open : S.expand;
  const spoken = foldSectionLabel(title, collapsed);
  return (
    <button
      type="button"
      aria-expanded={!collapsed}
      aria-label={count ? `${spoken}, ${count}` : spoken}
      className={cn(
        LIST_HEADING_CLASS,
        "fr:cursor-pointer fr:rounded-chip fr:border-0 fr:bg-transparent fr:hover:text-text",
        FOCUS_CLASS,
        className,
      )}
      {...props}
    >
      <Chevron aria-hidden="true" className="fr:size-icon-small fr:shrink-0" />
      <span aria-hidden="true" className="fr:truncate">
        <EmojiText text={title} />
      </span>
      {count ? (
        <span
          aria-hidden="true"
          className="fr:font-regular fr:text-text-faint fr:tabular-nums"
        >
          {count}
        </span>
      ) : null}
    </button>
  );
}
