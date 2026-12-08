import type { ComponentPropsWithRef } from "react";
import { cn } from "../../ui/cn";
import { FOCUS_CLASS } from "../../ui/focus";

const RADIO_CLASS =
  "fr:size-icon fr:shrink-0 fr:cursor-pointer fr:appearance-none fr:rounded-full fr:border-2 fr:border-control-mark fr:bg-transparent fr:transition-colors fr:checked:border-main-button fr:checked:bg-main-button fr:disabled:cursor-default fr:disabled:opacity-disabled";

/**
 * One answer of several, drawn as the `Checkbox` draws its box: a ring, and
 * when picked the main button's white with a dark dot. The browser's own
 * radio, so the arrow keys, a form and a screen reader get the real control.
 * It sits on the first line of its words; the caller's `label` points at it.
 */
export function Radio({
  checked,
  className,
  ...props
}: Omit<ComponentPropsWithRef<"input">, "type"> & { checked: boolean }) {
  return (
    <span
      className={cn(
        "fr:relative fr:mt-px fr:flex fr:size-icon fr:shrink-0",
        className,
      )}
    >
      <input
        type="radio"
        checked={checked}
        className={cn(RADIO_CLASS, FOCUS_CLASS)}
        {...props}
      />
      {checked ? (
        <span
          aria-hidden="true"
          className="fr:pointer-events-none fr:absolute fr:inset-0 fr:m-auto fr:size-dot fr:rounded-full fr:bg-on-main-button"
        />
      ) : null}
    </span>
  );
}
