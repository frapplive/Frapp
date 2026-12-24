import { FRAPP_CREST_PATH, FRAPP_CREST_VIEW_BOX } from "@repo/theme/crest";
import { START_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";

/**
 * Frapp's crest and its name side by side, on the first pages. The crest is
 * Frapp's gold, never a chapter's color (`spec/ui/brand-identity.md` § 2).
 */
export function FrappLockup({ large = false }: { large?: boolean }) {
  return (
    <div
      role="img"
      aria-label={START_WORDS.brand}
      className={cn(
        "fr:flex fr:items-center",
        large ? "fr:gap-2.5" : "fr:gap-2",
      )}
    >
      <svg
        aria-hidden="true"
        viewBox={FRAPP_CREST_VIEW_BOX}
        className={cn(
          "fr:shrink-0 fr:fill-accent-primary",
          large ? "fr:size-control" : "fr:size-control-small",
        )}
      >
        <path d={FRAPP_CREST_PATH} fillRule="evenodd" />
      </svg>
      <span
        aria-hidden="true"
        className={cn(
          "fr:font-bold fr:text-text",
          large ? "fr:text-display" : "fr:text-heading",
        )}
      >
        {START_WORDS.brand}
      </span>
    </div>
  );
}
