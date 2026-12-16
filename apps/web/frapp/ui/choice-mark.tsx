import { cn } from "./cn";
import { S } from "./symbol";

/**
 * The look of a choice's mark, shared by `Checkbox` (whose box is the
 * browser's own input, so it takes these classes rather than a span) and
 * `ChoiceMark`. Empty is a ring; ticked is the main button's white with a
 * dark tick, never the chapter's colour, because a tick is an answer given,
 * not a thing that is on.
 */
export const MARK_BOX_CLASS = "fr:size-icon fr:shrink-0 fr:border-2";
export const MARK_EMPTY_CLASS = "fr:border-control-mark fr:bg-transparent";
export const MARK_TICKED_CLASS = "fr:border-main-button fr:bg-main-button";

/** The tick inside a ticked mark. */
export function MarkTick({ className }: { className?: string }) {
  return (
    <S.check
      aria-hidden="true"
      strokeWidth={3}
      className={cn("fr:size-icon-small fr:text-on-main-button", className)}
    />
  );
}

/**
 * The mark before a choice that something else presses: a poll's option
 * (#8070). Its shape says how many may be picked: round for one, square
 * (a `Checkbox`'s box) for any. It is drawing only; the row it sits in is
 * the control and says checked to a screen reader.
 */
export function ChoiceMark({
  shape,
  checked,
  disabled = false,
}: {
  shape: "round" | "square";
  checked: boolean;
  disabled?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      data-shape={shape}
      data-checked={checked || undefined}
      className={cn(
        MARK_BOX_CLASS,
        "fr:flex fr:items-center fr:justify-center fr:transition-colors",
        shape === "round" ? "fr:rounded-full" : "fr:rounded-mark",
        checked ? MARK_TICKED_CLASS : MARK_EMPTY_CLASS,
        disabled && "fr:opacity-disabled",
      )}
    >
      {checked ? <MarkTick /> : null}
    </span>
  );
}
