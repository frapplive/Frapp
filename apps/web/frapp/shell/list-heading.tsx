import type { ComponentPropsWithRef } from "react";
import { foldSectionLabel } from "@repo/hooks";
import { cn } from "../ui/cn";
import { HELD_ROW_CLASS } from "@repo/ui/web/drag-list";
import { EmojiText } from "@repo/ui/web/emoji";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { Symbol } from "@repo/ui/web/symbol";

const LINE_CLASS =
  "fr:mt-1.5 fr:flex fr:h-chip fr:w-full fr:shrink-0 fr:items-center fr:gap-1.5 fr:pr-3 fr:pl-2.5 fr:text-left fr:text-small fr:font-semibold";
/** Its colour at rest, measured on the sidebar's glass (`contrast.spec.ts`). */
const QUIET_CLASS = "fr:text-text-muted";

/** A heading's line in the sidebar's list, whether or not it folds. */
export const LIST_HEADING_CLASS = cn(LINE_CLASS, QUIET_CLASS);

/**
 * Hides a row's own symbol while its drag grip (`rail-drag.tsx`) shows in the
 * same place: only when the keyboard is on the grip, never on hover (Paul,
 * 2026-12-14).
 */
export const LEAD_UNDER_GRIP_CLASS =
  "fr:group-has-[[data-rail-grip]:focus-visible]/rail-row:opacity-hidden";

const REST_CLASS = cn(
  QUIET_CLASS,
  "fr:cursor-pointer fr:rounded-chip fr:bg-transparent fr:hover:text-text",
);
const HELD_CLASS = cn(HELD_ROW_CLASS, "fr:rounded-control fr:text-text");

/**
 * A heading in the sidebar's list that folds what is under it: a channel
 * category's, and Needs you's with its count (#8301). One being dragged is
 * `held`. A context menu may wrap it, so it hands its props and ref on.
 */
export function ListHeading({
  title,
  count,
  collapsed,
  held = false,
  className,
  ...props
}: Omit<ComponentPropsWithRef<"button">, "title" | "children"> & {
  title: string;
  count?: number;
  collapsed: boolean;
  held?: boolean;
}) {
  const symbol = collapsed ? "open" : "expand";
  const spoken = foldSectionLabel(title, collapsed);
  return (
    <button
      type="button"
      aria-expanded={!collapsed}
      aria-label={count ? `${spoken}, ${count}` : spoken}
      className={cn(
        LINE_CLASS,
        "fr:border-0",
        held ? HELD_CLASS : REST_CLASS,
        FOCUS_CLASS,
        className,
      )}
      {...props}
    >
      <Symbol name={symbol} size="small" className={LEAD_UNDER_GRIP_CLASS} />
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
