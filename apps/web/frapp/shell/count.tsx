import { cn } from "../ui/cn";

const COUNT_SIZE_CLASSES = {
  base: "fr:h-count fr:min-w-count",
  small: "fr:h-count-small fr:min-w-count-small",
} as const;

/** A count past this reads "99+": it stops growing (P5.5). */
const COUNT_CAP = 99;

export function countLabel(count: number): string {
  return count > COUNT_CAP ? `${COUNT_CAP}+` : String(count);
}

/**
 * A count on a sidebar row: how many things there address you (the boards'
 * `.bd`). White, like the main button, so it reads at a glance and is never
 * mistaken for the chapter's colour, which marks only what is selected.
 * Zero draws nothing.
 */
export function Count({
  count,
  size = "base",
  className,
}: {
  count: number;
  size?: keyof typeof COUNT_SIZE_CLASSES;
  className?: string;
}) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "fr:grid fr:shrink-0 fr:place-items-center fr:rounded-full fr:bg-main-button fr:px-1.5 fr:text-small fr:font-bold fr:text-on-main-button fr:tabular-nums",
        COUNT_SIZE_CLASSES[size],
        className,
      )}
    >
      {countLabel(count)}
    </span>
  );
}

/** The dot that says there is something new, with no number to give. */
export function UnreadDot({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "fr:size-unread-dot fr:shrink-0 fr:rounded-full fr:bg-main-button",
        className,
      )}
    />
  );
}
