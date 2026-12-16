import { cn } from "./cn";
import { S } from "./symbol";

/**
 * The mark before a choice that something else presses: a poll's option
 * (#8070). Drawn as the `Checkbox` box is: empty is a ring, ticked is the
 * main button's white with a dark tick. Its shape says how many may be
 * picked: round for one, square for any. It is drawing only; the row it
 * sits in is the control and says checked to a screen reader.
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
        "fr:relative fr:flex fr:size-icon fr:shrink-0 fr:items-center fr:justify-center fr:border-2 fr:transition-colors",
        shape === "round" ? "fr:rounded-full" : "fr:rounded-mark",
        checked
          ? "fr:border-main-button fr:bg-main-button"
          : "fr:border-control-mark fr:bg-transparent",
        disabled && "fr:opacity-disabled",
      )}
    >
      {checked ? (
        <S.check
          strokeWidth={3}
          className="fr:size-icon-small fr:text-on-main-button"
        />
      ) : null}
    </span>
  );
}
