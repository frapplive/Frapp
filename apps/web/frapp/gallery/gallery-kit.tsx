import type { ReactNode } from "react";
import { faceTint } from "@repo/theme/tokens";
import { cn } from "../ui/cn";

/**
 * The gallery's own furniture: a labelled sample, and the made-up chapter the
 * boards use (Northfield, at State University). Nothing here is a component
 * a screen may use.
 */
export function Sample({
  label,
  stack = false,
  className,
  children,
}: {
  /** What this sample shows: a variant or a state, by its contract name. */
  label: string;
  /** Lay the sample out as a column at the pane's width. */
  stack?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("fr:flex fr:min-w-0 fr:flex-col fr:gap-2", stack && "fr:w-full", className)}>
      <div
        className={cn(
          "fr:flex fr:min-w-0 fr:gap-2",
          stack ? "fr:flex-col" : "fr:flex-wrap fr:items-center",
        )}
      >
        {children}
      </div>
      <div className="fr:text-small fr:text-text-faint">{label}</div>
    </div>
  );
}

/** Samples side by side, wrapping as the pane narrows. */
export function Samples({ children }: { children: ReactNode }) {
  return (
    <div className="fr:flex fr:flex-wrap fr:items-start fr:gap-x-8 fr:gap-y-5 fr:px-1">
      {children}
    </div>
  );
}

/** The boards' people. A real screen takes a tint from `avatarTintFor`. */
export const PEOPLE = [
  { name: "Elias Brandt", meta: "President · Spring 2024", tint: faceTint[0] },
  { name: "Devin Okafor", meta: "Spring 2025", tint: faceTint[4] },
  { name: "Sam Whitlock", meta: "Fall 2024", tint: faceTint[5] },
  { name: "Tess Vaughn", meta: "Recruitment Chair · Fall 2024", tint: faceTint[1] },
  { name: "Jordan Ellis", meta: "New Member · Fall 2026", tint: faceTint[2] },
  { name: "Maya Kim", meta: "Stewardship Chair · Spring 2025", tint: faceTint[3] },
] as const;

/** The longest names a real chapter has (P5): 28 characters and more. */
export const LONG_NAME = "Alexander Montgomery-Fitzgerald III";
export const LONG_META =
  "Scholarship and Academic Affairs Chair · Risk Management Committee · Spring 2024";
