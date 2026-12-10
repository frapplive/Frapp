import { BRAND_MARKS, type BrandMarkName } from "@repo/hooks";
import { cn } from "./cn";

/**
 * An outside account's mark (Google, Apple, Discord) on Settings' Account
 * and Linked apps pages (3F3, #7445). Trademarks in their owners' colours,
 * never theme tokens; Apple's takes the text's colour. Decorative: the row
 * names the account. The phone draws the same paths
 * (`apps/mobile/frapp/ui/brand-marks.tsx`).
 */
export function BrandMark({
  name,
  className,
}: {
  name: BrandMarkName;
  className?: string;
}) {
  const mark = BRAND_MARKS[name];
  return (
    <svg
      viewBox={mark.viewBox}
      aria-hidden="true"
      focusable="false"
      className={cn("fr:size-icon fr:shrink-0 fr:text-text", className)}
    >
      {mark.paths.map((path) => (
        <path key={path.d} fill={path.fill ?? "currentColor"} d={path.d} />
      ))}
    </svg>
  );
}
