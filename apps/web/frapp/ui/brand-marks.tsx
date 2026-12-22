import { BRAND_MARKS, type BrandMarkName } from "@repo/hooks";
import { cn } from "./cn";

/**
 * An outside account's mark (Google, Apple, Discord) on Settings' Account
 * and Linked apps pages (3F3, #7445), and Google Drive's on a link to a file
 * there (#8555). Trademarks in their owners' colours,
 * never theme tokens; Apple's takes the text's colour, or in a button (the
 * ways in's Continue with Apple, `inButton`) the button's own ink.
 * Decorative: the row or button names the account. The phone draws the same
 * paths (`apps/mobile/frapp/ui/brand-marks.tsx`).
 */
export function BrandMark({
  name,
  size = "regular",
  inButton = false,
  className,
}: {
  name: BrandMarkName;
  size?: "small" | "regular";
  inButton?: boolean;
  className?: string;
}) {
  const mark = BRAND_MARKS[name];
  return (
    <svg
      viewBox={mark.viewBox}
      aria-hidden="true"
      focusable="false"
      className={cn(
        "fr:shrink-0",
        size === "small" ? "fr:size-icon-small" : "fr:size-icon",
        inButton ? null : "fr:text-text",
        className,
      )}
    >
      {mark.paths.map((path) => (
        <path key={path.d} fill={path.fill ?? "currentColor"} d={path.d} />
      ))}
    </svg>
  );
}
