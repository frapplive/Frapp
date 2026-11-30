import { Check, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The drawn tick of a checkbox or radio row, web's one look for it: a 16px
 * box (round for a radio), filled when on, a dash when mixed. Decoration
 * only: the button around it carries the `role` and `aria-checked`. Used by
 * the "Who" picker, a task's subtasks and the event roster's roll call.
 */
export function TickBox({
  tick,
  kind = "checkbox",
  disabled = false,
}: {
  tick: boolean | "mixed";
  kind?: "checkbox" | "radio";
  disabled?: boolean;
}) {
  const on = tick !== false;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex h-4 w-4 shrink-0 items-center justify-center border",
        // A fixed corner, not the radius scale: at 16px the scale's step
        // rounds a checkbox into a radio.
        kind === "radio" ? "rounded-full" : "rounded-[4px]",
        on
          ? "border-primary bg-primary text-primary-foreground"
          : "border-control-edge",
        disabled && !on && "border-border",
        disabled && on && "opacity-60",
      )}
    >
      {tick === "mixed" ? (
        <Minus className="h-3 w-3" />
      ) : tick ? (
        <Check className="h-3 w-3" />
      ) : null}
    </span>
  );
}
